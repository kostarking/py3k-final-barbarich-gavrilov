from datetime import date, datetime, timezone
from typing import Optional
from sqlalchemy import String, Text, Integer, ForeignKey, Date, DateTime, Boolean, CheckConstraint, Index, false, text
from sqlalchemy.orm import Mapped, mapped_column
from .db import Base
from .event_types import AGE_RATINGS, DEFAULT_AGE_RATING

def now(): return datetime.now(timezone.utc)
class User(Base):
    __tablename__ = 'users'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[Optional[str]] = mapped_column(String(100))
    birth_date: Mapped[Optional[date]] = mapped_column(Date)
    # Keep the original column so existing login identifiers are preserved.
    username: Mapped[str] = mapped_column('email', String(255), unique=True, index=True)
    password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default='user')
    avatar: Mapped[str] = mapped_column(String(500), default='', server_default='')
class Venue(Base):
    __tablename__ = 'venues'
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    name: Mapped[str] = mapped_column(String(200))
    city: Mapped[str] = mapped_column(String(100))
    address: Mapped[str] = mapped_column(String(250))
    capacity: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    description: Mapped[str] = mapped_column(Text, default='')
    photo: Mapped[str] = mapped_column(String(500), default='')
class Event(Base):
    __tablename__ = 'events'
    __table_args__ = (CheckConstraint(f'age_rating IN {AGE_RATINGS}', name='ck_events_age_rating'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    cancelled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    deleted: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    top_rank: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, unique=True)
    venue_id: Mapped[int] = mapped_column(ForeignKey('venues.id'))
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100))
    age_rating: Mapped[int] = mapped_column(Integer, default=DEFAULT_AGE_RATING, server_default=str(DEFAULT_AGE_RATING))
    description: Mapped[str] = mapped_column(Text, default='')
    photo: Mapped[str] = mapped_column(String(500), default='')
class Favorite(Base):
    __tablename__ = 'favorites'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey('events.id'), primary_key=True)
class Showing(Base):
    __tablename__ = 'showings'
    __table_args__ = (Index('uq_showings_event_admission', 'event_id', unique=True,
                            postgresql_where=text('is_admission'), sqlite_where=text('is_admission')),)
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey('events.id'))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    capacity: Mapped[int] = mapped_column(Integer)
    available: Mapped[int] = mapped_column(Integer)
    is_admission: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
class Booking(Base):
    __tablename__ = 'bookings'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    showing_id: Mapped[int] = mapped_column(ForeignKey('showings.id'))
    ticket_category_id: Mapped[Optional[int]] = mapped_column(ForeignKey('ticket_categories.id'), nullable=True)
    seats: Mapped[int] = mapped_column(Integer)
    cancelled: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
class TicketCategory(Base):
    __tablename__ = 'ticket_categories'
    id: Mapped[int] = mapped_column(primary_key=True)
    showing_id: Mapped[int] = mapped_column(ForeignKey('showings.id'), index=True)
    name: Mapped[str] = mapped_column(String(100))
    capacity: Mapped[int] = mapped_column(Integer)
    available: Mapped[int] = mapped_column(Integer)
    price_kopecks: Mapped[int] = mapped_column(Integer)
class Ticket(Base):
    __tablename__ = 'tickets'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    subject: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default='open')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
class Message(Base):
    __tablename__ = 'messages'
    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey('tickets.id'))
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
class Notification(Base):
    __tablename__ = 'notifications'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(500), default='')
    ticket_id: Mapped[Optional[int]] = mapped_column(ForeignKey('tickets.id'), nullable=True)
    event_id: Mapped[Optional[int]] = mapped_column(ForeignKey('events.id'), nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
