import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ActionMenu from './ActionMenu';

afterEach(cleanup);

/** Three items; the last one is the destructive action (`danger` + `separated`). `calls` records each `onSelect`. */
function renderMenu({ label = 'Acciones de Ana Paz', name = 'Ana Paz' } = {}) {
  const calls = [];
  const items = [
    { label: 'Editar', ariaLabel: `Editar ${name}`, onSelect: vi.fn(() => calls.push('Editar')) },
    { label: 'Contrato', ariaLabel: `Contrato de ${name}`, onSelect: vi.fn(() => calls.push('Contrato')) },
    { label: 'Borrar', ariaLabel: `Borrar ${name}`, onSelect: vi.fn(() => calls.push('Borrar')), tone: 'danger', separated: true },
  ];
  return { calls, items, ...render(<ActionMenu label={label} items={items} />) };
}

const trigger = (name = 'Acciones de Ana Paz') => screen.getByRole('button', { name });
const menu = () => screen.queryByRole('menu');
const itemNames = () => screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'));
const key = (element, k) => fireEvent.keyDown(element, { key: k });

describe('ActionMenu', () => {
  it('renders only the trigger, closed, with the menu-button semantics', () => {
    renderMenu();
    expect(trigger().getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().getAttribute('type')).toBe('button');
    expect(menu()).toBeNull();
    expect(screen.queryAllByRole('menuitem')).toHaveLength(0);
  });

  it('a click opens the menu in <body> with every item, in order; a second click closes it', () => {
    const { container } = renderMenu();
    fireEvent.click(trigger());

    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(menu()).not.toBeNull();
    expect(menu().parentElement).toBe(document.body);
    expect(container.contains(menu())).toBe(false);
    expect(trigger().getAttribute('aria-controls')).toBe(menu().id);
    expect(itemNames()).toEqual(['Editar Ana Paz', 'Contrato de Ana Paz', 'Borrar Ana Paz']);
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Contrato', 'Borrar']);

    fireEvent.click(trigger());
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['Enter', ' ', 'ArrowDown'])('«%s» on the trigger opens the menu and focuses the first item', (k) => {
    renderMenu();
    key(trigger(), k);
    expect(menu()).not.toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Editar Ana Paz' }));
  });

  it('the arrows move the focus between the items and wrap around', () => {
    renderMenu();
    key(trigger(), 'ArrowDown');
    const focused = () => document.activeElement.getAttribute('aria-label');

    key(document.activeElement, 'ArrowDown');
    expect(focused()).toBe('Contrato de Ana Paz');
    key(document.activeElement, 'ArrowDown');
    expect(focused()).toBe('Borrar Ana Paz');
    key(document.activeElement, 'ArrowDown');
    expect(focused()).toBe('Editar Ana Paz');
    key(document.activeElement, 'ArrowUp');
    expect(focused()).toBe('Borrar Ana Paz');
    key(document.activeElement, 'ArrowUp');
    expect(focused()).toBe('Contrato de Ana Paz');
  });

  it('«Enter» on an item runs its action once and closes the menu', () => {
    const { calls, items } = renderMenu();
    key(trigger(), 'ArrowDown');
    key(document.activeElement, 'ArrowDown');
    key(document.activeElement, 'Enter');

    expect(calls).toEqual(['Contrato']);
    expect(items[1].onSelect).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('a click on an item runs its action once and closes the menu', () => {
    const { calls } = renderMenu();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Borrar Ana Paz' }));

    expect(calls).toEqual(['Borrar']);
    expect(menu()).toBeNull();
  });

  it('«Escape» closes the menu without running anything and returns the focus to the trigger', () => {
    const { calls } = renderMenu();
    key(trigger(), 'ArrowDown');
    key(document.activeElement, 'ArrowDown');
    key(document.activeElement, 'Escape');

    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(calls).toEqual([]);
  });

  it('a click outside closes the menu without running anything; a click inside the menu keeps it open', () => {
    const { calls } = renderMenu();
    fireEvent.click(trigger());
    fireEvent.mouseDown(menu());
    expect(menu()).not.toBeNull();

    fireEvent.mouseDown(document.body);
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(calls).toEqual([]);
  });

  it('the destructive item is last, in the `ink` tone, after a divider; the others are not', () => {
    renderMenu();
    fireEvent.click(trigger());
    const borrar = screen.getByRole('menuitem', { name: 'Borrar Ana Paz' });
    const separators = screen.getAllByRole('separator');

    expect(separators).toHaveLength(1);
    expect(separators[0].nextElementSibling).toBe(borrar);
    expect(borrar.className.split(' ')).toContain('text-ink!');
    expect(screen.getByRole('menuitem', { name: 'Editar Ana Paz' }).className.split(' ')).not.toContain('text-ink!');
    expect(screen.getAllByRole('menuitem').at(-1)).toBe(borrar);
  });

  it('opening a menu closes the one that was open: only one menu per page', () => {
    render(
      <>
        <ActionMenu label="Acciones de Ana Paz" items={[{ label: 'Editar', ariaLabel: 'Editar Ana Paz', onSelect: () => {} }]} />
        <ActionMenu label="Acciones de Luis Sosa" items={[{ label: 'Editar', ariaLabel: 'Editar Luis Sosa', onSelect: () => {} }]} />
      </>,
    );
    key(trigger('Acciones de Ana Paz'), 'ArrowDown');
    key(trigger('Acciones de Luis Sosa'), 'ArrowDown');

    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(itemNames()).toEqual(['Editar Luis Sosa']);
    expect(trigger('Acciones de Ana Paz').getAttribute('aria-expanded')).toBe('false');
    expect(trigger('Acciones de Luis Sosa').getAttribute('aria-expanded')).toBe('true');
  });

  it('unmounting while open removes the menu from <body>', () => {
    const { unmount } = renderMenu();
    fireEvent.click(trigger());
    expect(menu()).not.toBeNull();
    unmount();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});
