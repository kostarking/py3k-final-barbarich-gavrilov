import os
from datetime import datetime, timedelta, timezone
import jwt
from pwdlib import PasswordHash
from .models import User
from .db import Session

SECRET = os.getenv('SECRET_KEY', 'development-only-change-me')
hasher = PasswordHash.recommended()
def token(user):
    return jwt.encode({'sub': str(user.id), 'exp': datetime.now(timezone.utc) + timedelta(days=1)}, SECRET, algorithm='HS256')
def current_user(raw):
    if not raw: return None
    try:
        payload = jwt.decode(raw.removeprefix('Bearer '), SECRET, algorithms=['HS256'])
        with Session() as db: return db.get(User, int(payload['sub']))
    except (jwt.PyJWTError, ValueError, KeyError): return None
def require(info, roles=None):
    user = info.context.get('user')
    if not user: raise ValueError('Войдите в аккаунт')
    if roles and user.role not in roles: raise ValueError('Недостаточно прав')
    return user


def is_support_operator(user: User) -> bool:
    return user.role in ('organizer', 'support')


def can_access_ticket(user: User, owner_id: int) -> bool:
    return user.id == owner_id or is_support_operator(user)
