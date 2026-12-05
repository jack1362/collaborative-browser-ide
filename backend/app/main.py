import os
import time
from dataclasses import dataclass, field

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect


@dataclass
class CollaborationRoom:
    clients: dict[WebSocket, int] = field(default_factory=dict)
    document_updates: list[str] = field(default_factory=list)
    awareness_updates: dict[int, str] = field(default_factory=dict)
    initialized: bool = False
    initializer_client_id: int | None = None
    last_activity: float = field(default_factory=time.monotonic)


app = FastAPI(title="Collab IDE Collaboration Server")
rooms: dict[str, CollaborationRoom] = {}
ALLOWED_ORIGINS = {
    origin.strip()
    for origin in os.getenv("COLLAB_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
}
ROOM_TTL_SECONDS = int(os.getenv("COLLAB_ROOM_TTL_SECONDS", "86400"))


def prune_inactive_rooms() -> None:
    cutoff = time.monotonic() - ROOM_TTL_SECONDS
    expired_room_keys = [
        key
        for key, room in rooms.items()
        if not room.clients and room.last_activity < cutoff
    ]

    for key in expired_room_keys:
        rooms.pop(key, None)


async def broadcast(
    room: CollaborationRoom,
    message: dict[str, object],
    exclude: WebSocket | None = None,
) -> None:
    disconnected: list[WebSocket] = []

    for client in tuple(room.clients):
        if client is exclude:
            continue

        try:
            await client.send_json(message)
        except RuntimeError:
            disconnected.append(client)

    for client in disconnected:
        room.clients.pop(client, None)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.websocket("/ws")
async def collaboration_socket(
    websocket: WebSocket,
    project: str = Query(min_length=1, max_length=100),
    client_id: int = Query(ge=0),
) -> None:
    origin = websocket.headers.get("origin")
    if ALLOWED_ORIGINS and origin not in ALLOWED_ORIGINS:
        await websocket.close(code=1008, reason="Origin is not allowed")
        return

    prune_inactive_rooms()
    await websocket.accept()

    key = project
    room = rooms.setdefault(key, CollaborationRoom())
    room.clients[websocket] = client_id

    should_initialize = (
        not room.initialized and room.initializer_client_id is None
    )
    if should_initialize:
        room.initializer_client_id = client_id

    await websocket.send_json(
        {
            "type": "sync",
            "updates": room.document_updates,
            "awarenessUpdates": list(room.awareness_updates.values()),
            "initialize": should_initialize,
        }
    )

    try:
        while True:
            message = await websocket.receive_json()
            if not isinstance(message, dict):
                continue

            message_type = message.get("type")
            room.last_activity = time.monotonic()

            if message_type == "document-update":
                update = message.get("update")
                if not isinstance(update, str):
                    continue

                room.document_updates.append(update)
                room.initialized = True
                room.initializer_client_id = None
                await broadcast(room, message, exclude=websocket)

            elif message_type == "awareness":
                update = message.get("update")
                if isinstance(update, str):
                    room.awareness_updates[client_id] = update
                    await broadcast(room, message, exclude=websocket)

            elif message_type == "ping":
                await websocket.send_json({"type": "pong"})

    except WebSocketDisconnect:
        pass
    finally:
        room.clients.pop(websocket, None)
        room.awareness_updates.pop(client_id, None)
        room.last_activity = time.monotonic()

        if not room.initialized and room.initializer_client_id == client_id:
            room.initializer_client_id = None

        await broadcast(room, {"type": "leave", "clientId": client_id})

        if not room.clients and not room.document_updates:
            rooms.pop(key, None)
