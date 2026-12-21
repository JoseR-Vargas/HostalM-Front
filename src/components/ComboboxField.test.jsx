import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import ComboboxField from './ComboboxField';

const OPTIONS = [
  { value: 'i1', label: 'Jennifer Martínez · DNI 12.345.678', search: 'Jennifer Martínez 12.345.678 12345678' },
  { value: 'i2', label: 'Ana Paz · DNI 30111222', search: 'Ana Paz 30111222' },
  { value: 'i3', label: 'José Martín · DNI 999', search: 'José Martín 999' },
];

function Harness({ onSelect = () => {}, options = OPTIONS, ...props }) {
  const [value, setValue] = useState('');
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <ComboboxField
        id="cliente"
        label="Cliente"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        options={options}
        onSelect={(option) => {
          setValue(option.label);
          onSelect(option);
        }}
        {...props}
      />
    </form>
  );
}

const input = (container) => container.querySelector('#cliente');
const listbox = () => document.querySelector('[role="listbox"]');
const shownLabels = () => [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ComboboxField', () => {
  it('is a labelled text input with combobox semantics, closed at first', () => {
    const { container, getByLabelText } = render(<Harness />);

    expect(getByLabelText('Cliente')).toBe(input(container));
    expect(input(container).getAttribute('role')).toBe('combobox');
    expect(input(container).getAttribute('aria-expanded')).toBe('false');
    expect(listbox()).toBeNull();
  });

  it('filters while typing, ignoring case and accents', () => {
    const { container } = render(<Harness />);

    fireEvent.change(input(container), { target: { value: 'MART' } });
    expect(input(container).getAttribute('aria-expanded')).toBe('true');
    expect(shownLabels()).toEqual(['Jennifer Martínez · DNI 12.345.678', 'José Martín · DNI 999']);

    fireEvent.change(input(container), { target: { value: 'jose' } });
    expect(shownLabels()).toEqual(['José Martín · DNI 999']);

    fireEvent.change(input(container), { target: { value: '12345678' } });
    expect(shownLabels()).toEqual(['Jennifer Martínez · DNI 12.345.678']);
  });

  it('keeps free text when nothing matches, with the list closed', () => {
    const onSelect = vi.fn();
    const { container } = render(<Harness onSelect={onSelect} />);

    fireEvent.change(input(container), { target: { value: 'Persona Nueva' } });
    fireEvent.keyDown(input(container), { key: 'Enter' });

    expect(listbox()).toBeNull();
    expect(input(container).value).toBe('Persona Nueva');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('selects with the mouse', () => {
    const onSelect = vi.fn();
    const { container } = render(<Harness onSelect={onSelect} />);

    fireEvent.change(input(container), { target: { value: 'ana' } });
    fireEvent.mouseDown(document.querySelector('[role="option"]'));

    expect(onSelect).toHaveBeenCalledWith(OPTIONS[1]);
    expect(input(container).value).toBe('Ana Paz · DNI 30111222');
    expect(listbox()).toBeNull();
  });

  it('moves with the arrows, selects with Enter and closes with Escape', () => {
    const onSelect = vi.fn();
    const { container } = render(<Harness onSelect={onSelect} />);
    const field = input(container);

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(shownLabels()).toHaveLength(3);
    const active = () => document.getElementById(field.getAttribute('aria-activedescendant'))?.textContent;
    expect(active()).toBe(OPTIONS[0].label);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(active()).toBe(OPTIONS[0].label);
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(active()).toBe(OPTIONS[2].label);

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(listbox()).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(OPTIONS[1]);
  });

  it('closes when the field loses focus', () => {
    const { container } = render(<Harness />);

    fireEvent.change(input(container), { target: { value: 'a' } });
    expect(listbox()).not.toBeNull();
    fireEvent.blur(input(container));

    expect(listbox()).toBeNull();
  });

  it('shows the error message like Field', () => {
    const { container, getByText } = render(<Harness error errorMessage="Ingresá el nombre del cliente" />);

    expect(getByText('Ingresá el nombre del cliente')).toBeTruthy();
    expect(container.querySelector('.form-group.error')).not.toBeNull();
  });

  it('never opens without options', () => {
    const { container } = render(<Harness options={[]} />);

    fireEvent.keyDown(input(container), { key: 'ArrowDown' });
    fireEvent.change(input(container), { target: { value: 'a' } });

    expect(listbox()).toBeNull();
  });
});
