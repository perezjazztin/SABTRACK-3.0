from typing import Any, Dict, Generator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings
from app.core.logging import logger


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy declarative models."""


connect_args = {}
if "sqlite" in settings.DATABASE_URL:
    connect_args = {"check_same_thread": False}
elif "psycopg" in settings.DATABASE_URL:
    connect_args = {"connect_timeout": 3}
    # Supabase's transaction pooler does not support prepared statements.
    if make_url(settings.DATABASE_URL).port == 6543:
        connect_args["prepare_threshold"] = None


engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    connect_args=connect_args,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator:
    """Yield a database session and close it when the request finishes."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db_connectivity() -> Dict[str, Any]:
    """Check whether PostgreSQL is reachable without exposing connection details."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            return {"connected": True, "detail": "PostgreSQL operational"}
    except SQLAlchemyError as exc:
        logger.warning("Database connectivity check failed: %s", str(exc).split("\n")[0])
        return {"connected": False, "detail": "PostgreSQL unreachable"}
    except Exception as exc:
        logger.warning("Unexpected error during DB check: %s", str(exc).split("\n")[0])
        return {"connected": False, "detail": "Database check failed"}
