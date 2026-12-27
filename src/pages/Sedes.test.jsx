import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import Sedes from './Sedes';

// The bell polls other endpoints; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));
// The unit selects stay native selects here: the plugin has its own tests (SelectField.test.jsx) and the E2E.
vi.mock('@preline/select/non-auto.mjs', () => new Promise(() => {}));

/** In-memory stand-in for the sedes API; `requests` records every call. */
function fakeApi({ conflict } = {}) {
  const db = {
    sedes: [
      { _id: 's1', nombre: 'Hostal Mayelewoo', direccion: 'Calle 1', principal: true, activa: true },
      { _id: 's2', nombre: 'Viejo Hostal', direccion: 'Calle 9', principal: false, activa: false },
    ],
    unidades: [
      { _id: 'u1', sede: 's1', tipo: 'habitacion', identificador: '3', activa: true },
      { _id: 'u2', sede: 's1', tipo: 'apartamento', identificador: '2A', activa: false },
      { _id: 'u3', sede: 's1', tipo: 'habitacion', identificador: '5', activa: true },
    ],
    inquilinos: [
      {
        _id: 'i1',
        unidad: 'u3',
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        email: 'jennifer@example.com',
        fechaEntrada: '2025-03-01T00:00:00.000Z',
        fechaSalida: null,
      },
    ],
  };
  const vigente = (unidadId) => db.inquilinos.find((i) => i.unidad === unidadId && !i.fechaSalida) ?? null;
  const requests = [];
  const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const ok = (data, status = 200) => reply({ success: true, data }, status);

  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method: init.method, path, body, auth: init.headers.Authorization });

    if (conflict && init.method !== 'GET') return reply({ success: false, message: conflict }, 409);
    if (init.method === 'GET' && path === '/api/sedes') {
      return ok(
        db.sedes.map((s) => ({
          ...s,
          unidades: db.unidades.filter((u) => u.sede === s._id).map((u) => ({ ...u, inquilino: vigente(u._id) })),
        })),
      );
    }
    if (init.method === 'POST' && path === '/api/sedes') {
      const sede = { _id: `s${db.sedes.length + 1}`, principal: false, activa: true, ...body };
      db.sedes.push(sede);
      return ok(sede, 201);
    }
    let match = path.match(/^\/api\/sedes\/(\w+)\/unidades$/);
    if (init.method === 'POST' && match) {
      const unidad = { _id: `u${db.unidades.length + 1}`, sede: match[1], activa: true, ...body };
      db.unidades.push(unidad);
      return ok(unidad, 201);
    }
    match = path.match(/^\/api\/unidades\/(\w+)\/inquilino$/);
    if (init.method === 'POST' && match) {
      const inquilino = { _id: `i${db.inquilinos.length + 1}`, unidad: match[1], fechaSalida: null, ...body };
      inquilino.fechaEntrada = `${body.fechaEntrada}T00:00:00.000Z`;
      db.inquilinos.push(inquilino);
      return ok(inquilino, 201);
    }
    match = path.match(/^\/api\/inquilinos\/(\w+)\/liberar$/);
    if (init.method === 'POST' && match) {
      const inquilino = db.inquilinos.find((i) => i._id === match[1]);
      inquilino.fechaSalida = `${body.fechaSalida}T00:00:00.000Z`;
      return ok(inquilino);
    }
    match = path.match(/^\/api\/inquilinos\/(\w+)$/);
    if (init.method === 'DELETE' && match) {
      db.inquilinos = db.inquilinos.filter((i) => i._id !== match[1]);
      return ok({ estadiasBorradas: 1, cuentaBorrada: false });
    }
    match = path.match(/^\/api\/(sedes|unidades|inquilinos)\/(\w+)$/);
    if (init.method === 'PATCH' && match) {
      const item = db[match[1]].find((x) => x._id === match[2]);
      Object.assign(item, body);
      return ok(item);
    }
    return reply({ message: 'not found' }, 404);
  });
  return { db, requests };
}

const renderPage = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <Sedes />
      </MemoryRouter>
    </AuthProvider>,
  );

const cards = (container) => [...container.querySelectorAll('[data-testid="sede-card"]')];
const cardOf = (container, nombre) => cards(container).find((card) => within(card).queryByText(nombre));
const writes = (requests) => requests.filter((r) => r.method !== 'GET');
const type = (container, id, value) => fireEvent.change(container.querySelector(`#${id}`), { target: { value } });
const dialog = (container) => container.querySelector('#sedesModal');
/** Row of the unit picked in the first card, after checking it is the one named `label` (SPEC 23). */
const unidadRow = (container, label) => {
  const row = cards(container)[0].querySelector('[data-testid="unidad-elegida"]');
  expect(within(row).getByText(label)).toBeTruthy();
  return row;
};
const unidadSelect = (container, sedeId, tipo) => container.querySelector(`#unidades-${sedeId}-${tipo}`);
/** Picks a unit in the select of its type, as the user does. */
const elegir = (container, unidadId, tipo = 'habitacion', sedeId = 's1') =>
  fireEvent.change(unidadSelect(container, sedeId, tipo), { target: { value: unidadId } });
const optionTexts = (select) => [...select.options].map((option) => option.textContent);
const labelOf = (container, select) => container.querySelector(`label[for="${select.id}"]`).textContent;
const TODAY = new Date().toLocaleDateString('en-CA');
/** Opens the ⋯ menu named `menu` and picks the item named `item` (SPEC 23). */
const act = (menu, item) => {
  fireEvent.click(screen.getByRole('button', { name: menu }));
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};
/** Accessible names of the items of the ⋯ menu named `menu`, then closes it. */
const menuItems = (menu) => {
  fireEvent.click(screen.getByRole('button', { name: menu }));
  const items = screen.getAllByRole('menuitem');
  const names = items.map((item) => item.getAttribute('aria-label'));
  fireEvent.keyDown(items[0], { key: 'Escape' });
  return names;
};

beforeEach(() => sessionStorage.setItem('mayelewoo_admin_token', 'abc'));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Sedes', () => {
  it('shows every admin section in the navbar, Inquilinos after Sedes', () => {
    fakeApi();
    const { container } = renderPage();
    expect([...container.querySelectorAll('nav.nav-menu a')].map((a) => a.textContent)).toEqual([
      'Pagos recibidos',
      'Recibo servicios',
      'Mediciones de luz',
      'Recibo alquiler',
      'Calculadora kWh',
      'Sedes',
      'Inquilinos',
    ]);
  });

  it('lists active sedes with their address, marks and one select per unit type, with the token (SPEC 23)', async () => {
    const { requests } = fakeApi();
    const { container, getByText } = renderPage();

    await waitFor(() => expect(cards(container)).toHaveLength(1));
    const card = cardOf(container, 'Hostal Mayelewoo');
    expect(within(card).getByText('Calle 1')).toBeTruthy();
    expect(within(card).getByText('Principal')).toBeTruthy();
    const habitaciones = unidadSelect(container, 's1', 'habitacion');
    expect(labelOf(container, habitaciones)).toBe('Habitaciones · 2 (1 ocupada)');
    expect(optionTexts(habitaciones)).toEqual([
      'Elegí una habitación',
      'Habitación 3 · Disponible',
      'Habitación 5 · Jennifer Martínez',
    ]);
    expect(habitaciones.value).toBe('');
    expect(habitaciones.disabled).toBe(false);
    // Apartamento 2A is inactive: hidden while «Mostrar inactivas» is off.
    const apartamentos = unidadSelect(container, 's1', 'apartamento');
    expect(labelOf(container, apartamentos)).toBe('Apartamentos · 0 (0 ocupadas)');
    expect(optionTexts(apartamentos)).toEqual(['Sin apartamentos']);
    expect(apartamentos.disabled).toBe(true);
    // Nothing picked yet: no unit row.
    expect(card.querySelector('[data-testid="unidad-elegida"]')).toBeNull();
    expect(within(card).queryByText('Jennifer Martínez · DNI 12.345.678')).toBeNull();

    elegir(container, 'u3');
    expect(within(unidadRow(container, 'Habitación 5')).getByText('Jennifer Martínez · DNI 12.345.678')).toBeTruthy();
    expect(requests[0]).toMatchObject({ method: 'GET', path: '/api/sedes', auth: 'Bearer abc' });
    expect(getByText('Mostrar inactivas')).toBeTruthy();
    expect(container.querySelector('#mostrarInactivas').checked).toBe(false);
  });

  it('shows inactive sedes and units when «Mostrar inactivas» is on', async () => {
    fakeApi();
    const { container } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(container.querySelector('#mostrarInactivas'));

    expect(cards(container)).toHaveLength(2);
    const viejo = cardOf(container, 'Viejo Hostal');
    expect(within(viejo.firstElementChild).getByText('Inactiva')).toBeTruthy();
    expect(within(viejo).queryByRole('button', { name: /Nueva unidad/ })).toBeNull();
    // A sede without units keeps both selects, disabled.
    expect(optionTexts(unidadSelect(container, 's2', 'habitacion'))).toEqual(['Sin habitaciones']);
    expect(unidadSelect(container, 's2', 'habitacion').disabled).toBe(true);
    expect(optionTexts(unidadSelect(container, 's2', 'apartamento'))).toEqual(['Sin apartamentos']);
    expect(unidadSelect(container, 's2', 'apartamento').disabled).toBe(true);

    const apartamentos = unidadSelect(container, 's1', 'apartamento');
    expect(optionTexts(apartamentos)).toEqual(['Elegí un apartamento', 'Apartamento 2A · Inactiva']);
    elegir(container, 'u2', 'apartamento');
    const unidad = unidadRow(container, 'Apartamento 2A');
    expect(within(unidad).getByText('Inactiva')).toBeTruthy();
    expect(menuItems('Acciones de Apartamento 2A')).toEqual(['Editar Apartamento 2A', 'Reactivar Apartamento 2A']);
  });

  it('one unit at a time per sede: picking an apartment replaces the picked room (SPEC 23)', async () => {
    fakeApi();
    const { container } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));
    fireEvent.click(container.querySelector('#mostrarInactivas'));

    elegir(container, 'u1');
    expect(unidadRow(container, 'Habitación 3')).toBeTruthy();
    elegir(container, 'u2', 'apartamento');

    expect(cards(container)[0].querySelectorAll('[data-testid="unidad-elegida"]')).toHaveLength(1);
    expect(unidadRow(container, 'Apartamento 2A')).toBeTruthy();
    expect(within(cards(container)[0]).queryByText('Habitación 3')).toBeNull();
    expect(unidadSelect(container, 's1', 'habitacion').value).toBe('');
    expect(unidadSelect(container, 's1', 'apartamento').value).toBe('u2');
  });

  it('creates a sede after validating the form', async () => {
    const { requests } = fakeApi();
    const { container, getByRole, getByText } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(getByRole('button', { name: 'Nueva sede' }));
    expect(dialog(container).className).toContain('show');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));
    expect(getByText('Ingresá el nombre de la sede')).toBeTruthy();
    expect(getByText('Ingresá la dirección')).toBeTruthy();
    expect(writes(requests)).toEqual([]);

    type(container, 'sedeNombre', ' Apart Centro ');
    type(container, 'sedeDireccion', 'Calle 5');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(cards(container)).toHaveLength(2));
    expect(writes(requests)).toEqual([
      { method: 'POST', path: '/api/sedes', body: { nombre: 'Apart Centro', direccion: 'Calle 5' }, auth: 'Bearer abc' },
    ]);
    expect(dialog(container).className).not.toContain('show');
  });

  it('shows the backend message when the sede already exists', async () => {
    fakeApi({ conflict: 'Ya existe una sede con ese nombre' });
    const { container, getByRole, findByText } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(getByRole('button', { name: 'Nueva sede' }));
    type(container, 'sedeNombre', 'hostal mayelewoo');
    type(container, 'sedeDireccion', 'Calle 5');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    expect(await findByText('Ya existe una sede con ese nombre')).toBeTruthy();
    expect(dialog(container).className).toContain('show');
  });

  it('edits a sede with its current values prefilled', async () => {
    const { requests } = fakeApi();
    const { container, getByRole } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    act('Acciones de Hostal Mayelewoo', 'Editar Hostal Mayelewoo');
    expect(container.querySelector('#sedeNombre').value).toBe('Hostal Mayelewoo');
    expect(container.querySelector('#sedeDireccion').value).toBe('Calle 1');
    type(container, 'sedeDireccion', 'Humberto Primo 3070');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(within(cards(container)[0]).getByText('Humberto Primo 3070')).toBeTruthy());
    expect(writes(requests)).toEqual([
      {
        method: 'PATCH',
        path: '/api/sedes/s1',
        body: { nombre: 'Hostal Mayelewoo', direccion: 'Humberto Primo 3070' },
        auth: 'Bearer abc',
      },
    ]);
  });

  it('the sede header shows «Nueva unidad» and an «Acciones de {sede}» menu with Editar and Desactivar last (SPEC 23)', async () => {
    fakeApi();
    const { container } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));
    const header = cardOf(container, 'Hostal Mayelewoo').firstElementChild;

    expect(within(header).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Nueva unidad en Hostal Mayelewoo',
      'Acciones de Hostal Mayelewoo',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Acciones de Hostal Mayelewoo' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Editar Hostal Mayelewoo',
      'Desactivar Hostal Mayelewoo',
    ]);
    const desactivar = screen.getByRole('menuitem', { name: 'Desactivar Hostal Mayelewoo' });
    expect(desactivar.className).toContain('text-ink!');
    expect(screen.getAllByRole('separator').map((separator) => separator.nextElementSibling)).toEqual([desactivar]);
  });

  it('deactivates and reactivates a sede without deleting it', async () => {
    const { requests } = fakeApi();
    const { container, getByRole } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));
    fireEvent.click(container.querySelector('#mostrarInactivas'));

    act('Acciones de Hostal Mayelewoo', 'Desactivar Hostal Mayelewoo');
    const header = () => cardOf(container, 'Hostal Mayelewoo').firstElementChild;
    await waitFor(() => expect(within(header()).getByText('Inactiva')).toBeTruthy());
    act('Acciones de Hostal Mayelewoo', 'Reactivar Hostal Mayelewoo');
    await waitFor(() => expect(within(header()).queryByText('Inactiva')).toBeNull());

    expect(writes(requests).map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'PATCH', path: '/api/sedes/s1', body: { activa: false } },
      { method: 'PATCH', path: '/api/sedes/s1', body: { activa: true } },
    ]);
  });

  it('creates a unit in an active sede and leaves it picked (SPEC 23)', async () => {
    const { requests } = fakeApi();
    const { container, getByRole } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(getByRole('button', { name: 'Nueva unidad en Hostal Mayelewoo' }));
    expect([...container.querySelectorAll('#unidadTipo option')].map((o) => o.textContent)).toEqual([
      'Elegí un tipo',
      'Habitación',
      'Apartamento',
    ]);
    fireEvent.click(getByRole('button', { name: 'Guardar' }));
    expect(writes(requests)).toEqual([]);

    type(container, 'unidadTipo', 'apartamento');
    type(container, 'unidadIdentificador', '2B');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(unidadSelect(container, 's1', 'apartamento').value).toBe('u4'));
    expect(within(unidadRow(container, 'Apartamento 2B')).getByText('Disponible')).toBeTruthy();
    expect(optionTexts(unidadSelect(container, 's1', 'apartamento'))).toEqual([
      'Elegí un apartamento',
      'Apartamento 2B · Disponible',
    ]);
    expect(labelOf(container, unidadSelect(container, 's1', 'apartamento'))).toBe('Apartamentos · 1 (0 ocupadas)');
    expect(writes(requests)).toEqual([
      {
        method: 'POST',
        path: '/api/sedes/s1/unidades',
        body: { tipo: 'apartamento', identificador: '2B' },
        auth: 'Bearer abc',
      },
    ]);
  });

  it('shows the backend message when the unit already exists', async () => {
    fakeApi({ conflict: 'Ya existe Apartamento 2A en esta sede' });
    const { container, getByRole, findByText } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(getByRole('button', { name: 'Nueva unidad en Hostal Mayelewoo' }));
    type(container, 'unidadTipo', 'apartamento');
    type(container, 'unidadIdentificador', '2a');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    expect(await findByText('Ya existe Apartamento 2A en esta sede')).toBeTruthy();
  });

  it('edits a unit keeping it picked; deactivating it clears the pick while inactive ones are hidden', async () => {
    const { requests } = fakeApi();
    const { container } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    elegir(container, 'u1');
    act('Acciones de Habitación 3', 'Editar Habitación 3');
    expect(container.querySelector('#unidadTipo').value).toBe('habitacion');
    expect(container.querySelector('#unidadIdentificador').value).toBe('3');
    type(container, 'unidadIdentificador', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(unidadRow(container, 'Habitación 4')).toBeTruthy());
    expect(unidadSelect(container, 's1', 'habitacion').value).toBe('u1');

    act('Acciones de Habitación 4', 'Desactivar Habitación 4');
    await waitFor(() => expect(optionTexts(unidadSelect(container, 's1', 'habitacion'))).not.toContain('Habitación 4 · Disponible'));
    expect(cards(container)[0].querySelector('[data-testid="unidad-elegida"]')).toBeNull();
    expect(unidadSelect(container, 's1', 'habitacion').value).toBe('');

    // Showing the inactive units again does not bring the pick back.
    fireEvent.click(container.querySelector('#mostrarInactivas'));
    expect(cards(container)[0].querySelector('[data-testid="unidad-elegida"]')).toBeNull();
    expect(unidadSelect(container, 's1', 'habitacion').value).toBe('');

    expect(writes(requests).map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'PATCH', path: '/api/unidades/u1', body: { tipo: 'habitacion', identificador: '4' } },
      { method: 'PATCH', path: '/api/unidades/u1', body: { activa: false } },
    ]);
  });

  it('changing the type of the picked unit moves the pick to the other select (SPEC 23)', async () => {
    fakeApi();
    const { container } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    elegir(container, 'u1');
    act('Acciones de Habitación 3', 'Editar Habitación 3');
    type(container, 'unidadTipo', 'apartamento');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(unidadRow(container, 'Apartamento 3')).toBeTruthy());
    expect(unidadSelect(container, 's1', 'habitacion').value).toBe('');
    expect(unidadSelect(container, 's1', 'apartamento').value).toBe('u1');
  });

  it('shows an error when the list cannot be loaded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'x' }), { status: 401 }));
    const { findByText } = renderPage();

    expect(await findByText('Tu sesión expiró. Iniciá sesión nuevamente.')).toBeTruthy();
  });
  describe('tenants', () => {
    it('the picked unit has a single «Acciones de {unidad}» menu with the actions that apply (SPEC 23)', async () => {
      fakeApi();
      const { container } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      fireEvent.click(container.querySelector('#mostrarInactivas'));

      elegir(container, 'u1');
      expect(within(unidadRow(container, 'Habitación 3')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
        'Acciones de Habitación 3',
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Acciones de Habitación 3' }));
      const libre = screen.getAllByRole('menuitem');
      expect(libre.map((item) => item.getAttribute('aria-label'))).toEqual([
        'Cargar inquilino en Habitación 3',
        'Editar Habitación 3',
        'Desactivar Habitación 3',
      ]);
      expect(screen.getAllByRole('separator').map((separator) => separator.nextElementSibling)).toEqual([libre[2]]);
      expect(libre[2].className).toContain('text-ink!');
      fireEvent.keyDown(libre[0], { key: 'Escape' });

      elegir(container, 'u3');
      fireEvent.click(screen.getByRole('button', { name: 'Acciones de Habitación 5' }));
      const items = screen.getAllByRole('menuitem');
      expect(items.map((item) => [item.getAttribute('aria-label'), item.textContent])).toEqual([
        ['Editar inquilino de Habitación 5', 'Editar inquilino'],
        ['Liberar Habitación 5', 'Liberar'],
        ['Editar Habitación 5', 'Editar'],
        ['Borrar inquilino de Habitación 5', 'Borrar inquilino'],
        ['Desactivar Habitación 5', 'Desactivar'],
      ]);
      // The destructive ones go last, after a divider, in the danger tone; Liberar is an everyday action.
      expect(items.map((item) => item.className.includes('text-ink!'))).toEqual([false, false, false, true, true]);
      expect(screen.getAllByRole('separator').map((separator) => separator.nextElementSibling)).toEqual([items[3]]);
      fireEvent.keyDown(items[0], { key: 'Escape' });

      elegir(container, 'u2', 'apartamento');
      expect(menuItems('Acciones de Apartamento 2A')).not.toContain('Cargar inquilino en Apartamento 2A');
    });

    it('creates a tenant after validating the form, with today as default move-in date; the unit stays picked', async () => {
      const { requests } = fakeApi();
      const { container, getByRole, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      elegir(container, 'u1');
      act('Acciones de Habitación 3', 'Cargar inquilino en Habitación 3');
      expect(getByText('Cargar inquilino', { selector: '#sedesModalTitle' })).toBeTruthy();
      expect(container.querySelector('#inquilinoFechaEntrada').value).toBe(TODAY);
      fireEvent.click(getByRole('button', { name: 'Guardar' }));
      expect(getByText('Ingresá el nombre')).toBeTruthy();
      expect(getByText('Ingresá el DNI')).toBeTruthy();
      expect(writes(requests)).toEqual([]);

      type(container, 'inquilinoNombre', ' Ana ');
      type(container, 'inquilinoApellido', 'Paz');
      type(container, 'inquilinoDni', '30.111.222');
      type(container, 'inquilinoEmail', 'ana@example.com');
      type(container, 'inquilinoEmail2', 'ANA@example.com');
      fireEvent.click(getByRole('button', { name: 'Guardar' }));
      expect(getByText('El segundo correo debe ser distinto del primero')).toBeTruthy();
      expect(writes(requests)).toEqual([]);

      type(container, 'inquilinoEmail2', '');
      type(container, 'inquilinoFechaEntrada', '2024-11-05');
      fireEvent.click(getByRole('button', { name: 'Guardar' }));

      await waitFor(() => expect(within(unidadRow(container, 'Habitación 3')).getByText('Ana Paz · DNI 30.111.222')).toBeTruthy());
      const habitaciones = unidadSelect(container, 's1', 'habitacion');
      expect(habitaciones.value).toBe('u1');
      expect(optionTexts(habitaciones)).toContain('Habitación 3 · Ana Paz');
      expect(labelOf(container, habitaciones)).toBe('Habitaciones · 2 (2 ocupadas)');
      expect(writes(requests)).toEqual([
        {
          method: 'POST',
          path: '/api/unidades/u1/inquilino',
          body: {
            nombre: 'Ana',
            apellido: 'Paz',
            dni: '30.111.222',
            email: 'ana@example.com',
            email2: '',
            fechaEntrada: '2024-11-05',
          },
          auth: 'Bearer abc',
        },
      ]);
      expect(dialog(container).className).not.toContain('show');
    });

    it('shows the backend message when the DNI is already in use', async () => {
      fakeApi({ conflict: 'Ya hay un inquilino vigente con ese DNI' });
      const { container, getByRole, findByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      elegir(container, 'u1');
      act('Acciones de Habitación 3', 'Cargar inquilino en Habitación 3');
      type(container, 'inquilinoNombre', 'Ana');
      type(container, 'inquilinoApellido', 'Paz');
      type(container, 'inquilinoDni', '12345678');
      type(container, 'inquilinoEmail', 'ana@example.com');
      fireEvent.click(getByRole('button', { name: 'Guardar' }));

      expect(await findByText('Ya hay un inquilino vigente con ese DNI')).toBeTruthy();
      expect(dialog(container).className).toContain('show');
    });

    it('edits a tenant with the current data prefilled', async () => {
      const { requests } = fakeApi();
      const { container, getByRole, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      elegir(container, 'u3');
      act('Acciones de Habitación 5', 'Editar inquilino de Habitación 5');
      expect(getByText('Editar inquilino', { selector: '#sedesModalTitle' })).toBeTruthy();
      expect(container.querySelector('#inquilinoNombre').value).toBe('Jennifer');
      expect(container.querySelector('#inquilinoDni').value).toBe('12.345.678');
      expect(container.querySelector('#inquilinoEmail2').value).toBe('');
      expect(container.querySelector('#inquilinoFechaEntrada').value).toBe('2025-03-01');
      type(container, 'inquilinoApellido', 'Martínez Paz');
      fireEvent.click(getByRole('button', { name: 'Guardar' }));

      await waitFor(() =>
        expect(within(unidadRow(container, 'Habitación 5')).getByText('Jennifer Martínez Paz · DNI 12.345.678')).toBeTruthy(),
      );
      expect(writes(requests)).toEqual([
        {
          method: 'PATCH',
          path: '/api/inquilinos/i1',
          body: {
            nombre: 'Jennifer',
            apellido: 'Martínez Paz',
            dni: '12.345.678',
            email: 'jennifer@example.com',
            email2: '',
            fechaEntrada: '2025-03-01',
          },
          auth: 'Bearer abc',
        },
      ]);
    });

    it('releases a unit on the chosen move-out date, today by default', async () => {
      const { requests } = fakeApi();
      const { container, getByRole, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      elegir(container, 'u3');
      act('Acciones de Habitación 5', 'Liberar Habitación 5');
      expect(getByText('Liberar unidad', { selector: '#sedesModalTitle' })).toBeTruthy();
      expect(container.querySelector('#fechaSalida').value).toBe(TODAY);
      type(container, 'fechaSalida', '2025-02-01');
      fireEvent.click(getByRole('button', { name: 'Liberar' }));
      expect(getByText('La fecha de salida no puede ser anterior a la de entrada')).toBeTruthy();
      expect(writes(requests)).toEqual([]);

      type(container, 'fechaSalida', '2026-12-01');
      fireEvent.click(getByRole('button', { name: 'Liberar' }));

      await waitFor(() => expect(within(unidadRow(container, 'Habitación 5')).getByText('Disponible')).toBeTruthy());
      expect(unidadSelect(container, 's1', 'habitacion').value).toBe('u3');
      expect(optionTexts(unidadSelect(container, 's1', 'habitacion'))).toContain('Habitación 5 · Disponible');
      expect(writes(requests)).toEqual([
        { method: 'POST', path: '/api/inquilinos/i1/liberar', body: { fechaSalida: '2026-12-01' }, auth: 'Bearer abc' },
      ]);
    });

    it('«Borrar» asks for confirmation; «Cancelar» keeps the tenant (SPEC 06)', async () => {
      const { requests } = fakeApi();
      const { container } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      const borrarDialog = container.querySelector('#borrarInquilinoModal');

      elegir(container, 'u3');
      act('Acciones de Habitación 5', 'Borrar inquilino de Habitación 5');
      expect(borrarDialog.className).toContain('show');
      expect(within(borrarDialog).getByText('Jennifer Martínez (DNI 12.345.678)')).toBeTruthy();
      fireEvent.click(within(borrarDialog).getByRole('button', { name: 'Cancelar' }));

      expect(borrarDialog.className).not.toContain('show');
      expect(within(unidadRow(container, 'Habitación 5')).getByText('Jennifer Martínez · DNI 12.345.678')).toBeTruthy();
      expect(writes(requests)).toEqual([]);
    });

    it('«Borrar definitivamente» deletes the confirmed tenant and the unit shows «Disponible» (SPEC 06)', async () => {
      const { requests } = fakeApi();
      const { container, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      const borrarDialog = container.querySelector('#borrarInquilinoModal');

      elegir(container, 'u3');
      act('Acciones de Habitación 5', 'Borrar inquilino de Habitación 5');
      fireEvent.click(within(borrarDialog).getByRole('button', { name: 'Borrar definitivamente' }));

      await waitFor(() => expect(within(unidadRow(container, 'Habitación 5')).getByText('Disponible')).toBeTruthy());
      expect(borrarDialog.className).not.toContain('show');
      expect(getByText('Inquilino borrado').dataset.tone).toBe('success');
      expect(menuItems('Acciones de Habitación 5')).toContain('Cargar inquilino en Habitación 5');
      expect(writes(requests)).toEqual([{ method: 'DELETE', path: '/api/inquilinos/i1', body: undefined, auth: 'Bearer abc' }]);
    });

    it('shows the backend message when deactivating an occupied unit', async () => {
      fakeApi({ conflict: 'La unidad tiene un inquilino; liberala antes de desactivarla' });
      const { container, findByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      elegir(container, 'u3');
      act('Acciones de Habitación 5', 'Desactivar Habitación 5');

      expect(await findByText('La unidad tiene un inquilino; liberala antes de desactivarla')).toBeTruthy();
    });
  });
});
