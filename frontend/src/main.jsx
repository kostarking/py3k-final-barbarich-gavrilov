import React, {useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, Link, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Routes, Route} from 'react-router-dom';
import {Search, MapPin, UserRound, Bell, Heart, ArrowRight, Ticket, CalendarDays, MessageCircle, Plus, Minus, X, ChevronLeft, ChevronRight, Menu, LogOut, ImagePlus} from 'lucide-react';
import {createClient} from 'graphql-ws';
import {CalendarPicker, SchedulePicker} from './CalendarPicker.jsx';
import {CustomSelect} from './CustomSelect.jsx';
import {ProfileFields, formatBirthDate, profileForm, profileVariables} from './ProfileFields.jsx';
import './style.css';
import './notifications.css';

const EVENT_CATEGORIES = [
  'Концерты', 'Театр', 'Детям', 'Спорт', 'Стендап', 'Кино', 'Выставки', 'Экскурсии', 'Шоу',
];
const CITIES = ['Москва', 'Санкт-Петербург'];
const AGE_RATINGS = [0, 6, 10, 12, 14, 16, 18];
const cityOption = value => CITIES.find(city => city.toLowerCase() === value?.trim().toLowerCase()) || '';

const SESSION_CATEGORIES = new Set(['театр', 'кино', 'детям']);
const usesSessions = category => SESSION_CATEGORIES.has(category.trim().toLowerCase());

const token = () => sessionStorage.getItem('token') || '';
async function api(query, variables = {}, {signal} = {}) {
  const authorization = token();
  const response = await fetch('/graphql', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(authorization && {Authorization: `Bearer ${authorization}`})},
    body: JSON.stringify({query, variables}),
    signal,
  });
  const result = await response.json();
  if (!response.ok || result.errors) throw new Error(result.errors?.[0]?.message || 'Ошибка соединения');
  return result.data;
}
const F=`id name category ageRating cancelled topRank description photo ownerId venueId venue { id name city address description photo } showings { id eventId startsAt capacity available categories { id name capacity available priceKopecks } } admission { id startsAt capacity available categories { id name capacity available priceKopecks } }`;
const V=`id name city address capacity description photo ownerId`;
const TICKET_FIELDS = 'id subject status';
const FavoritesContext = React.createContext(null);
const USER_FIELDS = 'id name lastName birthDate role avatar';
const dateFormat=(d)=>new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
const priceFormat = kopecks => `${Math.round(Number(kopecks || 0) / 100).toLocaleString('ru-RU')} ₽`;
const eventDateFormat = date => new Date(date).toLocaleString('ru-RU', {
  timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});
const moscowInput = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const toDateInput = value => moscowInput.format(new Date(value)).replace(' ', 'T');

function tomorrowInMoscow() {
  const today = toDateInput(new Date()).slice(0, 10);
  const nextDay = new Date(`${today}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  return nextDay.toISOString().slice(0, 16);
}

function scheduleStart(value, original, minimum) {
  if (original && toDateInput(original) === value) return original;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || value < minimum) return null;
  return `${value}:00+03:00`;
}

function useLoad(query,variables={},deps=[]){const [data,setData]=useState(null),[error,setError]=useState(''); const reload=()=>{setError('');return api(query,variables).then(setData).catch(e=>setError(e.message))}; useEffect(()=>{reload()},deps); return {data,error,reload,setData}}
function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [favorites, setFavorites] = useState([]);
  useEffect(() => {
    let active = true;
    setFavorites([]);
    if (user) api(`query { favoriteEvents { ${F} } }`).then(data => {if (active) setFavorites(data.favoriteEvents);}).catch(() => {});
    return () => {active = false;};
  }, [user?.id]);
  async function toggleFavorite(event) {
    const add = !favorites.some(item => item.id === event.id);
    await api('mutation($id:Int!,$favorite:Boolean!){setFavorite(eventId:$id,favorite:$favorite)}', {id:event.id, favorite:add});
    setFavorites(items => add ? [event, ...items.filter(item => item.id !== event.id)] : items.filter(item => item.id !== event.id));
  }

  useEffect(() => {
    // Remove the token from the previous shared-session implementation.
    localStorage.removeItem('token');
    if (!token()) {
      setReady(true);
      return;
    }
    api(`query { me { ${USER_FIELDS} } }`)
      .then(({me}) => {
        if (!me) sessionStorage.removeItem('token');
        setUser(me);
      })
      .catch(() => sessionStorage.removeItem('token'))
      .finally(() => setReady(true));
  }, []);

  function logout() {
    sessionStorage.removeItem('token');
    setUser(null);
  }

  return <FavoritesContext.Provider value={{user, favorites, toggleFavorite}}><BrowserRouter>
    <Header user={user} ready={ready}/>
    <Routes>
      <Route path="/" element={<Home/>}/>
      <Route path="/venues" element={<Venues/>}/>
      <Route path="/venues/:id" element={<VenuePage/>}/>
      <Route path="/events/:id" element={<EventPage user={user}/>}/>
      <Route path="/login" element={<Login onAuth={setUser}/>}/>
      <Route path="/account" element={<Account user={user} logout={logout} ready={ready}
        onProfileChange={updated => setUser(current => current?.id === updated.id ? updated : current)}/>}/>
      <Route path="/organizer" element={<Organizer user={user}/>}/>
      <Route path="/support" element={<Support user={user} ready={ready}/>}/>
    </Routes>
    <footer><div className="footer-inner">
      <div><div className="footer-brand">Афиша</div><p>Впечатления начинаются здесь</p></div>
      <div><b>Афиша</b><Link to="/venues">Площадки</Link><Link to="/support">Поддержка</Link></div>
    </div></footer>
  </BrowserRouter></FavoritesContext.Provider>;
}

function CitySelect({value, onChange, label = 'Город', allowAll = false}) {
  return <CustomSelect value={value} onChange={onChange} label={label} required={!allowAll} placeholder={allowAll ? 'Все города' : 'Выберите город'}
    options={[{value:'', label:allowAll ? 'Все города' : 'Выберите город', disabled:!allowAll}, ...CITIES.map(city => ({value:city, label:city}))]}/>;
}

function Header({user, ready}) {
  const navigate = useNavigate();
  const {pathname, search} = useLocation();
  const onCatalog = pathname === '/';
  const catalogParams = new URLSearchParams(onCatalog ? search : '');
  const currentQuery = catalogParams.get('q') || '';
  const city = cityOption(catalogParams.get('city'));
  const [query, setQuery] = useState(currentQuery);
  const [notifications, setNotifications] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const unread = notifications.filter(item => !item.read).length;

  async function openNotification(item) {
    setNotificationsOpen(false);
    if (item.read) return;
    setNotifications(items => items.map(existing => existing.id === item.id ? {...existing, read: true} : existing));
    try {
      await api('mutation($id:Int!){markNotificationRead(id:$id)}', {id:item.id});
    } catch (_) {
      loadNotifications();
    }
  }

  async function markAllNotificationsRead() {
    if (!unread) return;
    setNotifications(items => items.map(item => ({...item, read: true})));
    try { await api('mutation { markNotificationsRead }'); } catch (_) { loadNotifications(); }
  }

  const loadNotifications = useCallback(() => {
    if (!user) { setNotifications([]); return; }
    api(`query { notifications { id kind title body ticketId eventId read createdAt } }`)
      .then(data => setNotifications(data.notifications || []))
      .catch(() => {});
  }, [user?.id]);
  useEffect(() => {
    loadNotifications();
    if (!user) return undefined;
    const timer = window.setInterval(loadNotifications, 30000);
    let active = true;
    let socket;
    let reconnect;
    const connect = () => {
      if (!active) return;
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${protocol}://${location.host}/ws/notifications?token=${encodeURIComponent(token())}`);
      socket.onmessage = event => {
        try {
          const item = JSON.parse(event.data);
          if (!item.id) return;
          setNotifications(items => [item, ...items.filter(existing => existing.id !== item.id)].slice(0, 40));
        } catch (_) {}
      };
      socket.onclose = () => { if (active) reconnect = window.setTimeout(connect, 2000); };
    };
    connect();
    return () => { active = false; window.clearInterval(timer); window.clearTimeout(reconnect); socket?.close(); };
  }, [loadNotifications, user]);

  useEffect(() => setQuery(currentQuery), [currentQuery, pathname]);

  function submitSearch(event) {
    event.preventDefault();
    const term = query.trim();
    if (term) catalogParams.set('q', term);
    else catalogParams.delete('q');
    navigate({pathname: '/', search: catalogParams.toString(), hash: '#search-results'});
  }

  function chooseCity(value) {
    if (value) catalogParams.set('city', value);
    else catalogParams.delete('city');
    navigate({pathname: '/', search: catalogParams.toString()});
  }

  function categoryLink(category) {
    const params = new URLSearchParams(onCatalog ? search : '');
    params.set('category', category);
    return {pathname: '/', search: params.toString()};
  }

  return <header className="header">
    <div className="top">
      <Link to="/" className="brand"><span className="brand-mark">Я</span><span>Афиша</span></Link>
      <label className="location"><MapPin size={17}/>
        <CitySelect label="Город в шапке" allowAll value={city} onChange={chooseCity}/>
      </label>
      <form className={`header-search${onCatalog ? ' header-search-home' : ''}`} role="search" aria-label="Поиск в шапке" onSubmit={submitSearch}>
        <button type="submit" aria-label="Найти на сайте"><Search size={19}/></button>
        <input type="search" aria-label="Поиск по сайту" placeholder="События и площадки" value={query} onChange={event => setQuery(event.target.value)}/>
      </form>
      <Link className="header-shortcut" to={user ? '/account?tab=favorites' : '/login'} state={user ? undefined : {returnTo:'/account?tab=favorites'}} aria-label="Избранные мероприятия"><Heart size={22}/></Link>
      <Link className="header-shortcut" to={user ? '/account?tab=bookings' : '/login'} state={user ? undefined : {returnTo:'/account?tab=bookings'}} aria-label="Мои бронирования"><Ticket size={22}/></Link>
      {user && <div className="notification-wrap">
        <button className="notification-button" aria-label="Уведомления" aria-expanded={notificationsOpen}
          onClick={() => setNotificationsOpen(opening => !opening)}>
          <Bell size={19}/>{unread > 0 && <span className="notification-count">{unread > 9 ? '9+' : unread}</span>}
        </button>
        {notificationsOpen && <div className="notification-menu">
          <div className="notification-menu-head"><b>Уведомления</b>
            <button className="notification-read-all" disabled={!unread} onClick={markAllNotificationsRead}>Прочитать все</button>
          </div>
          {notifications.length === 0 ? <p className="muted">Новых уведомлений нет</p> : notifications.slice(0, 8).map(item =>
            <Link key={item.id} to={item.ticketId ? `/support?ticket=${item.ticketId}` : item.eventId ? `/events/${item.eventId}` : '/account'} onClick={() => openNotification(item)} className={`notification-item${item.read ? '' : ' unread'}`}>
              <strong>{item.title}</strong><span>{item.body}</span>
              <small>{new Date(item.createdAt).toLocaleString('ru-RU', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}</small>
            </Link>)}
        </div>}
      </div>}
      <Link to={user ? '/account' : '/login'} className="profile">
        <span className="header-avatar">{user?.avatar ? <img src={user.avatar} alt=""/> : <UserRound size={19}/>}</span>
        <span>{ready ? user?.name || 'Войти' : ''}</span>
      </Link>
    </div>
    <nav className="nav">
      <Link to="/">Все события</Link>
      {EVENT_CATEGORIES.map(category => <Link key={category} to={categoryLink(category)}>{category}</Link>)}
      <Link to="/venues">Площадки</Link>
    </nav>
  </header>;
}

const catalogQuery = `query($search: String!, $category: String!, $city: String!, $onDate: Date, $includeVenues: Boolean!) {
  events(search: $search, category: $category, city: $city, onDate: $onDate) { ${F} }
  venues(search: $search, city: $city) @include(if: $includeVenues) { ${V} }
}`;

function Home() {
  const navigate = useNavigate();
  const [choosingRandom, setChoosingRandom] = useState(false);
  const [randomMessage, setRandomMessage] = useState('');
  const [params, setParams] = useSearchParams();
  const {hash, key} = useLocation();
  const results = useRef(null);
  const query = params.get('q') || '';
  const category = params.get('category') || '';
  const city = cityOption(params.get('city'));
  const {data: topData} = useLoad(`query($city:String!){topEvents(city:$city){${F}}}`, {city}, [city]);
  const topRef = useRef(null);
  const date = params.get('date') || '';
  const search = query.trim();
  const filters = useMemo(() => ({
    search, category, city, onDate: date || null,
    includeVenues: Boolean(search && !category && !date),
  }), [search, category, city, date]);
  const [response, setResponse] = useState(null);
  const {data, error} = response?.filters === filters ? response : {};
  const hasFilters = Boolean(search || category || city || date);

  useEffect(() => {
    const controller = new AbortController();
    api(catalogQuery, filters, {signal: controller.signal})
      .then(data => {
        if (!controller.signal.aborted) setResponse({filters, data});
      })
      .catch(error => {
        if (!controller.signal.aborted) setResponse({filters, error: error.message});
      });
    return () => controller.abort();
  }, [filters]);

  useEffect(() => {
    if (hash === '#search-results') results.current?.scrollIntoView();
  }, [hash, key]);

  function setFilter(name, value, replace = false) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, {replace});
  }

  async function openRandomEvent() {
    if (choosingRandom) return;
    setChoosingRandom(true);
    setRandomMessage('');
    try {
      const {events} = await api('query { events { id cancelled admission { startsAt available categories { available } } showings { startsAt available categories { available } } } }');
      const now = Date.now();
      const hasTickets = inventory => inventory && new Date(inventory.startsAt).getTime() > now && inventory.available > 0 &&
        (!inventory.categories.length || inventory.categories.some(category => category.available > 0));
      const availableEvents = events.filter(event => !event.cancelled && (hasTickets(event.admission) || event.showings.some(hasTickets)));
      if (!availableEvents.length) {
        setRandomMessage('Сейчас нет мероприятий со свободными билетами. Загляните немного позже.');
        return;
      }
      const event = availableEvents[Math.floor(Math.random() * availableEvents.length)];
      navigate(`/events/${event.id}`);
    } catch (error) {
      setRandomMessage(error.message);
    } finally {
      setChoosingRandom(false);
    }
  }

  const days = Array.from({length: 14}, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() + index);
    return day;
  });
  const localDate = day => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const events = data?.events || [];
  const venues = data?.venues || [];

  return <main className="page">
    <div className="breadcrumbs">Афиша <span> / </span> События</div>
    <div className="hero-line">
      <div><h1>Афиша событий</h1><p className="intro">Находите впечатления в своём городе</p></div>
    </div>
    <form className="searchbox" role="search" aria-label="Поиск в каталоге" onSubmit={event => {
      event.preventDefault();
      results.current?.scrollIntoView();
    }}>
      <button type="submit" aria-label="Найти в каталоге"><Search size={22}/></button>
      <input type="search" aria-label="Поиск мероприятий и площадок" placeholder="События и площадки" value={query}
        onChange={event => setFilter('q', event.target.value, true)}/>
      {query && <button type="button" aria-label="Очистить поиск" onClick={() => setFilter('q', '', true)}><X size={18}/></button>}
    </form>
    <div className="category-row">
      <button className={`chip${!category ? ' active' : ''}`} aria-pressed={!category} onClick={() => setFilter('category', '')}>Все события</button>
      {EVENT_CATEGORIES.map(item => <button key={item} className={`chip${category === item ? ' active' : ''}`}
        aria-pressed={category === item} onClick={() => setFilter('category', item)}>{item}</button>)}
    </div>
    <div className="calendar-head">
      <h2>Выберите дату</h2>
    </div>
    <div className="days-row">
    <div className="days">
      <button className={`day all${!date ? ' selected' : ''}`} aria-pressed={!date} onClick={() => setFilter('date', '')}>Все<br/><span>даты</span></button>
      {days.map(day => <button key={localDate(day)} className={`day${date === localDate(day) ? ' selected' : ''}`}
        aria-pressed={date === localDate(day)} onClick={() => setFilter('date', localDate(day))}>
        {day.getDate()}<span>{day.toLocaleDateString('ru-RU', {weekday: 'short'})}</span>
      </button>)}
    </div>
    <CalendarPicker value={date} placeholder="Другие даты" compact alignEnd onChange={value => setFilter('date', value)}/>
    </div>
    {topData?.topEvents.length > 0 && <section className="top-events" aria-label={`Топ-10 мероприятий${city ? ` в городе ${city}` : ' по всем городам'}`}>
      <div className="top-events-header"><h2>Топ-<span className="top-title-ten">10</span>{city ? ` · ${city}` : ' · все города'}</h2></div>
      <div className="top-events-carousel">
        <button type="button" className="top-events-arrow top-events-arrow-prev" aria-label="Предыдущие мероприятия" onClick={() => topRef.current?.scrollBy({left:-300,behavior:'smooth'})}><ChevronLeft size={22}/></button>
        <div className="top-events-track" ref={topRef}>{topData.topEvents.map(item => <div className="top-event" key={item.id}><span className={`top-event-rank${item.topRank === 10 ? ' top-event-rank-ten' : ''}`}>{item.topRank}</span><EventCard event={item}/></div>)}</div>
        <button type="button" className="top-events-arrow top-events-arrow-next" aria-label="Следующие мероприятия" onClick={() => topRef.current?.scrollBy({left:300,behavior:'smooth'})}><ChevronRight size={22}/></button>
      </div>
    </section>}
    <section ref={results} id="search-results" className="scroll-mt-6" aria-labelledby="catalog-results-heading">
      <div className="section-head">
        <div>
          <h2 id="catalog-results-heading">{search ? 'Результаты поиска' : 'Все события'}</h2>
          <p role="status">{data ? `Событий: ${events.length}${search && venues.length ? ` · Площадок: ${venues.length}` : ''}` : error ? '' : 'Загружаем результаты…'}</p>
        </div>
      </div>
      {error && <Notice>{error}</Notice>}
      {events.length > 0 && <div className="event-grid">{events.map(event => <EventCard key={event.id} event={event}/>)}</div>}
      {venues.length > 0 && <div className="mt-8">
        <h2>Площадки</h2>
        <div className="event-grid">{venues.map(venue => <VenueCard key={venue.id} venue={venue}/>)}</div>
      </div>}
      {data && !events.length && !venues.length && <div className="empty">
        <div className="empty-icon"><Ticket size={34} strokeWidth={1.5}/></div>
        <h3>{hasFilters ? 'Ничего не нашлось' : 'Здесь пока тихо'}</h3>
        <p>{hasFilters ? 'Попробуйте изменить запрос или сбросить фильтры.' : 'События скоро появятся. Загляните сюда немного позже.'}</p>
        {hasFilters && <button type="button" className="button secondary" onClick={() => setParams({})}>Сбросить фильтры</button>}
      </div>}
    </section>
    <button type="button" className="bottom-note w-full border-0 text-left hover:bg-[#efeee8]" onClick={openRandomEvent}
      disabled={choosingRandom} aria-busy={choosingRandom} aria-label="Открыть случайное мероприятие">
      <div><span>Планы на вечер?</span><strong>{choosingRandom ? 'Выбираем мероприятие…' : 'Всё интересное — впереди'}</strong></div><ArrowRight size={27}/>
    </button>
    {randomMessage && <Notice>{randomMessage}</Notice>}
  </main>;
}
function FavoriteButton({event}) {
  const {user, favorites, toggleFavorite} = useContext(FavoritesContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const favorite = favorites.some(item => item.id === event.id);
  if (!user) return <Link className="favorite-button" to="/login" state={{returnTo:`/events/${event.id}`}} aria-label="Войти, чтобы добавить в избранное"><Heart size={20}/></Link>;
  return <span className="favorite-wrap"><button type="button" className="favorite-button" disabled={pending} aria-pressed={favorite} aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'} onClick={async () => {
    setPending(true); setError(''); try {await toggleFavorite(event);} catch (e) {setError(e.message);} finally {setPending(false);}
  }}><Heart size={20} fill={favorite ? 'currentColor' : 'none'}/></button>{error && <span role="alert" className="favorite-error">{error}</span>}</span>;
}
function EventCard({event}) {
  const startsAt = (event.admission || event.showings[0])?.startsAt;
  return <div className="event-card-wrap"><Link className="event-card" to={`/events/${event.id}`}>
    <div className="event-image"><img src={event.photo || '/event-default.png'} alt=""/></div>
    <div className="event-meta">{event.category} · {event.venue.city} · {event.ageRating}+</div>
    <h3>{event.name}</h3>
    <p>{event.venue.name}{startsAt && ` · ${eventDateFormat(startsAt)}`}</p>
  </Link><FavoriteButton event={event}/></div>;
}
function Notice({children}){return <div className="notice" role="alert">{children}</div>}
function ConfirmDialog({message, onYes, onNo}) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onCancel={event => {event.preventDefault(); onNo();}}
    className="rounded-xl border-0 p-6 shadow-xl w-[min(90vw,400px)] backdrop:bg-black/40" aria-label="Подтверждение">
    <p className="mb-6 whitespace-pre-line leading-relaxed">{message}</p>
    <div className="flex justify-end gap-3">
      <button type="button" className="button secondary" onClick={onNo} autoFocus>Нет</button>
      <button type="button" className="button" onClick={onYes}>Да</button>
    </div>
  </dialog>;
}
function BookingAlert({message, onClose}) {
  const ref = useRef(null);
  useEffect(() => {ref.current?.showModal();}, []);
  return <dialog ref={ref} aria-label="Не удалось забронировать" onCancel={event => {event.preventDefault(); onClose();}}
    className="rounded-xl border-0 p-6 shadow-xl w-[min(90vw,400px)] backdrop:bg-black/40">
    <h2 className="text-xl font-bold">Не удалось забронировать</h2><p className="my-5 leading-relaxed" role="alert">{message}</p>
    <div className="flex justify-end"><button type="button" className="button" onClick={onClose} autoFocus>Понятно</button></div>
  </dialog>;
}
function CancelBookingDialog({booking, onClose, onConfirm}) {
  const ref = useRef(null);
  const [count, setCount] = useState(booking.seats);
  useEffect(() => {ref.current?.showModal();}, []);
  return <dialog ref={ref} aria-label="Отмена бронирования" onCancel={e => {e.preventDefault(); onClose();}}
    className="rounded-xl border-0 p-6 shadow-xl w-[min(90vw,400px)] backdrop:bg-black/40">
    <h2>Отменить билеты?</h2><p className="mt-3">{booking.event.name}</p>
    <label className="block mt-4">Сколько билетов отменить <input className="border rounded p-2 w-24 ml-2" type="number" min="1" max={booking.seats} value={count} onChange={e => setCount(e.target.value)}/></label>
    <p className="muted mt-2">Всего в бронировании: {booking.seats}</p>
    <div className="flex justify-end gap-3 mt-6"><button type="button" className="button secondary" onClick={onClose}>Назад</button>
      <button type="button" className="button" disabled={!Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > booking.seats} onClick={() => onConfirm(Number(count))}>Подтвердить отмену</button></div>
  </dialog>;
}
function BookingDetails({booking, onClose}) {
  const ref = useRef(null);
  useEffect(() => {ref.current?.showModal();}, []);
  const status = booking.cancelled ? 'Отменено' : new Date(booking.startsAt) <= new Date() ? 'Мероприятие прошло' : 'Забронировано';
  return <dialog ref={ref} aria-label="Информация о бронировании" onCancel={event => {event.preventDefault(); onClose();}}
    className="rounded-xl border-0 p-6 shadow-xl w-[min(90vw,440px)] backdrop:bg-black/40">
    <div className="flex justify-between items-center gap-4"><h2>Бронирование</h2><button type="button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></div>
    <dl className="grid gap-3 mt-5 mb-6 text-sm">
      <div><dt className="font-bold">Мероприятие</dt><dd>{booking.event.name}</dd></div>
      <div><dt className="font-bold">Дата и время</dt><dd>{eventDateFormat(booking.startsAt)} мск</dd></div>
      <div><dt className="font-bold">Количество {booking.showing ? 'мест' : 'билетов'}</dt><dd>{booking.seats}</dd></div>
      <div><dt className="font-bold">Категория билета</dt><dd>{booking.categoryName || 'Общая'}</dd></div>
      <div><dt className="font-bold">Статус</dt><dd>{status}</dd></div>
    </dl>
    <a className="button" href={`/events/${booking.event.id}`} target="_blank" rel="noopener noreferrer">Перейти к мероприятию <ArrowRight size={16}/></a>
  </dialog>;
}
function VenueCard({venue}) {
  return <Link className="event-card" to={`/venues/${venue.id}`}>
    <div className="event-image"><img src={venue.photo || '/venue-default.png'} alt=""/></div>
    <h3>{venue.name}</h3><p>{venue.city}, {venue.address}</p>
  </Link>;
}
function Venues(){const {data,error}=useLoad(`query{venues{${V}}}`);return <main className="page narrow"><Link className="back" to="/">← На главную</Link><h1>Площадки</h1><p className="intro">Места, в которых происходят события</p>{error&&<Notice>{error}</Notice>}{data?.venues.length?<div className="event-grid">{data.venues.map(venue=><VenueCard key={venue.id} venue={venue}/>)}</div>:data&&<div className="empty"><MapPin size={32}/><h3>Площадок пока нет</h3><p>Скоро здесь появятся новые места.</p></div>}</main>}
function VenuePage(){const {id}=useParams();const {state}=useLocation();const {data}=useLoad(`query{venues{${V}} events{${F}}}`);const v=data?.venues.find(x=>x.id===Number(id));const fromEvent=Number.isInteger(state?.fromEventId) && state.fromEventId > 0;return <main className="page narrow"><Link className="back" to={fromEvent ? `/events/${state.fromEventId}` : '/venues'}>{fromEvent ? '← К мероприятию' : '← Все площадки'}</Link>{v?<><h1>{v.name}</h1><p className="intro">{v.city}, {v.address}</p><img className="detail-image" src={v.photo || '/venue-default.png'} alt=""/><p className="description">{v.description}</p><h2>События на площадке</h2><div className="event-grid">{data.events.filter(e=>e.venueId===v.id).map(e=><EventCard key={e.id} event={e}/>)}</div>{!data.events.some(e=>e.venueId===v.id)&&<p className="muted">Событий пока нет.</p>}</>:<p>Загружаем площадку…</p>}</main>}
function EventPage({user}) {
  const {id} = useParams();
  const {data, error, setData, reload} = useLoad(`query { events(includePast: true) { ${F} } }`);
  const refreshEvent = useCallback(() => api(`query { events(includePast: true) { ${F} } }`).then(setData).catch(() => {}), [setData]);
  useEffect(() => {
    const timer = window.setInterval(() => api(`query { events(includePast: true) { ${F} } }`).then(setData).catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [id, setData]);
  const event = data?.events.find(item => item.id === Number(id));
  if (error) return <main className="page narrow"><Notice>{error}</Notice></main>;

  return <main className="page">
    <Link className="back" to="/">← Все события</Link>
    {event
      ? <EventDetails key={event.id} event={event} user={user} refresh={refreshEvent}/>
      : <p>{data ? 'Событие не найдено.' : 'Загружаем событие…'}</p>}
  </main>;
}

function EventDetails({event, user, refresh}) {
  const ticketsRef = useRef(null);
  const {state} = useLocation();
  const [availability, setAvailability] = useState({});
  const [message, setMessage] = useState('');
  const [count, setCount] = useState(() => Number.isInteger(state?.ticketCount) && state.ticketCount > 0 ? state.ticketCount : 1);
  const [pending, setPending] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState({});
  const [categoryCounts, setCategoryCounts] = useState({});
  const [confirmation, setConfirmation] = useState(null);
  const [bookingAlert, setBookingAlert] = useState('');
  const {admission, showings} = event;
  const scheduled = usesSessions(event.category) || showings.length > 0;
  const inventoryKey = admission ? `event:${event.id}` : showings.map(showing => showing.id).join(',');

  useEffect(() => {
    if (!admission && !showings.length) return;
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const client = createClient({
      url: `${protocol}://${location.host}/graphql`,
      connectionParams: () => token() ? {Authorization: `Bearer ${token()}`} : {},
    });
    const subscribe = (key, query, id) => {
      let initial = true;
      return client.subscribe({query, variables: {id}}, {
      next({data}) {
        const update = data?.eventSeats || data?.seats;
        if (update) {
          setAvailability(previous => ({...previous, [key]: update.available}));
          if (!initial) refresh();
          initial = false;
        }
      },
      error() {},
      complete() {},
      });
    };
    const disposers = admission
      ? [subscribe('event', 'subscription($id: Int!) { eventSeats(eventId: $id) { available } }', event.id)]
      : showings.map(showing => subscribe(showing.id,
        'subscription($id: Int!) { seats(showingId: $id) { available } }', showing.id));
    return () => {
      disposers.forEach(dispose => dispose());
      client.dispose();
    };
  }, [event.id, inventoryKey, refresh]);

  async function book(showingId, confirmedSeats = null, chosenCategoryId = null, chosenSeats = null) {
    const inventory = showingId == null ? admission : showings.find(showing => showing.id === showingId);
    const categoryId = chosenCategoryId ?? (Number(selectedCategories[inventory?.id] || inventory?.categories[0]?.id) || null);
    const category = inventory?.categories.find(item => item.id === categoryId);
    const seats = confirmedSeats ?? chosenSeats ?? (showingId == null ? selectedTickets : Number(count));
    const available = category ? category.available : showingId == null ? availableTickets : (availability[showingId] ?? inventory?.available);
    if (!Number.isInteger(seats) || seats < 1) {
      setMessage('Выберите количество билетов от 1 до числа свободных мест.');
      return;
    }
    if (seats > available) {
      setBookingAlert('Билеты уже забронировали. Доступных мест недостаточно — проверьте актуальное количество.');
      refresh();
      return;
    }
    if (confirmedSeats === null) { setConfirmation({showingId, seats, categoryId}); return; }
    setPending(true);
    setMessage('');
    try {
      if (showingId == null) {
        await api('mutation($id: Int!, $count: Int!, $category: Int) { bookEvent(eventId: $id, seats: $count, categoryId: $category) { id } }', {id: event.id, count: seats, category: categoryId});
        setMessage(seats === 1 ? 'Билет забронирован. Он появится в личном кабинете.' : `Забронировано билетов: ${seats}. Они появятся в личном кабинете.`);
      } else {
        await api('mutation($id: Int!, $count: Int!, $category: Int) { book(showingId: $id, seats: $count, categoryId: $category) { id } }',
          {id: showingId, count: seats, category: categoryId});
        setMessage('Места забронированы. Найти бронь можно в личном кабинете.');
      }
      await refresh();
    } catch (error) {
      setBookingAlert(error.message);
      refresh();
    } finally {
      setPending(false);
    }
  }

  const availableTickets = availability.event ?? admission?.available;
  const selectedTickets = Math.min(Math.max(1, Number(count) || 1), Math.max(1, availableTickets || 1));
  const loginState = {returnTo: `/events/${event.id}`, returnState: {ticketCount: selectedTickets}};
  const started = admission && new Date(admission.startsAt) <= new Date();
  function categoryRows(inventory, showingId) {
    return <div className="ticket-category-list">{inventory.categories.map(category => {
      const quantity = Math.min(category.available || 1, categoryCounts[category.id] || 1);
      return <div className="ticket-category-row" key={category.id}>
        <div><strong>{priceFormat(category.priceKopecks)}</strong><div>{category.name}</div><small>Свободно: {category.available}</small></div>
        {category.available > 0 ? <div className="ticket-category-actions"><div className="ticket-quantity" role="group" aria-label={`Количество билетов: ${category.name}`}>
          <button type="button" aria-label={`Уменьшить количество: ${category.name}`} disabled={pending || quantity <= 1} onClick={() => setCategoryCounts(prev => ({...prev, [category.id]: quantity - 1}))}><Minus size={18}/></button>
          <span className="ticket-category-count">{quantity}</span>
          <button type="button" aria-label={`Увеличить количество: ${category.name}`} disabled={pending || quantity >= category.available} onClick={() => setCategoryCounts(prev => ({...prev, [category.id]: quantity + 1}))}><Plus size={18}/></button>
        </div>{user ? <button className="button" disabled={pending} onClick={() => book(showingId, null, category.id, quantity)}>Забронировать</button> : <Link className="button" to="/login" state={{returnTo:`/events/${event.id}`}}>Войти и забронировать</Link>}</div> : <span className="muted">Билеты закончились</span>}
      </div>;
    })}</div>;
  }
  return <>
    {bookingAlert && <BookingAlert message={bookingAlert} onClose={() => setBookingAlert('')}/>}
    {confirmation && <ConfirmDialog message={`Забронировать билеты на мероприятие «${event.name}»?\nКоличество билетов: ${confirmation.seats}`}
      onNo={() => setConfirmation(null)} onYes={() => {const {showingId, seats, categoryId} = confirmation; setConfirmation(null); book(showingId, seats, categoryId);}}/>}
    <div className="event-hero">
      <img className="event-hero-image" src={event.photo || '/event-default.png'} alt=""/>
      <div className="event-hero-content">
        <div className="event-hero-meta">{event.category} · {event.venue.city} · {event.ageRating}+</div>
        <h1>{event.name}</h1>
        <p className="event-hero-venue"><Link to={`/venues/${event.venue.id}`} state={{fromEventId: event.id}}>{event.venue.name}</Link> · {event.venue.address}</p>
        {!event.cancelled && <button className="button event-hero-button" type="button" onClick={() => ticketsRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'})}>Купить билеты</button>}
        <FavoriteButton event={event}/>
      </div>
    </div>
    {event.description && <section className="event-description-section"><h2>О мероприятии</h2><p className="description">{event.description}</p></section>}
    <section ref={ticketsRef} className="event-tickets-section" aria-label={scheduled ? 'Расписание' : 'Билеты'}>
    {event.cancelled ? <Notice>Мероприятие отменено. Бронирования отменены.</Notice> : <>
    <h2>{scheduled ? 'Расписание' : 'Билеты'}</h2>
    {message && <Notice>{message}</Notice>}
    {!scheduled && (admission ? <div className="showing">
      <div>
        <b>{eventDateFormat(admission.startsAt)} мск</b>
        <p>Свободно билетов: {availableTickets}</p>
      </div>
      {started ? <p>Мероприятие уже началось</p> : availableTickets === 0 ? <p>Билеты закончились</p> : !admission.categories.length && <div className="showing-actions">
        <div className="ticket-quantity" role="group" aria-label="Выбор количества билетов">
          <button type="button" aria-label="Уменьшить количество билетов" disabled={pending || selectedTickets <= 1}
            onClick={() => setCount(selectedTickets - 1)}><Minus size={18}/></button>
          <input type="number" aria-label="Количество билетов" min="1" max={availableTickets} step="1"
            value={selectedTickets} disabled={pending}
            onChange={event => {
              const value = Number(event.target.value);
              if (Number.isInteger(value)) setCount(Math.min(availableTickets, Math.max(1, value)));
            }}/>
          <button type="button" aria-label="Увеличить количество билетов" disabled={pending || selectedTickets >= availableTickets}
            onClick={() => setCount(selectedTickets + 1)}><Plus size={18}/></button>
        </div>
        {user ? <button className="button" disabled={pending} onClick={() => book()}>Купить билет</button>
          : <Link className="button" to="/login" state={loginState}>Купить билет</Link>}
      </div>}
    </div> : <p className="muted">Дата и билеты пока не объявлены.</p>)}
    {!scheduled && admission && !started && admission.categories.length > 0 && categoryRows(admission, null)}
    {scheduled && !showings.length && <p className="muted">Сеансов пока нет.</p>}
    {scheduled && showings.map(showing => {
      const available = availability[showing.id] ?? showing.available;
      const started = new Date(showing.startsAt) <= new Date();
      return <div className={`showing${showing.categories.length ? ' showing-with-categories' : ''}`} key={showing.id}>
        <div><b>{eventDateFormat(showing.startsAt)} мск</b><p>Свободно мест: {available}</p></div>
        {started ? <p>Сеанс уже начался</p> : available === 0 ? <p>Свободных мест нет</p> : showing.categories.length > 0 ? categoryRows(showing, showing.id) : user
          ? <div className="showing-actions">
              <label>Мест <input type="number" min="1" max={available} value={count} onChange={e => setCount(e.target.value)}/></label>
              <button className="button" disabled={pending} onClick={() => book(showing.id)}>Забронировать</button>
            </div>
          : <Link className="button" to="/login" state={loginState}>Войти и забронировать</Link>}
      </div>;
    })}
    </>}
    </section>
  </>;
}
function Login({onAuth}) {
  const [register, setRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [profile, setProfile] = useState(() => profileForm());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const {state} = useLocation();

  async function submit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const credentials = {username, password};
      const result = register ? await api(`mutation($username: String!, $password: String!, $firstName: String!, $lastName: String!, $birthDate: Date!) {
        register(username: $username, password: $password, firstName: $firstName, lastName: $lastName, birthDate: $birthDate) {
          token user { ${USER_FIELDS} }
        }
      }`, {...credentials, ...profileVariables(profile)}) : await api(`mutation($username: String!, $password: String!) {
        login(username: $username, password: $password) { token user { ${USER_FIELDS} } }
      }`, credentials);
      const auth = result.register || result.login;
      sessionStorage.setItem('token', auth.token);
      onAuth(auth.user);
      navigate(state?.returnTo || '/account', {replace: true, state: state?.returnState});
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return <main className="auth-wrap">
    <form className="auth-panel" onSubmit={submit}>
      <Link className="back" to="/">← На главную</Link>
      <h1>{register ? 'Создать аккаунт' : 'Войти в Афишу'}</h1>
      <p className="intro">{register ? 'Сохраняйте планы и бронируйте места' : 'Рады видеть вас снова'}</p>
      {error && <Notice>{error}</Notice>}
      {register && <ProfileFields value={profile} onChange={setProfile}/>}
      <label>
        Логин
        <input required autoComplete="username" autoCapitalize="none" spellCheck={false}
          value={username} onChange={event => setUsername(event.target.value)}/>
      </label>
      <label>
        Пароль
        <input required type="password" autoComplete={register ? 'new-password' : 'current-password'}
          value={password} onChange={event => setPassword(event.target.value)}/>
      </label>
      <button className="button full" disabled={saving}>{register ? 'Зарегистрироваться' : 'Войти'}</button>
      <button type="button" className="text-link" disabled={saving} onClick={() => {setRegister(!register); setError('')}}>
        {register ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'}
      </button>
    </form>
  </main>;
}
function ProfileEditor({user, onChange}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => profileForm(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  async function changeAvatar(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setSaving(true); setError('');
    try {
      const body = new FormData(); body.append('file', file);
      const response = await fetch('/avatar', {method:'POST', headers:{Authorization:`Bearer ${token()}`}, body});
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Не удалось загрузить фото');
      onChange({...user, avatar:result.url});
    } catch (error) { setError(error.message); } finally {setSaving(false); event.target.value = '';}
  }

  function edit() {
    setDraft(profileForm(user));
    setError('');
    setSaved(false);
    setEditing(true);
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const variables = profileVariables(draft);
      const {updateProfile} = await api(`mutation($firstName: String!, $lastName: String!, $birthDate: Date!) {
        updateProfile(firstName: $firstName, lastName: $lastName, birthDate: $birthDate) { ${USER_FIELDS} }
      }`, variables);
      onChange(updateProfile);
      setEditing(false);
      setSaved(true);
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  const fullName = [user.name, user.lastName].filter(Boolean).join(' ');
  return <section className="mb-10" aria-labelledby="profile-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="profile-heading">Личные данные</h2>
      {!editing && <button className="button secondary" onClick={edit}>Изменить данные</button>}
    </div>
    <div className="profile-avatar-row"><span className="profile-avatar">{user.avatar ? <img src={user.avatar} alt=""/> : <UserRound size={32}/>}</span>
      <label className="button secondary">{saving ? 'Загрузка…' : 'Изменить фото'}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={changeAvatar}/></label>
    </div>
    {!editing && error && <Notice>{error}</Notice>}
    {editing ? <form className="editor max-w-lg" onSubmit={submit}>
      {error && <Notice>{error}</Notice>}
      <ProfileFields value={draft} onChange={setDraft}/>
      <div className="flex flex-wrap items-center gap-4">
        <button className="button" disabled={saving}>Сохранить данные</button>
        <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(false)}>Отменить</button>
      </div>
    </form> : <dl className="mt-3 grid gap-2 text-sm">
      <div><dt className="inline font-bold">Имя и фамилия: </dt><dd className="inline">{fullName}</dd></div>
      <div><dt className="inline font-bold">Дата рождения: </dt><dd className="inline">
        {user.birthDate ? formatBirthDate(user.birthDate) : 'Не указана'}
      </dd></div>
    </dl>}
    {saved && <p className="mt-3 text-sm" role="status">Данные сохранены.</p>}
  </section>;
}

function Account({user, logout, ready, onProfileChange}) {
  const {favorites} = useContext(FavoritesContext);
  const [params] = useSearchParams();
  const bookingsTab = params.get('tab') === 'bookings';
  const favoritesTab = params.get('tab') === 'favorites';
  const [cancelling, setCancelling] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const {data, error, reload} = useLoad(`query { bookings { id seats cancelled startsAt categoryName showing { id } event { id name } } }`, {}, [user?.id]);
  if (!ready) return <main className="page">Загрузка…</main>;
  if (!user) return <Gate/>;

  async function cancel(booking, count) {
    try {
      await api('mutation($id: Int!, $seats: Int!) { cancelBooking(id: $id, seats: $seats) }', {id: booking.id, seats: count});
      reload();
    } catch (error) {
      alert(error.message);
    }
  }

  const activeBookings = data?.bookings.filter(booking => !booking.cancelled && new Date(booking.startsAt) > new Date()) || [];
  const pastBookings = data?.bookings.filter(booking => !booking.cancelled && new Date(booking.startsAt) <= new Date()) || [];
  const cancelledBookings = data?.bookings.filter(booking => booking.cancelled) || [];
  function bookingRow(booking) {
    const started = new Date(booking.startsAt) <= new Date();
    return <div className="showing" key={booking.id}>
      <div>
        <button type="button" className="strong text-left hover:underline" onClick={() => setSelectedBooking(booking)}>{booking.event.name}</button>
        <p>{eventDateFormat(booking.startsAt)} · {booking.showing ? 'Мест' : 'Билетов'}: {booking.seats} · {booking.cancelled ? 'Отменено' : started ? 'Уже началось' : 'Забронировано'}</p>
      </div>
      {!booking.cancelled && !started && <button className="button secondary" onClick={() => setCancelling(booking)}>Отменить</button>}
    </div>;
  }

  return <main className="page narrow">
    {selectedBooking && <BookingDetails booking={selectedBooking} onClose={() => setSelectedBooking(null)}/>}
    {cancelling && <CancelBookingDialog booking={cancelling} onClose={() => setCancelling(null)}
      onConfirm={count => {const booking = cancelling; setCancelling(null); cancel(booking, count);}}/>}
    <div className="account-heading">
      <div><p className="muted">Личный кабинет</p><h1>Привет, {user.name}</h1><p className="intro">Ваши планы и бронирования</p></div>
      <button className="icon-button" onClick={logout}><LogOut size={18}/> Выйти</button>
    </div>
    <div className="quick-links">
      <Link to="/support"><MessageCircle/> Поддержка <ArrowRight size={18}/></Link>
      {user.role === 'organizer' && <Link to="/organizer"><CalendarDays/> Кабинет организатора <ArrowRight size={18}/></Link>}
    </div>
    {!bookingsTab && !favoritesTab ? <ProfileEditor key={user.id} user={user} onChange={onProfileChange}/> : favoritesTab ?
    <section className="mb-12"><h2>Избранное</h2>{favorites.length ? <div className="event-grid">{favorites.map(event => <EventCard key={event.id} event={event}/>)}</div> : <p className="muted mt-4">Здесь появятся мероприятия, которые вам понравились.</p>}</section> : <section>
    <h2>Мои бронирования</h2>
    {error && <Notice>{error}</Notice>}
    {activeBookings.map(bookingRow)}
    {data && !activeBookings.length && <div className="empty compact">
      <Ticket size={30}/><h3>Бронирований пока нет</h3><p>Выбирайте события и планируйте впечатления.</p>
      <Link className="button secondary" to="/">Найти событие</Link>
    </div>}
    {pastBookings.length > 0 && <section className="mt-10" aria-label="Прошедшие мероприятия"><h2>Прошедшие мероприятия</h2>{pastBookings.map(bookingRow)}</section>}
    {cancelledBookings.length > 0 && <section className="mt-10" aria-label="Отменённые бронирования">
      <h2>Отменённые бронирования</h2>
      {cancelledBookings.map(bookingRow)}
    </section>}
    </section>}
  </main>;
}
function Gate(){return <main className="page narrow"><div className="empty"><UserRound size={32}/><h3>Сначала войдите</h3><p>Чтобы открыть эту страницу, нужен аккаунт.</p><Link className="button" to="/login">Войти</Link></div></main>}
const emptyVenue = {name: '', city: '', address: '', capacity: '', description: '', photo: ''};
const emptyEvent = {name: '', category: '', ageRating: 14, city: '', venueId: '', description: '', photo: '', startsAt: '', ticketCapacity: ''};
const emptyShowing = {eventId: '', startsAt: '', capacity: 20};
function TicketCategoryEditor({inventory, run, saving}) {
  const [draft, setDraft] = useState({name: '', capacity: '', price: ''});
  function submit(e) {
    e.preventDefault();
    const price = Number(draft.price);
    if (!Number.isInteger(price) || price < 0 || price * 100 > 2147483647) return;
    run(`mutation($id:Int,$showingId:Int!,$name:String!,$capacity:Int!,$price:Int!){saveTicketCategory(id:$id,showingId:$showingId,name:$name,capacity:$capacity,priceKopecks:$price){id}}`,
      {id: draft.id || null, showingId: inventory.id, name: draft.name, capacity: Number(draft.capacity), price: price * 100},
      () => setDraft({name:'', capacity:'', price:''}));
  }
  return <div className="mt-3">
    <b>Категории билетов</b>
    {inventory.categories.map(c => <p key={c.id}>{c.name} · {priceFormat(c.priceKopecks)} · {c.available}/{c.capacity} <button type="button" onClick={() => setDraft({id:c.id,name:c.name,capacity:c.capacity,price:String(Math.round(c.priceKopecks / 100))})}>Изменить</button>{' '}<button type="button" disabled={saving} onClick={() => run('mutation($id:Int!){deleteTicketCategory(id:$id)}',{id:c.id})}>Удалить</button></p>)}
    <form className="flex flex-wrap gap-2 mt-2" onSubmit={submit}>
      <input className="border rounded p-2" required maxLength={100} aria-label="Название категории" placeholder="Категория" value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})}/>
      <input className="border rounded p-2 w-24" required type="number" min="1" aria-label="Мест в категории" placeholder="Мест" value={draft.capacity} onChange={e => setDraft({...draft,capacity:e.target.value})}/>
      <input className="border rounded p-2 w-28" required type="number" min="0" step="1" aria-label="Цена билета" placeholder="Цена, ₽" value={draft.price} onChange={e => setDraft({...draft,price:e.target.value})}/>
      <button className="button secondary" disabled={saving}>{draft.id ? 'Сохранить' : 'Добавить'}</button>
    </form>
    <p className="muted">Цена справочная, онлайн-оплаты нет.</p>
  </div>;
}
function EventDialog({children, onClose, label = 'Настройка мероприятия'}) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onCancel={e => {e.preventDefault(); onClose();}} aria-label={label}
    className="w-[min(94vw,760px)] max-h-[90vh] overflow-y-auto rounded-xl border-0 p-6 shadow-xl backdrop:bg-black/40">
    <button type="button" className="float-right p-2" aria-label="Закрыть" onClick={onClose}><X size={20}/></button>
    {children}
  </dialog>;
}
function AutoResizeDescription({value, onChange}) {
  const ref = useRef(null);
  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    const resize = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(field.parentElement);
    return () => observer.disconnect();
  }, [value]);
  return <textarea ref={ref} className="event-description" aria-label="Описание мероприятия" placeholder="Описание" value={value} onChange={onChange}/>;
}
const organizerTabs = [
  {id: 'events', label: 'Мероприятия', path: '/organizer'},
  {id: 'venues', label: 'Площадки', path: '/organizer?tab=venues'},
  {id: 'showings', label: 'Сеансы', path: '/organizer?tab=showings'},
];

function Organizer({user}) {
  const {data, reload} = useLoad(`query { venues { ${V} } organizerEvents { ${F} } }`, {}, [user?.id]);
  const {search} = useLocation();
  const requestedTab = new URLSearchParams(search).get('tab');
  const activeTab = organizerTabs.find(tab => tab.id === requestedTab)?.id || 'events';
  const [venue, setVenue] = useState(emptyVenue);
  const [venueDialog, setVenueDialog] = useState(false);
  const [event, setEvent] = useState(emptyEvent);
  const [eventCategories, setEventCategories] = useState([]);
  const [categoryDraft, setCategoryDraft] = useState({name:'', capacity:'', price:''});
  const [showing, setShowing] = useState(emptyShowing);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [eventDialog, setEventDialog] = useState(false);
  const [confirmEventSave, setConfirmEventSave] = useState(false);
  const [confirmEventClose, setConfirmEventClose] = useState(false);
  const eventNameInput = useRef(null);

  if (!user) return <Gate/>;
  if (user.role !== 'organizer') return <main className="page"><Notice>Доступ только для организаторов.</Notice></main>;

  const venues = (data?.venues || []).filter(item => item.ownerId === user.id);
  const cityVenues = event.city ? venues.filter(item => cityOption(item.city) === event.city) : [];
  const events = data?.organizerEvents || [];
  const isPastEvent = item => {
    const dates = item.admission ? [item.admission.startsAt] : item.showings.map(session => session.startsAt);
    return dates.length > 0 && dates.every(date => new Date(date) <= new Date());
  };
  const upcomingEvents = events.filter(item => !isPastEvent(item));
  const pastEvents = events.filter(isPastEvent);
  const previousEvent = events.find(item => item.id === event.id);
  const legacySchedule = previousEvent?.showings.length > 0 && !usesSessions(previousEvent.category);
  const needsTickets = event.category && !usesSessions(event.category) && !legacySchedule;
  const sessionEvents = upcomingEvents.filter(item => usesSessions(item.category) || (showing.id && item.id === Number(showing.eventId)));
  const eventsWithSchedule = upcomingEvents.filter(item => item.showings.length > 0);
  const previousShowing = events.find(item => item.id === Number(showing.eventId))?.showings.find(item => item.id === showing.id);
  const duplicateShowing = Boolean(showing.eventId && showing.startsAt && events.find(item => item.id === Number(showing.eventId))?.showings.some(item => item.id !== showing.id && toDateInput(item.startsAt) === showing.startsAt));
  const tomorrow = tomorrowInMoscow();

  async function run(query, variables, reset) {
    setError('');
    setSaving(true);
    try {
      await api(query, variables);
      reset?.();
      await reload();
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage(event, setItem) {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch('/upload', {method: 'POST', headers: {Authorization: `Bearer ${token()}`}, body: form});
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail);
      setItem(item => ({...item, photo: result.url}));
    } catch (error) {
      setError(error.message);
    }
  }

  function submitVenue(formEvent) {
    formEvent.preventDefault();
    const {id, name, city, address, description, photo} = venue;
    const capacity = venue.capacity === '' || venue.capacity == null ? null : Number(venue.capacity);
    run(`mutation($id: Int, $name: String!, $city: String!, $address: String!, $description: String!, $photo: String!, $capacity: Int) {
      saveVenue(id: $id, name: $name, city: $city, address: $address, description: $description, photo: $photo, capacity: $capacity) { id }
    }`, {id, name, city, address, description, photo, capacity}, () => {setVenue(emptyVenue); setVenueDialog(false);});
  }

  async function submitEvent(formEvent, confirmed = false) {
    formEvent?.preventDefault();
    if (saving) return;
    const {id, name, category, ageRating, city, venueId, description, photo} = event;
    const startsAt = needsTickets ? scheduleStart(event.startsAt, previousEvent?.admission?.startsAt, tomorrowInMoscow()) : null;
    if (needsTickets && !startsAt) {
      setError('Выберите дату и время мероприятия, начиная с завтрашнего дня по Москве.');
      return;
    }
    let categories = eventCategories;
    if (needsTickets && (categoryDraft.name || categoryDraft.capacity || categoryDraft.price)) {
      if (!categoryDraft.name.trim() || !Number.isInteger(Number(categoryDraft.capacity)) || Number(categoryDraft.capacity) < 1 || categoryDraft.price === '' || !Number.isInteger(Number(categoryDraft.price)) || Number(categoryDraft.price) < 0) {
        setError('Заполните все поля категории билетов.'); return;
      }
      categories = [...eventCategories, categoryDraft];
    }
    setError('');
    if (!confirmed) { setConfirmEventSave(true); return; }
    setConfirmEventSave(false);
    setSaving(true);
    try {
    const result = await api(`mutation($id: Int, $name: String!, $category: String!, $city: String!, $venueId: Int!, $description: String!, $photo: String!,
                  $startsAt: DateTime, $ticketCapacity: Int, $ageRating: Int!, $ticketCategories: [TicketCategoryInput!]) {
      saveEvent(id: $id, name: $name, category: $category, venueId: $venueId, description: $description, photo: $photo,
                city: $city, startsAt: $startsAt, ticketCapacity: $ticketCapacity, ageRating: $ageRating, ticketCategories: $ticketCategories) { id admission { categories { id name capacity priceKopecks } } }
    }`, {id, name, category, ageRating, city, venueId: Number(venueId), description, photo,
      startsAt,
      ticketCapacity: needsTickets ? Number(event.ticketCapacity) : null,
      ticketCategories: needsTickets ? categories.map(c => ({id:c.id || null, name:c.name, capacity:Number(c.capacity), priceKopecks:Number(c.price) * 100})) : null});
    setEvent(current => ({...current, id: result.saveEvent.id}));
    setEventCategories((result.saveEvent.admission?.categories || []).map(c => ({id:c.id, name:c.name, capacity:c.capacity, price:String(Math.round(c.priceKopecks / 100))})));
    setCategoryDraft({name:'', capacity:'', price:''});
    setEventDialog(false);
    setEvent(emptyEvent);
    setEventCategories([]);
    await reload();
    } catch (error) { setError(error.message); } finally { setSaving(false); }
  }

  function submitShowing(formEvent) {
    formEvent.preventDefault();
    if (duplicateShowing) { setError('На это время уже добавлен сеанс этого мероприятия'); return; }
    const {id, eventId, capacity} = showing;
    const startsAt = scheduleStart(showing.startsAt, previousShowing?.startsAt, tomorrowInMoscow());
    if (!startsAt) {
      setError('Выберите дату и время сеанса, начиная с завтрашнего дня по Москве.');
      return;
    }
    run(`mutation($id: Int, $eventId: Int!, $startsAt: DateTime!, $capacity: Int!) {
      saveShowing(id: $id, eventId: $eventId, startsAt: $startsAt, capacity: $capacity) { id }
    }`, {id, eventId: Number(eventId), startsAt, capacity: Number(capacity)},
    () => setShowing(emptyShowing));
  }

  function editEvent(item) {
    const city = cityOption(item.venue.city);
    setEvent({...item, city, venueId: city ? String(item.venueId) : '',
      startsAt: item.admission ? toDateInput(item.admission.startsAt) : '',
      ticketCapacity: item.admission?.capacity ?? ''});
    setEventCategories((item.admission?.categories || []).map(c => ({id:c.id,name:c.name,capacity:c.capacity,price:String(Math.round(c.priceKopecks / 100))})));
    setCategoryDraft({name:'', capacity:'', price:''});
    setError(''); setEventDialog(true);
  }

  return <main className="page narrow">
    <Link className="back" to="/account">← Личный кабинет</Link>
    <h1>Кабинет организатора</h1>
    <p className="intro">Управляйте площадками, событиями и расписанием</p>
    <div className="quick-links">
      <Link to="/support"><MessageCircle/> Обращения пользователей <ArrowRight size={18}/></Link>
    </div>
    <nav className="category-row !pt-0" aria-label="Разделы кабинета">
      {organizerTabs.map(tab => <Link key={tab.id} to={tab.path}
        className={`chip ${activeTab === tab.id ? 'active' : ''}`}
        aria-current={activeTab === tab.id ? 'page' : undefined}>{tab.label}</Link>)}
    </nav>
    {error && <Notice>{error}</Notice>}
    <div className="mt-8 max-w-3xl">
      {activeTab === 'venues' && <section>
        <div className="flex items-center justify-between gap-4"><h2>Площадки</h2>
          <button type="button" className="button" onClick={() => {setVenue(emptyVenue); setError(''); setVenueDialog(true);}}><Plus size={17}/> Добавить площадку</button>
        </div>
        {data && venues.length === 0 && <p className="muted mt-4">Площадок пока нет.</p>}
        {venues.map(item => <div className="manage-row" key={item.id}>
          <div><b>{item.name}</b><p>{item.city}, {item.address}{item.capacity != null ? ` · Вместимость: ${item.capacity}` : ''}</p></div>
          <div>
            <button onClick={() => {setVenue({...item, city: cityOption(item.city)}); setError(''); setVenueDialog(true);}}>Изменить</button>
            <button disabled={saving} onClick={() => run('mutation($id: Int!) { deleteVenue(id: $id) }', {id: item.id})}>Удалить</button>
          </div>
        </div>)}
        {venueDialog && <EventDialog label="Настройка площадки" onClose={() => {setVenueDialog(false); setError('');}}>
        {error && <Notice>{error}</Notice>}
        <form className="editor !mt-0" onSubmit={submitVenue}>
          <h3>{venue.id ? 'Редактировать площадку' : 'Новая площадка'}</h3>
          <input required placeholder="Название" value={venue.name} onChange={e => setVenue({...venue, name: e.target.value})}/>
          <label>Город площадки
            <CitySelect label="Город площадки" value={venue.city} onChange={city => setVenue({...venue, city})}/>
          </label>
          <input required placeholder="Адрес" value={venue.address} onChange={e => setVenue({...venue, address: e.target.value})}/>
          <label>Вместимость площадки (мест)
            <input type="number" min="1" max="2147483647" step="1" placeholder="Без ограничения" value={venue.capacity ?? ''} onChange={e => setVenue({...venue, capacity: e.target.value})}/>
          </label>
          <textarea placeholder="Описание" value={venue.description} onChange={e => setVenue({...venue, description: e.target.value})}/>
          <label className="file"><ImagePlus size={18}/> {venue.photo ? 'Фото загружено' : 'Добавить фото'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e, setVenue)}/>
          </label>
          <button className="button" disabled={saving}>Сохранить площадку</button>
        </form>
        </EventDialog>}
      </section>}
      {activeTab === 'events' && <section>
        <div className="flex items-center justify-between gap-4"><h2>Мероприятия</h2>
          <button type="button" className="button" onClick={() => {setEvent(emptyEvent); setEventCategories([]); setCategoryDraft({name:'', capacity:'', price:''}); setError(''); setEventDialog(true);}}><Plus size={17}/> Добавить мероприятие</button>
        </div>
        {data && events.length === 0 && <p className="muted mt-4">Мероприятий пока нет.</p>}
        {upcomingEvents.map(item => <div className="manage-row" key={item.id}>
          <div>
            <b>{item.name}</b><p>{item.venue.city} · {item.venue.name} · {item.category} · {item.ageRating}+{item.cancelled ? ' · Отменено' : ''}</p>
            {item.admission && <p>{eventDateFormat(item.admission.startsAt)} мск · Свободно {item.admission.available} из {item.admission.capacity} билетов</p>}
            {!item.admission && !usesSessions(item.category) && !item.showings.length && <p>Билеты пока не настроены</p>}
          </div>
          <div>
            {!item.cancelled && <button disabled={saving} onClick={() => { if (window.confirm('Отменить мероприятие и все его бронирования?')) run('mutation($id: Int!) { cancelEvent(id: $id) }', {id: item.id}); }}>Отменить мероприятие</button>}
            <button onClick={() => editEvent(item)}>
              {!item.admission && !usesSessions(item.category) && !item.showings.length ? 'Настроить билеты' : 'Изменить'}
            </button>
            {!item.cancelled && <label className="block mt-2 text-xs">Место в топ-10 <CustomSelect value={item.topRank ?? ''} disabled={saving} label="Место в топ-10" placeholder="Не в топе"
              onChange={value => run('mutation($id:Int!,$rank:Int){setEventTopRank(eventId:$id,rank:$rank)}', {id:item.id, rank:value ? Number(value) : null})}
              options={[{value:'',label:'Не в топе'}, ...Array.from({length:10}, (_, i) => ({value:i+1,label:String(i+1)}))]}/></label>}
            <button disabled={saving} onClick={() => window.confirm('Удалить мероприятие? Все его бронирования будут отменены.') && run('mutation($id: Int!) { deleteEvent(id: $id) }', {id: item.id},
              () => {
                if (event.id === item.id) setEvent(emptyEvent);
                if (Number(showing.eventId) === item.id) setShowing(emptyShowing);
              })}>Удалить</button>
          </div>
        </div>)}
        {pastEvents.length > 0 && <section className="mt-10"><h2>Прошедшие мероприятия</h2>{pastEvents.map(item => <div className="manage-row" key={item.id}><div><b>{item.name}</b><p>{item.venue.city} · {item.venue.name} · {item.category}</p></div><span className="muted">Прошло</span></div>)}</section>}
        {eventDialog && <EventDialog onClose={() => {if (!saving) setConfirmEventClose(true);}}>
        {error && <Notice>{error}</Notice>}
        <form className="editor !mt-0" onSubmit={submitEvent}>
          <h3>{event.id ? 'Редактировать событие' : 'Новое событие'}</h3>
          <input ref={eventNameInput} required placeholder="Название" value={event.name} onChange={e => setEvent({...event, name: e.target.value})}/>
          <CustomSelect aria-label="Тип мероприятия" required value={event.category} label="Тип мероприятия" placeholder="Выберите тип мероприятия" onChange={value => setEvent({...event, category: value})}
            options={[{value:'',label:'Выберите тип мероприятия',disabled:true}, ...(event.id && event.category && !EVENT_CATEGORIES.includes(event.category) ? [{value:event.category,label:event.category}] : []), ...EVENT_CATEGORIES.map(category => ({value:category,label:category}))]}/>
          <label>Возрастное ограничение
            <CustomSelect required value={event.ageRating} label="Возрастное ограничение" onChange={value => setEvent({...event, ageRating: Number(value)})}
              options={AGE_RATINGS.map(age => ({value:age,label:`${age}+`}))}/>
          </label>
          <label>Город мероприятия
            <CitySelect label="Город мероприятия" value={event.city} onChange={city => setEvent({...event, city, venueId: ''})}/>
          </label>
          <CustomSelect aria-label="Площадка" required label="Площадка" disabled={!event.city} value={event.venueId} placeholder={event.city ? 'Выберите площадку' : 'Сначала выберите город'}
            onChange={value => setEvent({...event, venueId: value})}
            options={[{value:'',label:event.city ? 'Выберите площадку' : 'Сначала выберите город',disabled:true}, ...cityVenues.map(item => ({value:item.id,label:item.name}))]}/>
          {data && event.city && cityVenues.length === 0 && <p className="muted">
            В этом городе пока нет ваших площадок. <Link className="underline" to="/organizer?tab=venues"
              onClick={() => {setVenue({...emptyVenue, city: event.city}); setEventDialog(false); setVenueDialog(true);}}>Добавить площадку</Link>
          </p>}
          {needsTickets && <fieldset className="my-5 border-t border-neutral-200">
            <legend className="pr-3 font-semibold">Билеты на мероприятие</legend>
            <SchedulePicker label="Дата и время мероприятия (мск)" value={event.startsAt} min={tomorrow.slice(0, 10)}
              onChange={startsAt => setEvent({...event, startsAt})}/>
            <label>Количество билетов
              <input required type="number" min="1" max="2147483647" value={event.ticketCapacity}
                onChange={e => setEvent({...event, ticketCapacity: e.target.value})}/>
            </label>
          </fieldset>}
          {usesSessions(event.category) && <p className="muted">
            После сохранения добавьте расписание во вкладке <Link className="underline" to="/organizer?tab=showings">«Сеансы»</Link>.
          </p>}
          <AutoResizeDescription value={event.description} onChange={e => setEvent({...event, description: e.target.value})}/>
          <label className="file"><ImagePlus size={18}/> {event.photo ? 'Фото загружено' : 'Добавить фото'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e, setEvent)}/>
          </label>
          {needsTickets && <div className="mt-5"><b>Категории билетов</b>
            {eventCategories.map((c, i) => <p key={c.id || `new-${i}`} className="mt-2">{c.name} · {c.capacity} мест · {c.price} ₽ <button type="button" onClick={() => {setCategoryDraft(c); setEventCategories(items => items.filter((_, n) => n !== i));}}>Изменить</button> <button type="button" onClick={() => setEventCategories(items => items.filter((_, n) => n !== i))}>Удалить</button></p>)}
            <div className="flex flex-wrap gap-2 mt-2">
              <input aria-label="Название категории" placeholder="Категория" value={categoryDraft.name} onChange={e => setCategoryDraft({...categoryDraft,name:e.target.value})}/>
              <input aria-label="Мест в категории" type="number" min="1" placeholder="Мест" value={categoryDraft.capacity} onChange={e => setCategoryDraft({...categoryDraft,capacity:e.target.value})}/>
              <input aria-label="Цена билета" type="number" min="0" step="1" placeholder="Цена, ₽" value={categoryDraft.price} onChange={e => setCategoryDraft({...categoryDraft,price:e.target.value})}/>
              <button type="button" className="button secondary" onClick={() => {
                if (!categoryDraft.name.trim() || !Number.isInteger(Number(categoryDraft.capacity)) || Number(categoryDraft.capacity) < 1 || categoryDraft.price === '' || !Number.isInteger(Number(categoryDraft.price)) || Number(categoryDraft.price) < 0) {setError('Заполните название, количество мест и целую цену категории.'); return;}
                setError(''); setEventCategories(items => [...items, categoryDraft]); setCategoryDraft({name:'', capacity:'', price:''});
              }}>Добавить</button>
            </div><p className="muted">Цена справочная, онлайн-оплаты нет.</p>
          </div>}
          <button className="button" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить мероприятие'}</button>
        </form>
        {confirmEventSave && <ConfirmDialog
          message={event.id ? `Сохранить изменения мероприятия «${event.name}»?` : `Добавить новое мероприятие «${event.name}»?`}
          onNo={() => setConfirmEventSave(false)} onYes={() => submitEvent(null, true)}/>}
        {confirmEventClose && <ConfirmDialog
          message="Выйти из формы мероприятия? Несохранённые изменения будут потеряны."
          onNo={() => setConfirmEventClose(false)} onYes={() => {
            setConfirmEventClose(false); setConfirmEventSave(false); setEventDialog(false);
            setEvent(emptyEvent); setEventCategories([]); setCategoryDraft({name:'', capacity:'', price:''}); setError('');
          }}/>}
        {event.id && previousEvent?.showings.map(session => <div key={session.id} className="mt-5"><b>{eventDateFormat(session.startsAt)} мск</b><TicketCategoryEditor inventory={session} run={run} saving={saving}/></div>)}
        {event.id && usesSessions(event.category) && <p className="muted mt-4">Сеансы добавляются во вкладке «Сеансы»; после добавления здесь можно настроить категории билетов.</p>}
        </EventDialog>}
      </section>}
      {activeTab === 'showings' && <section>
        <h2>Сеансы</h2>
        {eventsWithSchedule.map(item => <div className="manage-row" key={item.id}>
          <div>
            <b>{item.name}</b><p>{item.venue.name} · {item.category}</p>
            {item.showings.map(session => <div key={session.id} className="session-row">
              {eventDateFormat(session.startsAt)} мск · {session.available}/{session.capacity}
              {!item.cancelled && <TicketCategoryEditor inventory={session} run={run} saving={saving}/>}
              <button onClick={() => setShowing({id: session.id, eventId: String(item.id),
                startsAt: toDateInput(session.startsAt), capacity: session.capacity})}>Изменить</button>
              <button disabled={saving} onClick={() => run('mutation($id: Int!) { deleteShowing(id: $id) }', {id: session.id},
                () => { if (showing.id === session.id) setShowing(emptyShowing); })}>Удалить</button>
            </div>)}
          </div>
        </div>)}
        {data && sessionEvents.length === 0 && <p className="muted mt-2">Сеансы можно добавить для театра, кино и детских мероприятий.</p>}
        {sessionEvents.length > 0 && <form className="editor" onSubmit={submitShowing}>
          <h3>{showing.id ? 'Редактировать сеанс' : 'Новый сеанс'}</h3>
          <CustomSelect aria-label="Событие для сеанса" required label="Событие для сеанса" disabled={Boolean(showing.id)} value={showing.eventId} placeholder="Выберите событие"
            onChange={value => setShowing({...showing, eventId: value})}
            options={[{value:'',label:'Выберите событие',disabled:true}, ...sessionEvents.map(item => ({value:item.id,label:item.name}))]}/>
          <SchedulePicker label="Дата и время сеанса (мск)" value={showing.startsAt} min={tomorrow.slice(0, 10)}
            onChange={startsAt => setShowing({...showing, startsAt})}/>
          {duplicateShowing && <Notice>На это время уже добавлен сеанс этого мероприятия. Выберите другое время.</Notice>}
          <label>Всего мест
            <input required type="number" min="1" value={showing.capacity} onChange={e => setShowing({...showing, capacity: e.target.value})}/>
          </label>
          <button className="button" disabled={saving || duplicateShowing}>Сохранить сеанс</button>
          {showing.id && <button type="button" onClick={() => setShowing(emptyShowing)}>Отменить редактирование</button>}
        </form>}
      </section>}
    </div>
  </main>;
}
function Support({user, ready}) {
  if (!ready) return <main className="page">Загрузка…</main>;
  if (!user) return <Gate/>;
  return <SupportInbox key={user.id} user={user}/>;
}

function SupportInbox({user}) {
  const [tickets, setTickets] = useState(null);
  const [params, setParams] = useSearchParams();
  const ticketParam = params.get('ticket') || '';
  const selected = /^\d+$/.test(ticketParam) && Number.isSafeInteger(Number(ticketParam)) && Number(ticketParam) > 0 ? Number(ticketParam) : null;
  function setSelected(id) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('ticket', String(id));
      return next;
    });
  }
  const [subject, setSubject] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const revision = useRef(0);
  const isOperator = user.role === 'organizer' || user.role === 'support';
  const current = tickets?.find(ticket => ticket.id === selected);

  const loadTickets = useCallback(async () => {
    const request = ++revision.current;
    try {
      const result = await api(`query { tickets { ${TICKET_FIELDS} } }`);
      if (request === revision.current) setTickets(result.tickets);
    } catch (error) {
      if (request === revision.current) setError(error.message);
    }
  }, []);

  useEffect(() => {
    loadTickets();
    const poll = window.setInterval(loadTickets, 4000);
    window.addEventListener('focus', loadTickets);
    return () => {
      revision.current += 1;
      window.clearInterval(poll);
      window.removeEventListener('focus', loadTickets);
    };
  }, [loadTickets, selected]);

  const updateStatus = useCallback((id, status) => {
    revision.current += 1;
    setTickets(previous => previous?.map(ticket => ticket.id === id ? {...ticket, status} : ticket));
  }, []);

  async function createTicket(event) {
    event.preventDefault();
    if (!subject.trim()) return;
    setCreating(true);
    setError('');
    try {
      const {createTicket} = await api(`mutation($subject: String!) { createTicket(subject: $subject) { ${TICKET_FIELDS} } }`, {subject});
      revision.current += 1;
      setTickets(previous => [createTicket, ...(previous || []).filter(ticket => ticket.id !== createTicket.id)]);
      setSubject('');
      setSelected(createTicket.id);
    } catch (error) {
      setError(error.message);
    } finally {
      setCreating(false);
    }
  }

  return <main className="page narrow">
    <Link className="back" to="/account">← Личный кабинет</Link>
    <h1>Поддержка</h1>
    <p className="intro">{isOperator ? 'Читайте обращения и отвечайте пользователям в чате.' : 'Мы поможем разобраться с вопросом'}</p>
    {error && <Notice>{error}</Notice>}
    <div className="support-layout">
      <div>
        <h2>{isOperator ? 'Обращения пользователей' : 'Мои обращения'}</h2>
        {tickets?.length === 0 && <p className="muted">Обращений пока нет.</p>}
        {tickets?.map(ticket => <button key={ticket.id} className={`ticket-item${selected === ticket.id ? ' chosen' : ''}`}
          aria-pressed={selected === ticket.id} onClick={() => setSelected(ticket.id)}>
          <b>{ticket.subject}</b><span>{ticket.status === 'open' ? 'Открыто' : 'Закрыто'}</span>
        </button>)}
        {!isOperator && <form className="new-ticket" onSubmit={createTicket}>
          <input required maxLength={200} aria-label="Тема обращения" placeholder="Тема обращения"
            value={subject} onChange={event => setSubject(event.target.value)}/>
          <button className="button" disabled={creating || !subject.trim()}><Plus size={17}/> Создать</button>
        </form>}
      </div>
      {current ? <TicketChat key={current.id} user={user} ticket={current} onStatus={updateStatus}/>
        : <div className="chat"><div className="chat-placeholder"><MessageCircle size={30}/>
            <p>{selected && tickets ? 'Обращение не найдено или недоступно для вашего аккаунта.' : selected ? 'Загружаем обращение…' : 'Выберите обращение, чтобы открыть переписку'}</p>
          </div></div>}
    </div>
  </main>;
}

function mergeMessages(messages, incoming) {
  return [...new Map([...messages, ...incoming].map(message => [message.id, message])).values()]
    .sort((first, second) => first.id - second.id);
}

function TicketChat({user, ticket, onStatus}) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [connection, setConnection] = useState('connecting');
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const socket = useRef(null);
  const pendingRequest = useRef(null);
  const thread = useRef(null);
  const followLatest = useRef(true);
  const closed = ticket.status === 'closed';

  useEffect(() => {
    let active = true;
    let receivedStatus = false;
    let requestedHistory = false;
    let ws;

    async function readHistory() {
      requestedHistory = true;
      try {
        const {ticket: snapshot} = await api(`query($id: Int!) {
          ticket(id: $id) { status messages { id userId text createdAt avatar senderName } }
        }`, {id: ticket.id});
        if (!active || !snapshot) return;
        if (!receivedStatus) onStatus(ticket.id, snapshot.status);
        setMessages(previous => mergeMessages(previous, snapshot.messages));
      } catch (error) {
        if (active) setError(error.message);
      }
    }

    function openSocket() {
      if (!active) return;
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${protocol}://${location.host}/ws/chat/${ticket.id}?token=${encodeURIComponent(token())}`);
      socket.current = ws;
      ws.onopen = () => {
        if (!active) return;
        setConnection('open');
        readHistory();
      };
      ws.onmessage = event => {
        if (!active) return;
        const update = JSON.parse(event.data);
        if (update.status) {
          receivedStatus = true;
          onStatus(ticket.id, update.status);
        }
        if (update.error) {
          pendingRequest.current = null;
          setSending(false);
          setError(update.error);
        } else if (update.id) {
          setMessages(previous => mergeMessages(previous, [update]));
          if (update.requestId && update.requestId === pendingRequest.current) {
            pendingRequest.current = null;
            setSending(false);
            setText('');
          }
        }
      };
      ws.onclose = () => {
        if (!active) return;
        setConnection('closed');
        pendingRequest.current = null;
        setSending(false);
        if (!requestedHistory) readHistory();
      };
    }

    queueMicrotask(openSocket);
    return () => {
      active = false;
      socket.current = null;
      ws?.close();
    };
  }, [ticket.id, onStatus, retry]);

  useEffect(() => {
    if (thread.current && followLatest.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages]);

  function send(event) {
    event.preventDefault();
    if (closed || sending || !text.trim() || socket.current?.readyState !== WebSocket.OPEN) return;
    const requestId = Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-');
    pendingRequest.current = requestId;
    followLatest.current = true;
    setError('');
    setSending(true);
    socket.current.send(JSON.stringify({text: text.trim(), requestId}));
  }

  async function changeStatus() {
    setChangingStatus(true);
    setError('');
    try {
      const {setTicketStatus} = await api('mutation($id: Int!, $status: String!) { setTicketStatus(id: $id, status: $status) { status } }',
        {id: ticket.id, status: closed ? 'open' : 'closed'});
      onStatus(ticket.id, setTicketStatus.status);
    } catch (error) {
      setError(error.message);
    } finally {
      setChangingStatus(false);
    }
  }

  return <div className="chat">
    <div className="chat-head">
      <div><b>{ticket.subject}</b><p>{closed ? 'Закрыто' : 'Открыто'}</p></div>
      {user.role === 'organizer' && <button className="text-link" disabled={changingStatus} onClick={changeStatus}>
        {closed ? 'Открыть снова' : 'Закрыть'}
      </button>}
    </div>
    {error && <div className="px-4"><Notice>{error}</Notice></div>}
    {connection === 'closed' && <p className="muted px-4 pt-3">Чат отключён.{' '}
      <button className="underline" onClick={() => {setError(''); setConnection('connecting'); setRetry(value => value + 1)}}>Подключиться снова</button>
    </p>}
    <div ref={thread} className="chat-messages" onScroll={event => {
      const panel = event.currentTarget;
      followLatest.current = panel.scrollHeight - panel.clientHeight - panel.scrollTop < 50;
    }}>
      {messages.length ? messages.map(message => <div className={`chat-message-row${message.userId === user.id ? ' mine' : ''}`} key={message.id}>
        <span className="chat-avatar">{(message.userId === user.id ? user.avatar : message.avatar) ? <img src={message.userId === user.id ? user.avatar : message.avatar} alt=""/> : <UserRound size={18}/>}</span>
        <div className={`bubble${message.userId === user.id ? ' mine' : ''}`}><span>{message.text}</span><small>{dateFormat(message.createdAt)}</small></div>
      </div>) : <p className="muted">{closed ? 'Переписка пуста.' : 'Напишите первое сообщение.'}</p>}
    </div>
    <form className="chat-form" onSubmit={send}>
      <input placeholder={closed ? 'Обращение закрыто' : 'Напишите сообщение'}
        aria-label={closed ? 'Обращение закрыто' : 'Сообщение'} maxLength={4000} value={closed ? '' : text}
        onChange={event => setText(event.target.value)} disabled={closed || sending}/>
      <button className="button" disabled={closed || connection !== 'open' || sending || !text.trim()}>Отправить</button>
    </form>
  </div>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
