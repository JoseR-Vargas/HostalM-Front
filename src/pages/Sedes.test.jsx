import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
const unidadRow = (container, label) => within(cards(container)[0]).getByText(label).closest('li');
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
      'Comprobantes',
      'Servicios',
      'Medidor',
      'Alquiler',
      'Calcular Pago',
      'Sedes',
      'Inquilinos',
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
    expect(within(unidadRow(container, 'Habitación 3')).getByText('Disponible')).toBeTruthy();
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
      'Acciones de Hostal Mayelewoo',
      'Nueva unidad en Hostal Mayelewoo',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Acciones de Hostal Mayelewoo' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Editar Hostal Mayelewoo',
      'Desactivar Hostal Mayelewoo',
    ]);
    const desactivar = screen.getByRole('menuitem', { name: 'Desactivar Hostal Mayelewoo' });
    expect(desactivar.className).toContain('text-ink!');
    expect(desactivar.previousElementSibling?.getAttribute('role')).not.toBe('menuitem');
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
  describe('tenants', () => {
    it('offers «Cargar inquilino» only in free active units of active sedes, and edit/release in occupied ones', async () => {
      fakeApi();
      const { container } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      fireEvent.click(container.querySelector('#mostrarInactivas'));

      const libre = unidadRow(container, 'Habitación 3');
      expect(within(libre).getByRole('button', { name: 'Cargar inquilino en Habitación 3' })).toBeTruthy();
      const ocupada = unidadRow(container, 'Habitación 5');
      expect(within(ocupada).queryByRole('button', { name: /Cargar inquilino/ })).toBeNull();
      expect(within(ocupada).getByRole('button', { name: 'Editar inquilino de Habitación 5' })).toBeTruthy();
      expect(within(ocupada).getByRole('button', { name: 'Liberar Habitación 5' })).toBeTruthy();
      expect(within(ocupada).getByRole('button', { name: 'Borrar inquilino de Habitación 5' }).textContent).toBe('Borrar');
      expect(within(libre).queryByRole('button', { name: /^Borrar/ })).toBeNull();
      const inactiva = unidadRow(container, 'Apartamento 2A');
      expect(within(inactiva).queryByRole('button', { name: /Cargar inquilino/ })).toBeNull();
    });

    it('creates a tenant after validating the form, with today as default move-in date', async () => {
      const { requests } = fakeApi();
      const { container, getByRole, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      fireEvent.click(getByRole('button', { name: 'Cargar inquilino en Habitación 3' }));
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

      fireEvent.click(getByRole('button', { name: 'Cargar inquilino en Habitación 3' }));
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

      fireEvent.click(getByRole('button', { name: 'Editar inquilino de Habitación 5' }));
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

      fireEvent.click(getByRole('button', { name: 'Liberar Habitación 5' }));
      expect(getByText('Liberar unidad', { selector: '#sedesModalTitle' })).toBeTruthy();
      expect(container.querySelector('#fechaSalida').value).toBe(TODAY);
      type(container, 'fechaSalida', '2025-02-01');
      fireEvent.click(getByRole('button', { name: 'Liberar' }));
      expect(getByText('La fecha de salida no puede ser anterior a la de entrada')).toBeTruthy();
      expect(writes(requests)).toEqual([]);

      type(container, 'fechaSalida', '2026-12-01');
      fireEvent.click(getByRole('button', { name: 'Liberar' }));

      await waitFor(() => expect(within(unidadRow(container, 'Habitación 5')).getByText('Disponible')).toBeTruthy());
      expect(writes(requests)).toEqual([
        { method: 'POST', path: '/api/inquilinos/i1/liberar', body: { fechaSalida: '2026-12-01' }, auth: 'Bearer abc' },
      ]);
    });

    it('«Borrar» asks for confirmation; «Cancelar» keeps the tenant (SPEC 06)', async () => {
      const { requests } = fakeApi();
      const { container, getByRole } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      const borrarDialog = container.querySelector('#borrarInquilinoModal');

      fireEvent.click(getByRole('button', { name: 'Borrar inquilino de Habitación 5' }));
      expect(borrarDialog.className).toContain('show');
      expect(within(borrarDialog).getByText('Jennifer Martínez (DNI 12.345.678)')).toBeTruthy();
      fireEvent.click(within(borrarDialog).getByRole('button', { name: 'Cancelar' }));

      expect(borrarDialog.className).not.toContain('show');
      expect(within(unidadRow(container, 'Habitación 5')).getByText('Jennifer Martínez · DNI 12.345.678')).toBeTruthy();
      expect(writes(requests)).toEqual([]);
    });

    it('«Borrar definitivamente» deletes the confirmed tenant and the unit shows «Disponible» (SPEC 06)', async () => {
      const { requests } = fakeApi();
      const { container, getByRole, getByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));
      const borrarDialog = container.querySelector('#borrarInquilinoModal');

      fireEvent.click(getByRole('button', { name: 'Borrar inquilino de Habitación 5' }));
      fireEvent.click(within(borrarDialog).getByRole('button', { name: 'Borrar definitivamente' }));

      await waitFor(() => expect(within(unidadRow(container, 'Habitación 5')).getByText('Disponible')).toBeTruthy());
      expect(borrarDialog.className).not.toContain('show');
      expect(getByText('Inquilino borrado').dataset.tone).toBe('success');
      expect(within(unidadRow(container, 'Habitación 5')).getByRole('button', { name: 'Cargar inquilino en Habitación 5' })).toBeTruthy();
      expect(writes(requests)).toEqual([{ method: 'DELETE', path: '/api/inquilinos/i1', body: undefined, auth: 'Bearer abc' }]);
    });

    it('shows the backend message when deactivating an occupied unit', async () => {
      fakeApi({ conflict: 'La unidad tiene un inquilino; liberala antes de desactivarla' });
      const { container, getByRole, findByText } = renderPage();
      await waitFor(() => expect(cards(container)).toHaveLength(1));

      fireEvent.click(getByRole('button', { name: 'Desactivar Habitación 5' }));

      expect(await findByText('La unidad tiene un inquilino; liberala antes de desactivarla')).toBeTruthy();
    });
  });
});
