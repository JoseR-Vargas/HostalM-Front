import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Field, cls } from './ui';

/*
 * Text input with a filtered list of suggestions (ARIA combobox pattern), with the label / error markup of `Field`.
 *
 * - Typing changes the value like a plain input (`onChange` receives the input event): free text is always allowed.
 * - Choosing a suggestion (click, or arrows + Enter) calls `onSelect(option)`; the caller decides what it fills.
 * - Options are `{ value, label, search? }`; the filter looks for the typed text in `search` (or `label`), ignoring
 *   case and accents. With no match the list stays closed, so it never hides the rest of the form.
 * - The list is rendered in <body> with fixed positioning: the form card has `overflow-hidden`, which would clip
 *   an in-place dropdown.
 */

const LIST_CLASSES =
  'fixed z-50 max-h-72 overflow-y-auto rounded-lg border border-select-line bg-select p-1 shadow-xl list-none m-0';
const OPTION_CLASSES = 'cursor-pointer rounded-lg px-4 py-2 text-sm text-select-item-foreground';
const OPTION_ACTIVE = 'bg-select-item-hover';

/** Lower-case text without accents: «Martínez» and «martinez» match. */
const normalizeSearch = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export default function ComboboxField({ id, value, onChange, options = [], onSelect, ...fieldProps }) {
  const listId = `${useId()}-listbox`;
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [rect, setRect] = useState(null);

  const matches = useMemo(() => {
    const query = normalizeSearch(value).trim();
    if (!query) return options;
    return options.filter((option) => normalizeSearch(option.search ?? option.label).includes(query));
  }, [options, value]);

  const expanded = open && matches.length > 0;

  const measure = useCallback(() => {
    const box = inputRef.current?.getBoundingClientRect();
    if (box) setRect({ top: box.bottom + 4, left: box.left, width: box.width });
  }, []);

  useLayoutEffect(() => {
    if (expanded) measure();
  }, [expanded, measure]);

  // Follow the input while the page (or a scrolling parent) moves.
  useEffect(() => {
    if (!expanded) return undefined;
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [expanded, measure]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const choose = (option) => {
    close();
    onSelect?.(option);
  };

  const handleChange = (event) => {
    setOpen(true);
    setActive(-1);
    onChange?.(event);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (!expanded) {
        setOpen(true);
        setActive(step === 1 ? 0 : matches.length - 1);
        return;
      }
      setActive((current) => (current + step + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      if (expanded && active >= 0) {
        event.preventDefault();
        choose(matches[active]);
      }
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      close();
    }
  };

  const optionId = (index) => `${listId}-${index}`;

  return (
    <>
      <Field
        id={id}
        type="text"
        autoComplete="off"
        {...fieldProps}
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={close}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
      />
      {expanded &&
        createPortal(
          <ul
            id={listId}
            role="listbox"
            aria-label={typeof fieldProps.label === 'string' ? fieldProps.label : undefined}
            className={LIST_CLASSES}
            style={rect ? { top: rect.top, left: rect.left, width: rect.width } : undefined}
          >
            {matches.map((option, index) => (
              <li
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={cls(OPTION_CLASSES, index === active && OPTION_ACTIVE)}
                // mousedown, not click: it runs before the input's blur closes the list.
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option);
                }}
                onMouseEnter={() => setActive(index)}
              >
                {option.label}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
