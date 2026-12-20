import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import Sedes from './Sedes';

// The bell polls other endpoints; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));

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
    ],
  };
  const requests = [];
  const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const ok = (data, status = 200) => reply({ success: true, data }, status);

  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method: init.method, path, body, auth: init.headers.Authorization });

    if (conflict && init.method !== 'GET') return reply({ success: false, message: conflict }, 409);
    if (init.method === 'GET' && path === '/api/sedes') {
      return ok(db.sedes.map((s) => ({ ...s, unidades: db.unidades.filter((u) => u.sede === s._id) })));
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
    match = path.match(/^\/api\/(sedes|unidades)\/(\w+)$/);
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

beforeEach(() => sessionStorage.setItem('mayelewoo_admin_token', 'abc'));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Sedes', () => {
  it('shows every admin section in the navbar, Sedes last', () => {
    fakeApi();
    const { container } = renderPage();
    expect([...container.querySelectorAll('nav.nav-menu a')].map((a) => a.textContent)).toEqual([
      'Comprobantes',
      'Servicios',
      'Medidor',
      'Alquiler',
      'Calcular Pago',
      'Sedes',
    ]);
  });

  it('lists active sedes with their address, marks and active units, with the token', async () => {
    const { requests } = fakeApi();
    const { container, getByText } = renderPage();

    await waitFor(() => expect(cards(container)).toHaveLength(1));
    const card = cardOf(container, 'Hostal Mayelewoo');
    expect(within(card).getByText('Calle 1')).toBeTruthy();
    expect(within(card).getByText('Principal')).toBeTruthy();
    expect(within(card).getByText('Habitación 3')).toBeTruthy();
    expect(within(card).queryByText('Apartamento 2A')).toBeNull();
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
    expect(within(viejo).getByText('Inactiva')).toBeTruthy();
    expect(within(viejo).queryByRole('button', { name: /Nueva unidad/ })).toBeNull();
    const unidad = within(cardOf(container, 'Hostal Mayelewoo')).getByText('Apartamento 2A').closest('li');
    expect(within(unidad).getByText('Inactiva')).toBeTruthy();
    expect(within(unidad).getByRole('button', { name: 'Reactivar Apartamento 2A' })).toBeTruthy();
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

    fireEvent.click(getByRole('button', { name: 'Editar Hostal Mayelewoo' }));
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

  it('deactivates and reactivates a sede without deleting it', async () => {
    const { requests } = fakeApi();
    const { container, getByRole } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));
    fireEvent.click(container.querySelector('#mostrarInactivas'));

    fireEvent.click(getByRole('button', { name: 'Desactivar Hostal Mayelewoo' }));
    await waitFor(() => expect(getByRole('button', { name: 'Reactivar Hostal Mayelewoo' })).toBeTruthy());
    fireEvent.click(getByRole('button', { name: 'Reactivar Hostal Mayelewoo' }));
    await waitFor(() => expect(getByRole('button', { name: 'Desactivar Hostal Mayelewoo' })).toBeTruthy());

    expect(writes(requests).map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'PATCH', path: '/api/sedes/s1', body: { activa: false } },
      { method: 'PATCH', path: '/api/sedes/s1', body: { activa: true } },
    ]);
  });

  it('creates a unit in an active sede', async () => {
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

    await waitFor(() => expect(within(cards(container)[0]).getByText('Apartamento 2B')).toBeTruthy());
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

  it('edits and deactivates a unit', async () => {
    const { requests } = fakeApi();
    const { container, getByRole } = renderPage();
    await waitFor(() => expect(cards(container)).toHaveLength(1));

    fireEvent.click(getByRole('button', { name: 'Editar Habitación 3' }));
    expect(container.querySelector('#unidadTipo').value).toBe('habitacion');
    expect(container.querySelector('#unidadIdentificador').value).toBe('3');
    type(container, 'unidadIdentificador', '4');
    fireEvent.click(getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(getByRole('button', { name: 'Desactivar Habitación 4' })).toBeTruthy());

    fireEvent.click(getByRole('button', { name: 'Desactivar Habitación 4' }));
    await waitFor(() => expect(within(cards(container)[0]).queryByText('Habitación 4')).toBeNull());

    expect(writes(requests).map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: 'PATCH', path: '/api/unidades/u1', body: { tipo: 'habitacion', identificador: '4' } },
      { method: 'PATCH', path: '/api/unidades/u1', body: { activa: false } },
    ]);
  });

  it('shows an error when the list cannot be loaded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'x' }), { status: 401 }));
    const { findByText } = renderPage();

    expect(await findByText('Tu sesión expiró. Iniciá sesión nuevamente.')).toBeTruthy();
  });
});
