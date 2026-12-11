import asyncio
import os
import secrets
from datetime import datetime, timezone
os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from sqlalchemy import delete, text
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.modules.storage.models import StoredImage
from app.core.logging import setup_logging, logger
from app.core.errors import (
    http_exception_handler,
    validation_exception_handler,
    database_exception_handler,
    global_exception_handler,
)
from app.api.v1.router import api_router
from app.modules.schedules.service import dispatch_due_schedule_reminders
from app.modules.announcements.publication import deliver_publication
from app.modules.announcements.service import due_announcements, publish_due_announcement

# Ensure all database models are registered in Base.metadata upon application initialization
import app.modules.areas.models  # noqa: F401
import app.modules.identity.models  # noqa: F401
import app.modules.identity_verification.models  # noqa: F401
import app.modules.reports.models  # noqa: F401
import app.modules.schedules.models  # noqa: F401
import app.modules.gamification.models  # noqa: F401
import app.modules.announcements.models  # noqa: F401
import app.modules.notifications.models  # noqa: F401


def _run_schedule_reminder_tick() -> None:
    """Executes one synchronous pass of due day-before and on-day schedule reminders."""
    db = SessionLocal()
    try:
        db.execute(delete(StoredImage).where(StoredImage.expires_at <= datetime.now(timezone.utc)))
        db.commit()
        dispatch_due_schedule_reminders(db)
    finally:
        db.close()


ANNOUNCEMENT_POLL_SECONDS = 15


def _run_announcement_tick() -> int:
    published = 0
    with SessionLocal() as db:
        candidates = due_announcements(db)
        db.rollback()
        for announcement_id, actor_id in candidates:
            try:
                delivery = publish_due_announcement(db, announcement_id, actor_id)
            except Exception:
                db.rollback()
                logger.exception("Scheduled publication check failed for announcement %s", announcement_id)
                continue
            if delivery is not None:
                published += 1
                deliver_publication(delivery)
    return published


async def _announcement_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_run_announcement_tick)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Scheduled announcement check failed")
        await asyncio.sleep(ANNOUNCEMENT_POLL_SECONDS)


async def _schedule_reminder_loop() -> None:
    """Periodically dispatches day-before and collection-day reminder emails every 15 minutes."""
    while True:
        try:
            await asyncio.to_thread(_run_schedule_reminder_tick)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.error("Schedule reminder dispatch loop error: %s", exc)
        await asyncio.sleep(900)


# Lifespan context manager runs startup tasks before requests are accepted and cleanup tasks on shutdown.
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager."""
    setup_logging()
    logger.info("Initializing %s v%s (%s)", settings.PROJECT_NAME, settings.VERSION, settings.ENVIRONMENT)
    if settings.VERCEL:
        logger.info("Serverless runtime active. Scheduled maintenance runs through the cron endpoint.")
        yield
        return
    try:
        # Ensures local filesystem directories exist for file uploads and offline email simulation.
        settings.STORAGE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        logger.info("Storage uploads directory verified: %s", settings.STORAGE_UPLOAD_DIR)
        settings.STORAGE_EMAIL_DIR.mkdir(parents=True, exist_ok=True)
        logger.info("Storage email directory verified: %s", settings.STORAGE_EMAIL_DIR)
    except Exception as exc:
        logger.error("Failed to initialize storage directory: %s", exc)

    tasks = []
    if "PYTEST_CURRENT_TEST" not in os.environ:
        tasks.append(asyncio.create_task(_schedule_reminder_loop()))
        tasks.append(asyncio.create_task(_announcement_loop()))
        logger.info("Automated schedule reminder loop started (checks every 15m for day-before and on-day pickups)")
        logger.info("Scheduled announcements checked every %s seconds", ANNOUNCEMENT_POLL_SECONDS)

    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        # Shutdown logic executes when the application stops.
        logger.info("Shutting down %s", settings.PROJECT_NAME)


# Initializes the FastAPI application instance with OpenAPI documentation metadata and lifecycle management.
app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)

# CORS Middleware configured for local frontend origin to allow secure cross-origin requests.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Centralized Exception Handlers that map Python/SQLAlchemy errors to standardized JSON responses.
app.add_exception_handler(StarletteHTTPException, http_exception_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
app.add_exception_handler(SQLAlchemyError, database_exception_handler)
app.add_exception_handler(Exception, global_exception_handler)

# Mounts the versioned API router under the /api/v1 prefix.
app.include_router(api_router, prefix=settings.API_V1_STR)

# Top-level /health route alias for load balancers and system monitoring (bypasses auth and docs schema).
from app.api.v1.endpoints.health import get_health
app.add_api_route("/health", get_health, methods=["GET"], tags=["Health"], include_in_schema=False)


# Root entrypoint providing API metadata and links for service discovery.
@app.get("/", tags=["Root"])
def root():
    """Root entrypoint providing API metadata and links."""
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs_url": f"{settings.API_V1_STR}/docs",
        "health_url": f"{settings.API_V1_STR}/health",
    }


@app.get("/internal/scheduled-maintenance", include_in_schema=False)
def scheduled_maintenance(
    authorization: str = Header(default=""),
    db: Session = Depends(get_db),
):
    secret = settings.CRON_SECRET
    if not secret or not secrets.compare_digest(authorization.encode(), f"Bearer {secret}".encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")

    published_announcements = _run_announcement_tick()
    db.execute(delete(StoredImage).where(StoredImage.expires_at <= datetime.now(timezone.utc)))
    db.commit()
    if db.get_bind().dialect.name == "postgresql":
        if not db.scalar(text("SELECT pg_try_advisory_xact_lock(262040301)")):
            return {"status": "already running", "published_announcements": published_announcements}
    return {**dispatch_due_schedule_reminders(db), "published_announcements": published_announcements}
