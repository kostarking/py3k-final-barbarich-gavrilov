import React from 'react';
import {CalendarPicker, dayInMonth, todayInMoscow} from './CalendarPicker.jsx';

const birthDateFormat = new Intl.DateTimeFormat('ru-RU', {timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric'});

function latestBirthDate(today) {
  const [year, month, day] = today.split('-');
  return dayInMonth(String(Number(year) - 12), month, Number(day));
}

export function profileForm(user) {
  return {firstName: user?.name || '', lastName: user?.lastName || '', birthDate: user?.birthDate || ''};
}

export function profileVariables({firstName, lastName, birthDate}) {
  if (!birthDate) throw new Error('Выберите дату рождения');
  const parsed = new Date(`${birthDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate.startsWith('0000-') || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== birthDate) {
    throw new Error('Проверьте дату рождения');
  }

  const today = todayInMoscow();
  if (birthDate > today) throw new Error('Дата рождения не может быть в будущем');
  if (birthDate > latestBirthDate(today)) throw new Error('Минимальный возраст — 12 лет');
  return {firstName, lastName, birthDate};
}

export function formatBirthDate(birthDate) {
  return birthDateFormat.format(new Date(`${birthDate}T00:00:00Z`));
}

export function ProfileFields({value, onChange}) {
  function field(key) {
    return {value: value[key], onChange: event => onChange({...value, [key]: event.target.value})};
  }

  return <>
    <div className="grid grid-cols-2 gap-3">
      <label className="min-w-0">Имя<input required maxLength={100} autoComplete="given-name" {...field('firstName')}/></label>
      <label className="min-w-0">Фамилия<input required maxLength={100} autoComplete="family-name" {...field('lastName')}/></label>
    </div>
    <fieldset className="profile-calendar mt-5">
      <legend className="text-[13px] font-bold">Дата рождения</legend>
      <CalendarPicker label="Дата рождения" placeholder="Выберите дату рождения" value={value.birthDate}
        min="0001-01-01" max={latestBirthDate(todayInMoscow())} monthAndYear
        onChange={birthDate => onChange({...value, birthDate})}/>
      <p className="mt-2 text-sm text-neutral-600">Минимальный возраст — 12 лет.</p>
    </fieldset>
  </>;
}
