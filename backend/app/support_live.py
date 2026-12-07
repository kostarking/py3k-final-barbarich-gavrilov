from fastapi import WebSocket, WebSocketDisconnect

connections: dict[int, set[WebSocket]] = {}
notification_connections: dict[int, set[WebSocket]] = {}


async def broadcast(ticket_id: int, payload: dict):
    clients = connections.get(ticket_id)
    if not clients:
        return
    for client in tuple(clients):
        try:
            await client.send_json(payload)
        except (OSError, RuntimeError, WebSocketDisconnect):
            clients.discard(client)

async def broadcast_notification(user_id: int, payload: dict):
    clients = notification_connections.get(user_id)
    if not clients:
        return
    for client in tuple(clients):
        try:
            await client.send_json(payload)
        except (OSError, RuntimeError, WebSocketDisconnect):
            clients.discard(client)
