import asyncio
import json

from fastapi import WebSocket

from . import db


class EventHub:
    def __init__(self) -> None:
        self._clients: dict[str, set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, project_id: str, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._clients.setdefault(project_id, set()).add(ws)
        backlog = db.list_events(project_id)
        if backlog:
            await ws.send_text(json.dumps(backlog[-1], default=str))

    async def disconnect(self, project_id: str, ws: WebSocket) -> None:
        async with self._lock:
            self._clients.get(project_id, set()).discard(ws)

    async def emit(self, project_id: str, run_id: str | None, etype: str, data: dict) -> None:
        event = db.record_event(project_id, run_id, etype, data)
        async with self._lock:
            targets = list(self._clients.get(project_id, set()))
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(json.dumps(event, default=str))
            except Exception:  # noqa: BLE001
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._clients.get(project_id, set()).discard(ws)


hub = EventHub()
