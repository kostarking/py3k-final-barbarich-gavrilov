import React, {useEffect, useId, useRef, useState} from 'react';
import {Check, ChevronDown} from 'lucide-react';

/** A themed, keyboard-friendly select used across the app instead of browser-native menus. */
export function CustomSelect({value = '', onChange, options = [], placeholder = 'Выберите вариант', label, disabled = false, required = false, className = '', dataCalendarYear = false}) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const listId = useId();
  const selected = options.find(option => String(option.value) === String(value));
  const text = selected?.label ?? placeholder;

  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  function choose(option) {
    if (option.disabled) return;
    onChange?.(String(option.value));
    setOpen(false);
    trigger.current?.focus();
  }

  function onTriggerKeyDown(event) {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === 'Escape') setOpen(false);
  }

  return <div ref={root} className={`custom-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}>
    <button ref={trigger} type="button" className="custom-select-trigger" disabled={disabled}
      aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-required={required} data-calendar-year={dataCalendarYear ? true : undefined}
      onClick={() => setOpen(current => !current)} onKeyDown={onTriggerKeyDown}>
      <span className={!selected ? 'custom-select-placeholder' : ''}>{text}</span><ChevronDown size={17} aria-hidden="true"/>
    </button>
    <input className="custom-select-validation" tabIndex={-1} aria-hidden="true" value={value} required={required} readOnly />
    {open && <div id={listId} className="custom-select-menu" role="listbox" aria-label={label || placeholder}>
      {options.map(option => <button key={String(option.value)} type="button" role="option" aria-selected={String(option.value) === String(value)}
        className={`custom-select-option${String(option.value) === String(value) ? ' is-selected' : ''}`} disabled={option.disabled} onClick={() => choose(option)}>
        <span>{option.label}</span>{String(option.value) === String(value) && <Check size={16} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>;
}
