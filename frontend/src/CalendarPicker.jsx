import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {CalendarDays, ChevronLeft, ChevronRight} from 'lucide-react';
import {CustomSelect} from './CustomSelect.jsx';

const moscowDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
});
const monthFormat = new Intl.DateTimeFormat('ru-RU', {timeZone: 'UTC', month: 'long', year: 'numeric'});
const dateFormat = new Intl.DateTimeFormat('ru-RU', {timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric'});
const fullDate = new Intl.DateTimeFormat('ru-RU', {timeZone: 'UTC', dateStyle: 'full'});
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const parse = value => new Date(`${value}T00:00:00Z`);
const format = date => date.toISOString().slice(0, 10);

export const todayInMoscow = () => moscowDay.format(new Date());

function withinRange(value, min, max) {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

export function dayInMonth(year, month, day) {
  const date = parse(`${year}-${month}-01`);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return format(date);
}

function addDays(value, days) {
  const date = parse(value);
  date.setUTCDate(date.getUTCDate() + days);
  return format(date);
}

function addMonths(value, months) {
  const date = parse(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const [year, month] = format(date).split('-');
  return dayInMonth(year, month, day);
}

export function CalendarPicker({value, onChange, min = '', max = '', label = 'Дата', placeholder = 'Выберите дату', alignEnd = false, monthAndYear = false, compact = false}) {
  const today = todayInMoscow();
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parse(value).getTime()) ? value : '';
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => withinRange(selected || today, min, max));
  const popupId = useId();
  const picker = useRef(null);
  const trigger = useRef(null);
  const targetToFocus = useRef(null);
  const monthStart = `${cursor.slice(0, 7)}-01`;
  const [year, monthNumber, day] = cursor.split('-');
  const minYear = Number(min.slice(0, 4)) || 1;
  const maxYear = Number((max || today).slice(0, 4));
  const years = useMemo(() => monthAndYear
    ? Array.from({length: maxYear - minYear + 1}, (_, index) => String(maxYear - index).padStart(4, '0')) : [],
  [monthAndYear, maxYear, minYear]);
  const month = parse(monthStart);
  const firstDay = (month.getUTCDay() + 6) % 7;
  const monthLength = parse(addDays(addMonths(monthStart, 1), -1)).getUTCDate();
  const displayMonth = monthFormat.format(month).replace(/^./u, letter => letter.toUpperCase());
  const triggerText = selected ? dateFormat.format(parse(selected)) : placeholder;

  useEffect(() => {
    if (!open) return;
    if (targetToFocus.current) {
      picker.current?.querySelector(targetToFocus.current)?.focus();
      targetToFocus.current = null;
    }
  }, [open, cursor]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = event => {
      if (!picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const initial = withinRange(selected || today, min, max);
    targetToFocus.current = monthAndYear && !selected ? '[data-calendar-year]' : `[data-date="${initial}"]`;
    setCursor(initial);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function chooseMonth(nextYear, nextMonth) {
    setCursor(withinRange(dayInMonth(nextYear, nextMonth, Number(day)), min, max));
  }

  function moveFocus(event, date) {
    const offsets = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7};
    const weekday = (parse(date).getUTCDay() + 6) % 7;
    let target;
    if (event.key in offsets) target = addDays(date, offsets[event.key]);
    else if (event.key === 'Home') target = addDays(date, -weekday);
    else if (event.key === 'End') target = addDays(date, 6 - weekday);
    else if (event.key === 'PageUp') target = addMonths(date, -1);
    else if (event.key === 'PageDown') target = addMonths(date, 1);
    else return;
    event.preventDefault();
    const next = withinRange(target, min, max);
    if (next !== cursor) {
      targetToFocus.current = `[data-date="${next}"]`;
      setCursor(next);
    }
  }

  return <div ref={picker} className={`calendar-picker${alignEnd ? ' calendar-picker-end' : ''}${compact ? ' calendar-picker-compact' : ''}`}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }}>
    <button ref={trigger} type="button" className="calendar-trigger" aria-label={`${label}: ${triggerText}`}
      aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? popupId : undefined} onClick={toggle}>
      <CalendarDays size={17} aria-hidden="true"/>
      <span>{compact ? placeholder : triggerText}</span>
    </button>
    {open && <div id={popupId} role="dialog" aria-label="Календарь" className="calendar-popover">
      <div className="calendar-title">
        <button type="button" aria-label="Предыдущий месяц" disabled={Boolean(min && monthStart.slice(0, 7) <= min.slice(0, 7))}
          onClick={() => setCursor(withinRange(addMonths(cursor, -1), min, max))}><ChevronLeft size={18}/></button>
        {monthAndYear ? <div className="calendar-jump">
          <CustomSelect label="Месяц" value={monthNumber} onChange={value => chooseMonth(year, value)}
            options={months.map((name, index) => {
              const value = String(index + 1).padStart(2, '0');
              const yearMonth = `${year}-${value}`;
              return {value, label:name, disabled:Boolean((min && yearMonth < min.slice(0, 7)) || (max && yearMonth > max.slice(0, 7)))};
            })}/>
          <CustomSelect dataCalendarYear label="Год" value={year} onChange={value => chooseMonth(value, monthNumber)}
            options={years.map(value => ({value, label:Number(value)}))}/>
        </div> : <strong aria-live="polite">{displayMonth}</strong>}
        <button type="button" aria-label="Следующий месяц" disabled={Boolean(max && monthStart.slice(0, 7) >= max.slice(0, 7))}
          onClick={() => setCursor(withinRange(addMonths(cursor, 1), min, max))}><ChevronRight size={18}/></button>
      </div>
      <div className="calendar-grid">
        {weekdays.map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
        {Array.from({length: firstDay}, (_, index) => <span key={`padding-${index}`} aria-hidden="true"/>)}
        {Array.from({length: monthLength}, (_, index) => {
          const date = addDays(monthStart, index);
          return <button key={date} type="button" data-date={date} className="calendar-day"
            aria-label={fullDate.format(parse(date))} aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined}
            disabled={withinRange(date, min, max) !== date} tabIndex={date === cursor ? 0 : -1}
            onFocus={() => setCursor(date)} onKeyDown={event => moveFocus(event, date)}
            onClick={() => {onChange(date); close()}}>{index + 1}</button>;
        })}
      </div>
    </div>}
  </div>;
}

const hours = Array.from({length: 24}, (_, index) => String(index).padStart(2, '0'));
const minutes = Array.from({length: 60}, (_, index) => String(index).padStart(2, '0'));

export function SchedulePicker({label, value, min, onChange}) {
  const [date, time = ''] = value.split('T');
  const [hour, minute = ''] = time.split(':');

  return <div className="schedule-picker" role="group" aria-label={label}>
    <div className="schedule-date">
      <span>{label}</span>
      <CalendarPicker label="Дата" value={date} min={min} onChange={next => onChange(`${next}T${hour}:${minute}`)}/>
    </div>
    <label>Часы
      <CustomSelect required label="Часы" value={hour} placeholder="Часы" onChange={value => onChange(`${date}T${value}:${minute}`)}
        options={[{value:'',label:'Часы',disabled:true}, ...hours.map(option => ({value:option,label:option}))]}/>
    </label>
    <label>Минуты
      <CustomSelect required label="Минуты" value={minute} placeholder="Минуты" onChange={value => onChange(`${date}T${hour}:${value}`)}
        options={[{value:'',label:'Минуты',disabled:true}, ...minutes.map(option => ({value:option,label:option}))]}/>
    </label>
  </div>;
}
