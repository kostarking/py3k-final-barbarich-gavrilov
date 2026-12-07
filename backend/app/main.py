import json, os, uuid
from pathlib import Path
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, UploadFile, File, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from strawberry.fastapi import GraphQLRouter
from .auth import can_access_ticket, current_user
from .db import Session
from .models import Ticket, Message, Notification, User
from sqlalchemy import select
from .schema import schema
from .support_live import broadcast, broadcast_notification, connections, notification_connections

app=FastAPI(title='Афиша API')
app.add_middleware(CORSMiddleware, allow_origins=os.getenv('CORS_ORIGINS','http://localhost:5173').split(','), allow_credentials=True, allow_methods=['*'], allow_headers=['*'])
async def context(request: Request = None, websocket: WebSocket = None):
    conn=request or websocket
    raw=conn.headers.get('authorization','') if conn else ''
    # graphql-transport-ws clients authenticate in connection_init payload
    if not raw and websocket:
        params=websocket.scope.get('connection_params') or {}
        raw=params.get('Authorization',params.get('authorization',''))
    return {'user':current_user(raw)}
app.include_router(GraphQLRouter(schema,context_getter=context),prefix='/graphql')
Path('/app/uploads' if os.path.isdir('/app') else 'uploads').mkdir(exist_ok=True)
upload_dir=Path('/app/uploads' if os.path.isdir('/app') else 'uploads')
app.mount('/uploads',StaticFiles(directory=upload_dir),name='uploads')
@app.post('/upload')
async def upload(file: UploadFile=File(...), authorization: str=Header(default='')):
    u=current_user(authorization)
    if not u or u.role!='organizer': raise HTTPException(403,'Недостаточно прав')
    if file.content_type not in ('image/jpeg','image/png','image/webp'): raise HTTPException(400,'Допустимы JPEG, PNG и WebP')
    data=await file.read(5*1024*1024+1)
    if len(data)>5*1024*1024: raise HTTPException(400,'Максимальный размер — 5 МБ')
    suffix={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[file.content_type]
    name=uuid.uuid4().hex+suffix; (upload_dir/name).write_bytes(data)
    return {'url':'/uploads/'+name}
@app.post('/avatar')
async def upload_avatar(file: UploadFile=File(...), authorization: str=Header(default='')):
    user = current_user(authorization)
    if not user: raise HTTPException(401, 'Войдите в аккаунт')
    if file.content_type not in ('image/jpeg','image/png','image/webp'): raise HTTPException(400,'Допустимы JPEG, PNG и WebP')
    data = await file.read(5*1024*1024+1)
    if len(data) > 5*1024*1024: raise HTTPException(400,'Максимальный размер — 5 МБ')
    suffix = {'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[file.content_type]
    name = uuid.uuid4().hex + suffix
    (upload_dir/name).write_bytes(data)
    with Session() as db:
        current = db.get(User, user.id)
        current.avatar = '/uploads/' + name
        db.commit()
    return {'url': '/uploads/' + name}
@app.websocket('/ws/chat/{ticket_id}')
async def chat(ws: WebSocket, ticket_id: int):
    user = current_user(ws.query_params.get('token', ''))
    with Session() as db:
        ticket = db.get(Ticket, ticket_id)
    if not user or not ticket or not can_access_ticket(user, ticket.user_id):
        await ws.close(code=1008)
        return
    await ws.accept()
    clients = connections.setdefault(ticket_id, set())
    clients.add(ws)
    try:
        while True:
            data = await ws.receive_json()
            text = data.get('text') if isinstance(data, dict) else None
            text = text.strip() if isinstance(text, str) else ''
            if not text or len(text) > 4000:
                await ws.send_json({'error': 'Введите сообщение длиной до 4000 символов'})
                continue
            with Session() as db:
                ticket = db.get(Ticket, ticket_id, with_for_update=True)
                live_notifications = []
                if not ticket or ticket.status != 'open':
                    payload = None
                else:
                    message = Message(ticket_id=ticket_id, user_id=user.id, text=text)
                    db.add(message)
                    db.flush()
                    if user.role in ('organizer', 'support'):
                        ticket_owner = ticket.user_id
                        live_notifications.append(Notification(user_id=ticket_owner, kind='reply', title='Новый ответ в обращении',
                                             body=ticket.subject, ticket_id=ticket.id))
                    else:
                        operators = db.scalars(select(User).where(User.role.in_(['organizer', 'support']), User.id != user.id))
                        for operator in operators:
                            live_notifications.append(Notification(user_id=operator.id, kind='reply', title='Новое сообщение в обращении',
                                                body=ticket.subject, ticket_id=ticket.id))
                    db.add_all(live_notifications)
                    db.commit()
                    sender = db.get(User, user.id)
                    payload = {'id': message.id, 'userId': user.id, 'text': text, 'avatar': sender.avatar, 'senderName': sender.name,
                               'createdAt': message.created_at.isoformat(), 'requestId': data.get('requestId')}
            if payload is None:
                await ws.send_json({'error': 'Обращение закрыто', 'status': 'closed'})
            else:
                await broadcast(ticket_id, payload)
                for item in live_notifications:
                    await broadcast_notification(item.user_id, {'id': item.id, 'kind': item.kind, 'title': item.title,
                        'body': item.body, 'ticketId': item.ticket_id, 'read': item.read,
                        'createdAt': item.created_at.isoformat()})
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(ws)
        if not clients:
            connections.pop(ticket_id, None)

@app.websocket('/ws/notifications')
async def notifications(ws: WebSocket):
    user = current_user(ws.query_params.get('token', ''))
    if not user:
        await ws.close(code=1008)
        return
    await ws.accept()
    clients = notification_connections.setdefault(user.id, set())
    clients.add(ws)
    try:
        while True:
            await ws.receive_text()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        clients.discard(ws)
        if not clients:
            notification_connections.pop(user.id, None)
