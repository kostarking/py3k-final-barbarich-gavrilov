import asyncio
from datetime import datetime, date, timezone
from typing import Optional, AsyncGenerator
from zoneinfo import ZoneInfo
import strawberry
from sqlalchemy import select, func, or_
from sqlalchemy.exc import IntegrityError
from .db import Session
from . import models as m
from .auth import can_access_ticket, current_user, hasher, is_support_operator, require, token
from .event_types import AGE_RATINGS, uses_sessions
from .support_live import broadcast, broadcast_notification

MOSCOW = ZoneInfo('Europe/Moscow')
listeners: dict[int, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}
def publish(showing):
    for loop, q in list(listeners.get(showing.id, set())):
        if not loop.is_closed(): loop.call_soon_threadsafe(q.put_nowait, (showing.id, showing.available))

def clean(value, label):
    value = value.strip()
    if not value: raise ValueError(f'Заполните поле: {label}')
    return value

SUPPORTED_CITIES = {city.casefold(): city for city in ('Москва', 'Санкт-Петербург')}

def supported_city(value: str) -> str:
    city = SUPPORTED_CITIES.get(value.strip().casefold())
    if city is None:
        raise ValueError('Выберите Москву или Санкт-Петербург')
    return city

def age_on(birth_date: date, today: date) -> int:
    birthday_passed = (today.month, today.day) >= (birth_date.month, birth_date.day)
    return today.year - birth_date.year - int(not birthday_passed)

def user_age(user: Optional[m.User]) -> Optional[int]:
    if user is not None and user.birth_date is not None:
        return age_on(user.birth_date, datetime.now(MOSCOW).date())
    return None

def viewer_age(info: strawberry.Info) -> Optional[int]:
    context = info.context or {}
    user = context.get('user')
    params = context.get('connection_params')
    if user is None and isinstance(params, dict):
        authorization = params.get('Authorization', params.get('authorization'))
        if isinstance(authorization, str):
            user = current_user(authorization)
    return user_age(user)

def profile_names(first_name: str, last_name: str, birth_date: date) -> tuple[str, str]:
    first_name = clean(first_name, 'Имя')
    last_name = clean(last_name, 'Фамилия')
    if len(first_name) > 100 or len(last_name) > 100:
        raise ValueError('Имя и фамилия должны содержать не более 100 символов каждое')
    today = datetime.now(MOSCOW).date()
    if birth_date > today:
        raise ValueError('Дата рождения не может быть в будущем')
    if age_on(birth_date, today) < 12:
        raise ValueError('Минимальный возраст — 12 лет')
    return first_name, last_name

@strawberry.type
class User:
    id: int
    name: str
    last_name: Optional[str]
    birth_date: Optional[date]
    username: str
    role: str
    avatar: str
@strawberry.type
class Auth:
    token: str
    user: User
@strawberry.type
class Venue:
    id: int
    owner_id: int
    name: str
    city: str
    address: str
    capacity: Optional[int]
    description: str
    photo: str
@strawberry.type
class TicketCategory:
    id: int
    name: str
    capacity: int
    available: int
    price_kopecks: int

@strawberry.input
class TicketCategoryInput:
    name: str
    capacity: int
    price_kopecks: int
    id: Optional[int] = None

def ticket_categories(showing_id):
    with Session() as db:
        return [TicketCategory(id=c.id, name=c.name, capacity=c.capacity, available=c.available, price_kopecks=c.price_kopecks)
                for c in db.scalars(select(m.TicketCategory).where(m.TicketCategory.showing_id == showing_id).order_by(m.TicketCategory.id))]

@strawberry.type
class Showing:
    id: int
    event_id: int
    starts_at: datetime
    capacity: int
    available: int
    @strawberry.field
    def categories(self) -> list[TicketCategory]: return ticket_categories(self.id)

@strawberry.type
class EventAdmission:
    id: int
    starts_at: datetime
    capacity: int
    available: int
    @strawberry.field
    def categories(self) -> list[TicketCategory]: return ticket_categories(self.id)

@strawberry.type
class Event:
    id: int
    owner_id: int
    venue_id: int
    name: str
    category: str
    age_rating: int
    cancelled: bool
    top_rank: Optional[int]
    description: str
    photo: str
    @strawberry.field
    def venue(self) -> Venue:
        with Session() as db: return to_venue(db.get(m.Venue, self.venue_id))
    @strawberry.field
    def showings(self) -> list[Showing]:
        with Session() as db:
            showings = db.scalars(event_inventory(self.id, admission=False).order_by(m.Showing.starts_at))
            return [to_showing(showing) for showing in showings]

    @strawberry.field
    def admission(self) -> Optional[EventAdmission]:
        with Session() as db:
            inventory = db.scalar(event_inventory(self.id, admission=True))
            if inventory is None:
                return None
            return EventAdmission(id=inventory.id, starts_at=inventory.starts_at, capacity=inventory.capacity, available=inventory.available)
@strawberry.type
class Booking:
    id: int
    seats: int
    cancelled: bool
    created_at: datetime
    starts_at: datetime
    showing: Optional[Showing]
    event: Event
    category_name: Optional[str]
@strawberry.type
class Message:
    id: int
    user_id: int
    text: str
    created_at: datetime
    avatar: str
    sender_name: str
@strawberry.type
class Ticket:
    id: int
    user_id: int
    subject: str
    status: str
    created_at: datetime
    @strawberry.field
    def messages(self, info: strawberry.Info) -> list[Message]:
        u = require(info)
        if not can_access_ticket(u, self.user_id):
            raise ValueError('Недостаточно прав')
        with Session() as db:
            rows = db.execute(select(m.Message, m.User).join(m.User, m.User.id == m.Message.user_id).where(m.Message.ticket_id == self.id).order_by(m.Message.id))
            return [Message(id=x.id,user_id=x.user_id,text=x.text,created_at=x.created_at,avatar=sender.avatar,sender_name=sender.name) for x, sender in rows]
@strawberry.type
class Notification:
    id: int
    kind: str
    title: str
    body: str
    ticket_id: Optional[int]
    event_id: Optional[int]
    read: bool
    created_at: datetime
@strawberry.type
class SeatUpdate:
    showing_id: int
    available: int

@strawberry.type
class EventSeatUpdate:
    event_id: int
    available: int

def to_user(x):
    return User(id=x.id, name=x.name, last_name=x.last_name, birth_date=x.birth_date, username=x.username, role=x.role, avatar=x.avatar)
def to_venue(x): return Venue(id=x.id,owner_id=x.owner_id,name=x.name,city=x.city,address=x.address,capacity=x.capacity,description=x.description,photo=x.photo)
def to_event(x):
    return Event(id=x.id, owner_id=x.owner_id, venue_id=x.venue_id, name=x.name, category=x.category,
                 age_rating=x.age_rating, cancelled=x.cancelled, top_rank=x.top_rank, description=x.description, photo=x.photo)
def to_showing(x): return Showing(id=x.id,event_id=x.event_id,starts_at=x.starts_at,capacity=x.capacity,available=x.available)
def to_ticket(x): return Ticket(id=x.id,user_id=x.user_id,subject=x.subject,status=x.status,created_at=x.created_at)
def to_notification(x): return Notification(id=x.id,kind=x.kind,title=x.title,body=x.body,ticket_id=x.ticket_id,event_id=x.event_id,read=x.read,created_at=x.created_at)
def event_notifications(db, event, showing_id=None):
    q = select(m.Booking.user_id).join(m.Showing).where(m.Showing.event_id == event.id, m.Booking.cancelled.is_(False))
    if showing_id is not None: q = q.where(m.Showing.id == showing_id)
    items = [m.Notification(user_id=user_id, kind='event_changed', title='Изменения в мероприятии', body=event.name, event_id=event.id) for user_id in db.scalars(q.distinct())]
    db.add_all(items)
    return items

async def send_event_notifications(items):
    for item in items:
        await broadcast_notification(item.user_id, {'id': item.id, 'kind': item.kind, 'title': item.title,
            'body': item.body, 'ticketId': None, 'eventId': item.event_id, 'read': item.read, 'createdAt': item.created_at.isoformat()})
def notify_operators(db, kind, title, body, ticket_id=None):
    created = []
    for user in db.scalars(select(m.User).where(m.User.role.in_(['organizer', 'support']))):
        item = m.Notification(user_id=user.id, kind=kind, title=title, body=body, ticket_id=ticket_id)
        db.add(item); created.append(item)
    return created

def to_booking(booking, inventory, event) -> Booking:
    with Session() as db:
        category = db.get(m.TicketCategory, booking.ticket_category_id) if booking.ticket_category_id is not None else None
    return Booking(id=booking.id, seats=booking.seats, cancelled=booking.cancelled, created_at=booking.created_at,
                   starts_at=inventory.starts_at, showing=None if inventory.is_admission else to_showing(inventory),
                   event=to_event(event), category_name=category.name if category else None)

def owned(db, cls, id, user, *, lock=False):
    x=db.get(cls, id, with_for_update=lock)
    if not x or x.owner_id != user.id: raise ValueError('Объект не найден или нет доступа')
    return x

def event_inventory(event_id: int, *, admission: bool):
    return select(m.Showing).where(m.Showing.event_id == event_id, m.Showing.is_admission.is_(admission))

def has_booking_history(db, showing_id: int) -> bool:
    return db.scalar(select(m.Booking.id).where(m.Booking.showing_id == showing_id).limit(1)) is not None

def event_has_finished(db, event_id: int) -> bool:
    last_start = db.scalar(select(func.max(m.Showing.starts_at)).where(m.Showing.event_id == event_id))
    return last_start is not None and last_start <= datetime.now(timezone.utc)

def require_upcoming_event(db, event_id: int):
    if event_has_finished(db, event_id): raise ValueError('Прошедшее мероприятие нельзя изменить или удалить')

def visible_upcoming():
    return or_(~select(m.Showing.id).where(m.Showing.event_id == m.Event.id).exists(),
               select(m.Showing.id).where(m.Showing.event_id == m.Event.id, m.Showing.starts_at > datetime.now(timezone.utc)).exists())

def configure_inventory(inventory, starts_at, capacity, *, check_categories=True):
    if starts_at is None or starts_at.utcoffset() is None or capacity is None or capacity < 1:
        raise ValueError('Укажите дату, время и количество мест больше нуля')
    if starts_at != inventory.starts_at and starts_at.astimezone(MOSCOW).date() <= datetime.now(MOSCOW).date():
        raise ValueError('Выберите дату не раньше завтрашнего дня по Москве')
    booked = inventory.capacity - inventory.available if inventory.id is not None else 0
    if capacity < booked:
        raise ValueError('Количество мест меньше числа уже забронированных')
    if inventory.id is not None and check_categories:
        with Session() as db:
            category_capacity = db.scalar(select(func.coalesce(func.sum(m.TicketCategory.capacity), 0)).where(m.TicketCategory.showing_id == inventory.id))
            if capacity < category_capacity:
                raise ValueError('Количество мест меньше суммы мест в категориях')
    inventory.starts_at = starts_at
    inventory.capacity = capacity
    inventory.available = capacity - booked

def reserve(db, inventory_query, event_id, user, seats, category_id=None) -> Booking:
    if seats < 1:
        raise ValueError('Выберите хотя бы одно место')
    event = db.get(m.Event, event_id, with_for_update={'read': True}) if event_id is not None else None
    if event is None or event.cancelled or event.deleted:
        raise ValueError('Бронирование недоступно')
    age = user_age(user)
    if age is not None and age < event.age_rating:
        raise ValueError('Мероприятие недоступно для вашего возраста')
    inventory = db.scalar(inventory_query.with_for_update())
    if inventory is None or inventory.starts_at <= datetime.now(timezone.utc):
        raise ValueError('Бронирование недоступно')
    if inventory.available < seats:
        raise ValueError('Билеты уже забронировали. Доступных мест недостаточно; проверьте актуальное количество.')
    categories_exist = db.scalar(select(m.TicketCategory.id).where(m.TicketCategory.showing_id == inventory.id).limit(1)) is not None
    if categories_exist:
        category = db.scalar(select(m.TicketCategory).where(m.TicketCategory.id == category_id, m.TicketCategory.showing_id == inventory.id).with_for_update())
        if category is None: raise ValueError('Выберите категорию билетов')
        if category.available < seats: raise ValueError('Билеты этой категории уже забронировали. Доступных мест недостаточно; проверьте актуальное количество.')
        category.available -= seats
    elif category_id is not None:
        raise ValueError('Категория билетов не найдена')
    inventory.available -= seats
    booking = m.Booking(user_id=user.id, showing_id=inventory.id, seats=seats, ticket_category_id=category_id)
    db.add(booking)
    db.commit()
    publish(inventory)
    return to_booking(booking, inventory, event)
@strawberry.type
class Query:
    @strawberry.field
    def top_events(self, info: strawberry.Info, city: str = '') -> list[Event]:
        with Session() as db:
            q = select(m.Event).join(m.Venue).where(m.Event.top_rank.is_not(None), m.Event.deleted.is_(False), m.Event.cancelled.is_(False), visible_upcoming())
            if city.strip(): q = q.where(m.Venue.city == supported_city(city))
            age = viewer_age(info)
            if age is not None: q = q.where(m.Event.age_rating <= age)
            return [to_event(event) for event in db.scalars(q.order_by(m.Event.top_rank))]
    @strawberry.field
    def favorite_events(self, info: strawberry.Info) -> list[Event]:
        user = require(info)
        with Session() as db:
            q = select(m.Event).join(m.Favorite, m.Favorite.event_id == m.Event.id).where(m.Favorite.user_id == user.id, m.Event.deleted.is_(False))
            age = user_age(user)
            if age is not None: q = q.where(m.Event.age_rating <= age)
            return [to_event(event) for event in db.scalars(q.order_by(m.Event.id.desc()))]
    @strawberry.field
    def me(self, info: strawberry.Info) -> Optional[User]:
        u=info.context.get('user'); return to_user(u) if u else None
    @strawberry.field
    def venues(self, search: str = '', city: str = '') -> list[Venue]:
        query = select(m.Venue)
        if city.strip():
            query = query.where(m.Venue.city.icontains(city.strip(), autoescape=True))
        for word in search.split():
            query = query.where(or_(m.Venue.name.icontains(word, autoescape=True),
                                    m.Venue.city.icontains(word, autoescape=True),
                                    m.Venue.address.icontains(word, autoescape=True)))
        with Session() as db:
            return [to_venue(venue) for venue in db.scalars(query.order_by(m.Venue.id.desc()))]
    @strawberry.field
    def events(self, info: strawberry.Info, search: str='', category: str='', city: str='', on_date: Optional[date]=None, include_past: bool=False) -> list[Event]:
        with Session() as db:
            q = select(m.Event).join(m.Venue).where(m.Event.deleted.is_(False))
            if not include_past: q = q.where(visible_upcoming())
            age = viewer_age(info)
            if age is not None:
                q = q.where(m.Event.age_rating <= age)
            if category.strip():
                q = q.where(m.Event.category.icontains(category.strip(), autoescape=True))
            if city.strip():
                q = q.where(m.Venue.city.icontains(city.strip(), autoescape=True))
            for word in search.split():
                q = q.where(or_(m.Event.name.icontains(word, autoescape=True),
                                m.Event.description.icontains(word, autoescape=True),
                                m.Venue.name.icontains(word, autoescape=True),
                                m.Venue.city.icontains(word, autoescape=True),
                                m.Venue.address.icontains(word, autoescape=True)))
            if on_date:
                starts_at = m.Showing.starts_at
                if db.bind.dialect.name == 'postgresql':
                    starts_at = func.timezone(MOSCOW.key, starts_at)
                q = q.where(m.Event.id.in_(select(m.Showing.event_id).where(func.date(starts_at) == on_date)))
            return [to_event(x) for x in db.scalars(q.order_by(m.Event.id.desc()))]

    @strawberry.field
    def organizer_events(self, info: strawberry.Info) -> list[Event]:
        user = require(info, ['organizer'])
        query = select(m.Event).where(m.Event.owner_id == user.id, m.Event.deleted.is_(False)).order_by(m.Event.id.desc())
        with Session() as db:
            return [to_event(event) for event in db.scalars(query)]
    @strawberry.field
    def bookings(self, info: strawberry.Info) -> list[Booking]:
        u=require(info)
        with Session() as db:
            out=[]
            for b in db.scalars(select(m.Booking).where(m.Booking.user_id==u.id).order_by(m.Booking.id.desc())):
                s=db.get(m.Showing,b.showing_id); e=db.get(m.Event,s.event_id)
                out.append(to_booking(b, s, e))
            return out
    @strawberry.field
    def tickets(self, info: strawberry.Info) -> list[Ticket]:
        u=require(info)
        with Session() as db:
            q=select(m.Ticket).order_by(m.Ticket.id.desc())
            if not is_support_operator(u):
                q = q.where(m.Ticket.user_id == u.id)
            return [to_ticket(x) for x in db.scalars(q)]

    @strawberry.field
    def ticket(self, info: strawberry.Info, id: int) -> Optional[Ticket]:
        user = require(info)
        with Session() as db:
            ticket = db.get(m.Ticket, id)
            return to_ticket(ticket) if ticket and can_access_ticket(user, ticket.user_id) else None
    @strawberry.field
    def notifications(self, info: strawberry.Info) -> list[Notification]:
        user = require(info)
        with Session() as db:
            q = select(m.Notification).where(m.Notification.user_id == user.id).order_by(m.Notification.id.desc()).limit(40)
            return [to_notification(item) for item in db.scalars(q)]
@strawberry.type
class Mutation:
    @strawberry.mutation
    def set_event_top_rank(self, info: strawberry.Info, event_id: int, rank: Optional[int] = None) -> bool:
        user = require(info, ['organizer'])
        if rank is not None and not 1 <= rank <= 10: raise ValueError('Выберите место от 1 до 10')
        with Session() as db:
            event = owned(db, m.Event, event_id, user, lock=True)
            if event.deleted or event.cancelled: raise ValueError('Мероприятие недоступно')
            if rank is not None and db.scalar(select(m.Event.id).where(m.Event.top_rank == rank, m.Event.id != event_id)):
                raise ValueError('Это место уже занято другим мероприятием')
            event.top_rank = rank
            try: db.commit()
            except IntegrityError as exc: raise ValueError('Это место уже занято другим мероприятием') from exc
            return True
    @strawberry.mutation
    def set_favorite(self, info: strawberry.Info, event_id: int, favorite: bool) -> bool:
        user = require(info)
        with Session() as db:
            event = db.get(m.Event, event_id)
            if not event or event.deleted: raise ValueError('Мероприятие не найдено')
            age = user_age(user)
            if age is not None and age < event.age_rating: raise ValueError('Мероприятие недоступно для вашего возраста')
            entry = db.get(m.Favorite, (user.id, event_id))
            if favorite and not entry: db.add(m.Favorite(user_id=user.id, event_id=event_id))
            if not favorite and entry: db.delete(entry)
            db.commit()
            return favorite
    @strawberry.mutation
    def delete_ticket_category(self, info: strawberry.Info, id: int) -> bool:
        user = require(info, ['organizer'])
        with Session() as db:
            category = db.get(m.TicketCategory, id, with_for_update=True)
            if not category: raise ValueError('Категория не найдена')
            showing = db.get(m.Showing, category.showing_id, with_for_update=True)
            owned(db, m.Event, showing.event_id, user)
            require_upcoming_event(db, showing.event_id)
            if db.scalar(select(m.Booking.id).where(m.Booking.ticket_category_id == id).limit(1)):
                raise ValueError('Нельзя удалить категорию с историей бронирований')
            db.delete(category); db.commit(); return True
    @strawberry.mutation
    def save_ticket_category(self, info: strawberry.Info, showing_id: int, name: str, capacity: int, price_kopecks: int, id: Optional[int] = None) -> TicketCategory:
        user = require(info, ['organizer'])
        name = clean(name, 'Категория билетов')
        if len(name) > 100 or capacity < 1 or price_kopecks < 0: raise ValueError('Проверьте название, количество и цену')
        with Session() as db:
            inventory = db.get(m.Showing, showing_id, with_for_update=True)
            if not inventory: raise ValueError('Мероприятие не найдено')
            event = owned(db, m.Event, inventory.event_id, user)
            require_upcoming_event(db, inventory.event_id)
            if event.cancelled or event.deleted: raise ValueError('Мероприятие отменено')
            category = db.get(m.TicketCategory, id, with_for_update=True) if id is not None else m.TicketCategory(showing_id=showing_id, available=capacity)
            if category is None or category.showing_id != showing_id: raise ValueError('Категория не найдена')
            booked = category.capacity - category.available if id is not None else 0
            if capacity < booked: raise ValueError('Количество мест меньше числа бронирований')
            others = db.scalar(select(func.coalesce(func.sum(m.TicketCategory.capacity), 0)).where(m.TicketCategory.showing_id == showing_id, m.TicketCategory.id != (id or 0)))
            if others + capacity > inventory.capacity: raise ValueError('Общее количество мест категорий превышает вместимость')
            if db.scalar(select(m.Booking.id).where(m.Booking.showing_id == showing_id, m.Booking.ticket_category_id.is_(None), m.Booking.cancelled.is_(False)).limit(1)):
                raise ValueError('Нельзя добавить категории при наличии бронирований без категории')
            category.name = name; category.capacity = capacity; category.available = capacity - booked; category.price_kopecks = price_kopecks
            db.add(category); db.commit()
            return TicketCategory(id=category.id, name=category.name, capacity=category.capacity, available=category.available, price_kopecks=category.price_kopecks)
    @strawberry.mutation
    def register(self, username: str, password: str, first_name: str, last_name: str, birth_date: date) -> Auth:
        username = clean(username, 'Логин').lower()
        if len(username) > 100:
            raise ValueError('Логин должен содержать не более 100 символов')
        if not password:
            raise ValueError('Введите пароль')
        first_name, last_name = profile_names(first_name, last_name, birth_date)
        with Session() as db:
            user = m.User(name=first_name, last_name=last_name, birth_date=birth_date,
                          username=username, password=hasher.hash(password), role='user')
            db.add(user)
            try:
                db.commit()
            except IntegrityError as exc:
                raise ValueError('Этот логин уже занят') from exc
            return Auth(token=token(user), user=to_user(user))

    @strawberry.mutation
    def login(self, username: str, password: str) -> Auth:
        with Session() as db:
            user = db.scalar(select(m.User).where(m.User.username == username.strip().lower()))
            if not user or not hasher.verify(password, user.password):
                raise ValueError('Неверный логин или пароль')
            return Auth(token=token(user), user=to_user(user))

    @strawberry.mutation
    def update_profile(self, info: strawberry.Info, first_name: str, last_name: str, birth_date: date) -> User:
        current = require(info)
        first_name, last_name = profile_names(first_name, last_name, birth_date)
        with Session() as db:
            user = db.get(m.User, current.id, with_for_update=True)
            if user is None:
                raise ValueError('Аккаунт не найден')
            user.name = first_name
            user.last_name = last_name
            user.birth_date = birth_date
            db.commit()
            return to_user(user)
    @strawberry.mutation
    def save_venue(self, info: strawberry.Info, name: str, city: str, address: str, description: str='', photo: str='', id: Optional[int]=None, capacity: Optional[int]=None) -> Venue:
        u=require(info,['organizer'])
        with Session() as db:
            x=owned(db,m.Venue,id,u,lock=True) if id else m.Venue(owner_id=u.id)
            if capacity is not None and capacity < 1: raise ValueError('Вместимость должна быть больше нуля')
            if id and capacity is not None and db.scalar(select(m.Showing.id).join(m.Event).where(m.Event.venue_id == id, m.Showing.capacity > capacity).limit(1)):
                raise ValueError('Вместимость меньше количества мест в существующем мероприятии или сеансе')
            x.capacity = capacity
            x.name=clean(name,'Название'); x.city=supported_city(city); x.address=clean(address,'Адрес'); x.description=description; x.photo=photo
            db.add(x); db.commit(); return to_venue(x)
    @strawberry.mutation
    def delete_venue(self, info: strawberry.Info, id: int) -> bool:
        u=require(info,['organizer'])
        with Session() as db:
            x=owned(db,m.Venue,id,u)
            if db.scalar(select(m.Event.id).where(m.Event.venue_id==id).limit(1)): raise ValueError('Сначала удалите мероприятия площадки')
            db.delete(x); db.commit(); return True
    @strawberry.mutation
    async def save_event(self, info: strawberry.Info, venue_id: int, name: str, category: str, description: str = '',
                   photo: str = '', id: Optional[int] = None, starts_at: Optional[datetime] = None,
                   ticket_capacity: Optional[int] = None, city: Optional[str] = None,
                   age_rating: Optional[int] = None, ticket_categories: Optional[list[TicketCategoryInput]] = None) -> Event:
        user = require(info, ['organizer'])
        category = clean(category, 'Категория')
        if age_rating is not None and age_rating not in AGE_RATINGS:
            allowed = ', '.join(f'{rating}+' for rating in AGE_RATINGS)
            raise ValueError(f'Допустимые рейтинги: {allowed}')
        with Session() as db:
            venue = owned(db, m.Venue, venue_id, user, lock=True)
            if venue.capacity is not None and ticket_capacity is not None and ticket_capacity > venue.capacity:
                raise ValueError('Количество билетов превышает вместимость площадки')
            venue_city = supported_city(venue.city)
            if city is not None and supported_city(city) != venue_city:
                raise ValueError('Выберите площадку в городе мероприятия')
            event = owned(db, m.Event, id, user, lock=True) if id is not None else m.Event(owner_id=user.id)
            if id is not None: require_upcoming_event(db, id)
            if id is not None and event.venue_id != venue_id and venue.capacity is not None and db.scalar(select(m.Showing.id).where(m.Showing.event_id == id, m.Showing.capacity > venue.capacity).limit(1)):
                raise ValueError('Количество мест мероприятия превышает вместимость площадки')
            admission = db.scalar(event_inventory(id, admission=True).with_for_update()) if id is not None else None
            previous = (event.venue_id, event.name, event.category, event.age_rating, event.description, event.photo, admission.starts_at if admission else None, admission.capacity if admission else None) if id is not None else None
            has_sessions = id is not None and db.scalar(event_inventory(id, admission=False).limit(1)) is not None
            # Older events with multiple sessions keep their schedule until the organizer removes it.
            legacy_schedule = has_sessions and not uses_sessions(event.category) and not uses_sessions(category)
            scheduled = uses_sessions(category) or legacy_schedule
            if scheduled:
                if starts_at is not None or ticket_capacity is not None:
                    raise ValueError('Для мероприятия с сеансами укажите время и места в расписании')
                if admission is not None:
                    if has_booking_history(db, admission.id):
                        raise ValueError('Нельзя перейти на сеансы, если у мероприятия есть история бронирований')
                    db.delete(admission)
                    admission = None
            elif has_sessions:
                raise ValueError('Перед изменением формата удалите сеансы мероприятия')

            event.venue_id = venue.id
            event.name = clean(name, 'Название')
            event.category = category
            if age_rating is not None:
                event.age_rating = age_rating
            event.description = description
            event.photo = photo
            db.add(event)
            if not scheduled:
                if admission is None or starts_at is not None or ticket_capacity is not None:
                    db.flush()
                    admission = admission or m.Showing(event_id=event.id, is_admission=True)
                    configure_inventory(admission, starts_at, ticket_capacity, check_categories=ticket_categories is None)
                    db.add(admission)
                if ticket_categories is not None:
                    db.flush()
                    if sum(item.capacity for item in ticket_categories) > admission.capacity:
                        raise ValueError('Общее количество мест категорий превышает вместимость')
                    existing = {c.id: c for c in db.scalars(select(m.TicketCategory).where(m.TicketCategory.showing_id == admission.id).with_for_update())}
                    seen = set()
                    for item in ticket_categories:
                        name = clean(item.name, 'Категория билетов')
                        if len(name) > 100 or item.capacity < 1 or item.price_kopecks < 0: raise ValueError('Проверьте название, количество и цену категории')
                        if item.id is not None and (item.id not in existing or item.id in seen): raise ValueError('Категория не найдена или повторяется')
                        entry = existing[item.id] if item.id is not None else m.TicketCategory(showing_id=admission.id)
                        booked = entry.capacity - entry.available if item.id is not None else 0
                        if item.capacity < booked: raise ValueError('Количество мест меньше числа бронирований')
                        entry.name = name; entry.capacity = item.capacity; entry.available = item.capacity - booked; entry.price_kopecks = item.price_kopecks
                        db.add(entry)
                        if item.id is not None: seen.add(item.id)
                    for key, entry in existing.items():
                        if key not in seen:
                            if db.scalar(select(m.Booking.id).where(m.Booking.ticket_category_id == key).limit(1)): raise ValueError('Нельзя удалить категорию с историей бронирований')
                            db.delete(entry)
                    if ticket_categories and db.scalar(select(m.Booking.id).where(m.Booking.showing_id == admission.id, m.Booking.ticket_category_id.is_(None), m.Booking.cancelled.is_(False)).limit(1)):
                        raise ValueError('Нельзя добавить категории при наличии бронирований без категории')
            elif ticket_categories:
                raise ValueError('Для мероприятий с сеансами категории задаются у сеанса')
            current = (event.venue_id, event.name, event.category, event.age_rating, event.description, event.photo, admission.starts_at if admission else None, admission.capacity if admission else None)
            notifications = event_notifications(db, event) if previous is not None and previous != current else []
            db.commit()
            if admission is not None:
                publish(admission)
            result = to_event(event)
        await send_event_notifications(notifications)
        return result
    @strawberry.mutation
    def delete_event(self, info: strawberry.Info, id: int) -> bool:
        u=require(info,['organizer'])
        with Session() as db:
            x=owned(db,m.Event,id,u,lock=True)
            require_upcoming_event(db, id)
            inventory = list(db.scalars(select(m.Showing).where(m.Showing.event_id == id).with_for_update()))
            for entry in inventory:
                for booking in db.scalars(select(m.Booking).where(m.Booking.showing_id == entry.id, m.Booking.cancelled.is_(False))):
                    booking.cancelled = True
                entry.available = entry.capacity
            x.cancelled = True
            x.deleted = True
            x.top_rank = None
            db.commit()
            for entry in inventory: publish(entry)
            return True
    @strawberry.mutation
    def cancel_event(self, info: strawberry.Info, id: int) -> bool:
        user = require(info, ['organizer'])
        with Session() as db:
            event = owned(db, m.Event, id, user, lock=True)
            require_upcoming_event(db, id)
            if event.deleted: raise ValueError('Мероприятие не найдено')
            if event.cancelled: return True
            inventory = list(db.scalars(select(m.Showing).where(m.Showing.event_id == id).with_for_update()))
            for entry in inventory:
                for booking in db.scalars(select(m.Booking).where(m.Booking.showing_id == entry.id, m.Booking.cancelled.is_(False))):
                    booking.cancelled = True
                entry.available = entry.capacity
            event.cancelled = True
            event.top_rank = None
            db.commit()
            for entry in inventory: publish(entry)
            return True
    @strawberry.mutation
    async def save_showing(self, info: strawberry.Info, event_id: int, starts_at: datetime, capacity: int, id: Optional[int]=None) -> Showing:
        u=require(info,['organizer'])
        with Session() as db:
            event = owned(db, m.Event, event_id, u, lock=True)
            require_upcoming_event(db, event_id)
            venue = db.get(m.Venue, event.venue_id, with_for_update=True)
            if venue.capacity is not None and capacity > venue.capacity:
                raise ValueError('Количество мест превышает вместимость площадки')
            if id is not None:
                s = db.scalar(event_inventory(event_id, admission=False).where(m.Showing.id == id).with_for_update())
                if not s or s.event_id!=event_id: raise ValueError('Сеанс не найден')
            else:
                if not uses_sessions(event.category):
                    raise ValueError('Для этой категории время и билеты задаются у мероприятия')
                s = m.Showing(event_id=event_id)
            if starts_at.utcoffset() is None: raise ValueError('Укажите часовой пояс времени сеанса')
            duplicate = event_inventory(event_id, admission=False).where(m.Showing.starts_at == starts_at)
            if id is not None: duplicate = duplicate.where(m.Showing.id != id)
            if db.scalar(duplicate.limit(1)) is not None:
                raise ValueError('На это время уже добавлен сеанс этого мероприятия')
            changed = id is not None and (s.starts_at != starts_at or s.capacity != capacity)
            configure_inventory(s, starts_at, capacity)
            db.add(s)
            notifications = event_notifications(db, event, showing_id=id) if changed else []
            db.commit(); publish(s); result = to_showing(s)
        await send_event_notifications(notifications)
        return result
    @strawberry.mutation
    def delete_showing(self, info: strawberry.Info, id: int) -> bool:
        u=require(info,['organizer'])
        with Session() as db:
            s=db.get(m.Showing,id)
            if not s or s.is_admission: raise ValueError('Сеанс не найден')
            owned(db, m.Event, s.event_id, u, lock=True)
            require_upcoming_event(db, s.event_id)
            s = db.get(m.Showing, id, with_for_update=True, populate_existing=True)
            if not s or s.is_admission: raise ValueError('Сеанс не найден')
            if has_booking_history(db, id): raise ValueError('Нельзя удалить сеанс с историей бронирований')
            for category in db.scalars(select(m.TicketCategory).where(m.TicketCategory.showing_id == id)): db.delete(category)
            db.delete(s); db.commit(); return True
    @strawberry.mutation
    def book(self, info: strawberry.Info, showing_id: int, seats: int, category_id: Optional[int] = None) -> Booking:
        user = require(info)
        query = select(m.Showing).where(m.Showing.id == showing_id, m.Showing.is_admission.is_(False))
        with Session() as db:
            event_id = db.scalar(query.with_only_columns(m.Showing.event_id))
            return reserve(db, query, event_id, user, seats, category_id)

    @strawberry.mutation
    def book_event(self, info: strawberry.Info, event_id: int, seats: int = 1, category_id: Optional[int] = None) -> Booking:
        user = require(info)
        with Session() as db:
            return reserve(db, event_inventory(event_id, admission=True), event_id, user, seats, category_id)
    @strawberry.mutation
    def cancel_booking(self, info: strawberry.Info, id: int, seats: Optional[int] = None) -> bool:
        u=require(info)
        with Session() as db:
            b=db.scalar(select(m.Booking).where(m.Booking.id==id).with_for_update())
            if not b or b.user_id!=u.id: raise ValueError('Бронирование не найдено')
            if b.cancelled: raise ValueError('Бронирование уже отменено')
            count = b.seats if seats is None else seats
            if count < 1 or count > b.seats: raise ValueError('Выберите количество билетов в пределах бронирования')
            s=db.scalar(select(m.Showing).where(m.Showing.id==b.showing_id).with_for_update())
            if s.starts_at <= datetime.now(timezone.utc): raise ValueError('Мероприятие уже началось' if s.is_admission else 'Сеанс уже начался')
            if b.ticket_category_id is not None:
                category = db.get(m.TicketCategory, b.ticket_category_id, with_for_update=True)
                category.available += count
            if count == b.seats:
                b.cancelled = True
            else:
                b.seats -= count
                db.add(m.Booking(user_id=b.user_id, showing_id=b.showing_id, ticket_category_id=b.ticket_category_id,
                                 seats=count, cancelled=True, created_at=b.created_at))
            s.available += count; db.commit(); publish(s); return True
    @strawberry.mutation
    async def create_ticket(self, info: strawberry.Info, subject: str) -> Ticket:
        u=require(info, ['user'])
        with Session() as db:
            t=m.Ticket(user_id=u.id,subject=clean(subject,'Тема')); db.add(t); db.flush()
            created = notify_operators(db, 'new_ticket', 'Новое обращение', t.subject, t.id)
            db.commit(); result = to_ticket(t)
        for item in created:
            await broadcast_notification(item.user_id, {'id': item.id, 'kind': item.kind, 'title': item.title,
                'body': item.body, 'ticketId': item.ticket_id, 'read': item.read, 'createdAt': item.created_at.isoformat()})
        return result
    @strawberry.mutation
    async def set_ticket_status(self, info: strawberry.Info, id: int, status: str) -> Ticket:
        require(info, ['organizer'])
        if status not in ('open', 'closed'):
            raise ValueError('Неизвестный статус')
        with Session() as db:
            ticket = db.get(m.Ticket, id, with_for_update=True)
            if not ticket:
                raise ValueError('Обращение не найдено')
            ticket.status = status
            db.add(m.Notification(user_id=ticket.user_id,
                                  kind='ticket_closed' if status == 'closed' else 'ticket_reopened',
                                  title='Обращение закрыто' if status == 'closed' else 'Обращение открыто',
                                  body=ticket.subject, ticket_id=ticket.id))
            db.commit()
            result = to_ticket(ticket)
            notification = db.scalar(select(m.Notification).where(m.Notification.ticket_id == ticket.id,
                m.Notification.kind == ('ticket_closed' if status == 'closed' else 'ticket_reopened')).order_by(m.Notification.id.desc()))
        if notification:
            await broadcast_notification(notification.user_id, {'id': notification.id, 'kind': notification.kind,
                'title': notification.title, 'body': notification.body, 'ticketId': notification.ticket_id,
                'read': notification.read, 'createdAt': notification.created_at.isoformat()})
        await broadcast(id, {'status': status})
        return result
    @strawberry.mutation
    def mark_notification_read(self, info: strawberry.Info, id: int) -> bool:
        user = require(info)
        with Session() as db:
            notification = db.scalar(select(m.Notification).where(m.Notification.id == id, m.Notification.user_id == user.id).with_for_update())
            if notification is None:
                raise ValueError('Уведомление не найдено')
            notification.read = True
            db.commit()
        return True

    @strawberry.mutation
    def mark_notifications_read(self, info: strawberry.Info) -> bool:
        user = require(info)
        with Session() as db:
            db.query(m.Notification).filter(m.Notification.user_id == user.id, m.Notification.read.is_(False)).update({'read': True})
            db.commit()
        return True
async def inventory_updates(query, age):
    with Session() as db:
        if age is not None:
            query = query.join(m.Event).where(m.Event.age_rating <= age)
        inventory = db.scalar(query)
        if inventory is None:
            raise ValueError('Места недоступны')
        inventory_id = inventory.id
        available = inventory.available
    queue = asyncio.Queue()
    listener = (asyncio.get_running_loop(), queue)
    subscribers = listeners.setdefault(inventory_id, set())
    subscribers.add(listener)
    try:
        yield available
        while True:
            _, available = await queue.get()
            yield available
    finally:
        subscribers.discard(listener)
        if not subscribers:
            listeners.pop(inventory_id)

@strawberry.type
class Subscription:
    @strawberry.subscription
    async def seats(self, info: strawberry.Info, showing_id: int) -> AsyncGenerator[SeatUpdate, None]:
        query = select(m.Showing).where(m.Showing.id == showing_id, m.Showing.is_admission.is_(False))
        updates = inventory_updates(query, viewer_age(info))
        try:
            async for available in updates:
                yield SeatUpdate(showing_id=showing_id, available=available)
        finally:
            await updates.aclose()

    @strawberry.subscription
    async def event_seats(self, info: strawberry.Info, event_id: int) -> AsyncGenerator[EventSeatUpdate, None]:
        updates = inventory_updates(event_inventory(event_id, admission=True), viewer_age(info))
        try:
            async for available in updates:
                yield EventSeatUpdate(event_id=event_id, available=available)
        finally:
            await updates.aclose()
schema=strawberry.Schema(query=Query,mutation=Mutation,subscription=Subscription)
