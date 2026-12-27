import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { cls } from './ui';

/*
 * Row actions menu (⋯) with the Preline Dropdown look, driven by React (no Preline JS plugin).
 *
 * - The menu is portaled to <body> and positioned by Floating UI (`autoUpdate` while open), so the
 *   `overflow-x-auto` box of `DataTable` cannot clip it; `flip` opens it upwards when there is no room below.
 * - Only one menu is open per page: opening one closes the one that was open (`closeOpenMenu`).
 * - Keyboard: Enter/Space/ArrowDown on the trigger open it and focus the first item (ArrowUp: the last one);
 *   ArrowUp/ArrowDown move between the items (wrapping), Home/End jump, Enter/Space select, Escape closes and
 *   returns the focus to the trigger, Tab closes it and moves on from the trigger. A click outside also closes it.
 */

// Preline icon button recipe (preline-ui).
const TRIGGER =
  'size-8 flex justify-center items-center gap-x-2 rounded-lg border border-layer-line bg-layer text-layer-foreground shadow-2xs hover:bg-layer-hover disabled:opacity-50 disabled:pointer-events-none focus:outline-hidden focus:bg-layer-focus';
// Added on top of the recipe: Preflight is off, so the native button keeps its padding and font; and a background
// change alone is not enough of a keyboard focus indicator.
const TRIGGER_EXTRAS = 'p-0 font-sans cursor-pointer focus-visible:ring-2 focus-visible:ring-primary-focus';

// Preline dropdown menu recipe, with the `select*` tokens (the same menu surface as the Advanced Select).
const MENU = 'min-w-48 bg-select border border-select-line shadow-md rounded-lg p-1 space-y-0.5';
// `fixed` + Floating UI's `fixed` strategy; `z-60` keeps it over the fixed header (`z-50`) and under the modals (`z-80`).
const MENU_EXTRAS = 'fixed top-0 left-0 z-60 focus:outline-hidden';

// Preline dropdown item recipe.
const ITEM =
  'flex items-center gap-x-3.5 py-2 px-3 rounded-lg text-sm text-select-item-foreground hover:bg-select-item-hover focus:outline-hidden focus:bg-select-item-focus';
// Added on top of the recipe: the items are native buttons and Preflight is off.
const ITEM_EXTRAS = 'w-full border-0 bg-transparent text-start font-sans whitespace-nowrap cursor-pointer focus-visible:ring-1 focus-visible:ring-primary-focus';
// `!`: the recipe's `text-select-item-foreground` sets the same property, and Tailwind does not resolve by class order.
const ITEM_DANGER = 'text-ink!';
const DIVIDER = 'my-1 border-t border-table-line';

// Closes the menu that is open on the page, if any (one at a time).
let closeOpenMenu = null;

const DotsIcon = () => (
  <svg className="shrink-0 size-4" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="1" />
    <circle cx="12" cy="5" r="1" />
    <circle cx="12" cy="19" r="1" />
  </svg>
);

/**
 * Props: `label` (accessible name of the ⋯ button, e.g. `Acciones de Ana Paz`) and `items`, already filtered by
 * the caller: `{ label, ariaLabel, onSelect, tone?: 'danger', separated?: true }`. `separated` draws a divider
 * before the item; `tone: 'danger'` uses the `ink` colour.
 */
export default function ActionMenu({ label, items, className }) {
  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const [open, setOpen] = useState(false);
  // Item to focus while open (`null`: none, e.g. opened with the mouse).
  const [focusIndex, setFocusIndex] = useState(null);

  const openMenu = (index) => {
    setFocusIndex(index);
    setOpen(true);
  };

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    setFocusIndex(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // One menu per page: register this one as the open menu and close the previous one.
  useEffect(() => {
    if (!open) return undefined;
    const closeThis = () => close();
    closeOpenMenu?.();
    closeOpenMenu = closeThis;
    return () => {
      if (closeOpenMenu === closeThis) closeOpenMenu = null;
    };
  }, [open, close]);

  // Position next to the trigger while open; `autoUpdate` follows scroll/resize and is released on close/unmount.
  useEffect(() => {
    const reference = triggerRef.current;
    const floating = menuRef.current;
    if (!open || !reference || !floating) return undefined;
    return autoUpdate(reference, floating, () => {
      computePosition(reference, floating, {
        placement: 'bottom-end',
        strategy: 'fixed',
        middleware: [offset(4), flip(), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        Object.assign(floating.style, { left: `${x}px`, top: `${y}px` });
      });
    });
  }, [open]);

  // A click outside the trigger and the menu closes it.
  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event) => {
      if (menuRef.current?.contains(event.target) || triggerRef.current?.contains(event.target)) return;
      close();
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open, close]);

  useEffect(() => {
    if (open && focusIndex !== null) itemRefs.current[focusIndex]?.focus();
  }, [open, focusIndex]);

  const select = (item) => {
    close(true);
    item.onSelect();
  };

  const onTriggerKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      openMenu(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(items.length - 1);
    }
  };

  const onItemKeyDown = (event, index) => {
    const last = items.length - 1;
    const moves = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setFocusIndex(moves[event.key]);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select(items[index]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      // The focus goes back to the trigger before the default action, so Tab continues from the row.
      close(true);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={cls(TRIGGER, TRIGGER_EXTRAS, className)}
        onClick={() => (open ? close() : openMenu(0))}
        onKeyDown={onTriggerKeyDown}
      >
        <DotsIcon />
      </button>
      {open &&
        createPortal(
          <div ref={menuRef} id={menuId} role="menu" aria-label={label} className={cls(MENU, MENU_EXTRAS)}>
            {items.map((item, index) => (
              <ItemSlot key={item.ariaLabel} separated={item.separated}>
                <button
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label={item.ariaLabel}
                  className={cls(ITEM, ITEM_EXTRAS, item.tone === 'danger' && ITEM_DANGER)}
                  onClick={() => select(item)}
                  onKeyDown={(event) => onItemKeyDown(event, index)}
                >
                  {item.label}
                </button>
              </ItemSlot>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

function ItemSlot({ separated, children }) {
  if (!separated) return children;
  return (
    <>
      <div role="separator" className={DIVIDER} />
      {children}
    </>
  );
}
