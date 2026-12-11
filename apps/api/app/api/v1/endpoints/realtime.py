from datetime import datetime, timezone
from typing import Optional, Tuple
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.logging import logger
from app.core.security import hash_token
from app.core.websocket import ws_manager
from app.modules.identity.models import Session as SessionModel

router = APIRouter()


def _resolve_ws_user(websocket: WebSocket, db: Session) -> Tuple[Optional[int], Optional[str], Optional[int]]:
    """Resolve authenticated (user_id, role) from the HTTP-only session cookie if valid."""
    raw_token = websocket.cookies.get(settings.SESSION_COOKIE_NAME)
    if not raw_token:
        return None, None, None

    try:
        token_hash = hash_token(raw_token)
        session = db.scalar(select(SessionModel).where(SessionModel.session_id_hash == token_hash))
        if not session:
            return None, None, None

        now = datetime.now(timezone.utc)
        expires_at = session.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now:
            return None, None, None

        user = session.user
        if not user or not user.is_active:
            return None, None, None

        return user.id, user.role.value, session.id
    except Exception as exc:
        logger.debug("WebSocket session lookup skipped: %s", exc)
        return None, None, None


# Full duplex WebSocket channel for live browser state updates and user-scoped notifications.
@router.websocket("/ws")
async def websocket_realtime_endpoint(
    websocket: WebSocket,
    db: Session = Depends(get_db),
):
    """Real-time event notification stream with session-scoped notification delivery."""
    user_id, role, session_id = _resolve_ws_user(websocket, db)
    # Release any read transaction immediately so connections aren't held open idle.
    try:
        db.rollback()
    except Exception:
        pass

    await ws_manager.connect(websocket, user_id=user_id, role=role, session_id=session_id)
    try:
        await websocket.send_json({
            "type": "CONNECTED",
            "authenticated": user_id is not None,
            "message": "SABTRACK real-time sync active",
        })
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as exc:
        logger.debug("WebSocket connection closed: %s", exc)
        ws_manager.disconnect(websocket)
