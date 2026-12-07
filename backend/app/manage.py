import argparse
from sqlalchemy import select
from .db import Session
from .models import User
from .auth import hasher
parser = argparse.ArgumentParser()
parser.add_argument('role', choices=['organizer', 'support'])
parser.add_argument('username')
parser.add_argument('name')
parser.add_argument('password')
args = parser.parse_args()
username = args.username.strip().lower()
if not username or len(username) > 100:
    parser.error('Введите логин длиной до 100 символов')
if not args.password:
    parser.error('Введите пароль')

with Session() as db:
    if db.scalar(select(User).where(User.username == username)):
        parser.error('Этот логин уже занят')
    db.add(User(name=args.name, username=username, password=hasher.hash(args.password), role=args.role))
    db.commit()
print('Пользователь создан')
