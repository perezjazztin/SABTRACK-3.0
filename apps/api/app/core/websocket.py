import asyncio
from typing import List, Dict, Any, Optional, Iterable
from fastapi import WebSocket
from app.core.logging import logger


# Thread-safe connection manager maintaining connected WebSocket clients and event broadcasting.
class ConnectionManager:
    """Manages active WebSocket client connections with optional authenticated user scoping."""

    def __init__(self) -> None:
        # Tracks active WebSocket channels currently open with client browsers.
        self.active_connections: List[WebSocket] = []
        self.connection_meta: Dict[WebSocket, Dict[str, Any]] = {}
        self._loop: asyncio.AbstractEventLoop | None = None

    # Accepts new WebSocket handshake and registers the socket in the active connection pool.
    async def connect(
        self,
        websocket: WebSocket,
        *,
        user_id: Optional[int] = None,
        role: Optional[str] = None,
        session_id: Optional[int] = None,
    ) -> None:
        self._loop = asyncio.get_running_loop()
        await websocket.accept()
        self.active_connections.append(websocket)
        self.connection_meta[websocket] = {"user_id": user_id, "role": role, "session_id": session_id}
        logger.info(
            "WebSocket client connected (user_id=%s). Active connections: %d",
            user_id,
            len(self.active_connections),
        )

    # Removes a disconnected socket from the active pool to avoid sending to dropped connections.
    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        self.connection_meta.pop(websocket, None)
        logger.info("WebSocket client disconnected. Active connections: %d", len(self.active_connections))

    async def _send_to_sockets(self, sockets: List[WebSocket], data: Dict[str, Any]) -> None:
        if not sockets:
            return
        dead_connections: List[WebSocket] = []
        for connection in sockets:
            try:
                await connection.send_json(data)
            except Exception as exc:
                logger.warning("Failed to send WebSocket message: %s. Marking for removal.", exc)
                dead_connections.append(connection)

        for dead in dead_connections:
            self.disconnect(dead)

    # Asynchronously broadcasts a JSON payload to all active clients and prunes broken sockets.
    async def broadcast(self, data: Dict[str, Any]) -> None:
        """Broadcasts a JSON message to all currently connected clients."""
        await self._send_to_sockets(list(self.active_connections), data)

    # Delivers a JSON payload exclusively to authenticated connections matching target user IDs.
    async def send_to_users(self, user_ids: Iterable[int], data: Dict[str, Any]) -> None:
        """Delivers a user-scoped JSON event only to authenticated sockets for those user IDs."""
        target_ids = {int(uid) for uid in user_ids}
        if not target_ids or not self.active_connections:
            return

        targets = [
            ws
            for ws in self.active_connections
            if (self.connection_meta.get(ws) or {}).get("user_id") in target_ids
        ]
        await self._send_to_sockets(targets, data)

    async def _close_sessions(self, session_ids: set[int]) -> None:
        sockets = [
            socket for socket, meta in self.connection_meta.items()
            if meta.get("session_id") in session_ids
        ]
        for socket in sockets:
            self.disconnect(socket)
            try:
                await socket.close(code=1008)
            except RuntimeError:
                pass  # The browser may already have disconnected.

    def close_sessions_sync(self, session_ids: Iterable[int]) -> None:
        session_ids = set(session_ids)
        if session_ids and self.active_connections:
            self._dispatch_async(self._close_sessions(session_ids))

    def _dispatch_async(self, coro: Any) -> None:
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(coro, self._loop)
        else:
            try:
                loop = asyncio.get_event_loop()
                if loop.is_running():
                    loop.create_task(coro)
                else:
                    loop.run_until_complete(coro)
            except Exception as exc:
                logger.debug("WebSocket sync dispatch skipped: %s", exc)

    # Dispatches WebSocket broadcasts safely from synchronous contexts or background worker threads.
    def broadcast_sync(self, data: Dict[str, Any], *, authenticated_only: bool = False) -> None:
        """Thread-safe synchronous broadcast dispatch for standard route handlers."""
        if not self.active_connections:
            return
        if authenticated_only:
            sockets = [
                socket for socket in self.active_connections
                if self.connection_meta.get(socket, {}).get("user_id") is not None
            ]
            if sockets:
                self._dispatch_async(self._send_to_sockets(sockets, data))
        else:
            self._dispatch_async(self.broadcast(data))

    # Dispatches user-scoped WebSocket notifications safely from synchronous route handlers.
    def send_to_users_sync(self, user_ids: Iterable[int], data: Dict[str, Any]) -> None:
        """Thread-safe synchronous targeted dispatch to specific authenticated users."""
        if not self.active_connections:
            return
        target_ids = {int(uid) for uid in user_ids}
        has_match = any(
            (self.connection_meta.get(ws) or {}).get("user_id") in target_ids
            for ws in self.active_connections
        )
        if not has_match:
            return
        self._dispatch_async(self.send_to_users(target_ids, data))


# Global singleton instance for cross-module broadcast dispatch across routes and background tasks.
ws_manager = ConnectionManager()
