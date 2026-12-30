import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import Inquilinos from './Inquilinos';

// The bell polls other endpoints; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));

const TODAY = new Date().toLocaleDateString('en-CA');
/** `YYYY-MM-DD` of the local day `days` from today. */
const inDays = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-CA');
};
const ddmmyyyy = (fecha) => fecha.split('-').reverse().join('/');
const VENCIMIENTO_ERROR = 'El vencimiento del contrato debe ser posterior a la fecha de registro';
const JEN_VENCE = inDays(10);
const RESET_TEXT = 'Contraseña temporal: Ab3dE5gH7j. Copiala ahora; no se vuelve a mostrar.';

const INICIAL = { inicial: true, medicionAnterior: null, origen: 'inicial', fecha: null, yaCargoEsteMes: false };

/** In-memory stand-in for the admin API of SPEC 05; `requests` records every call. `anterior`: the chain state (SPEC 17). */
function fakeApi({ failWrites, failList, failDelete, failCarga, failCorreccion, anterior = INICIAL } = {}) {
  const db = {
    sedes: [
      { _id: 's1', nombre: 'Hostal Mayelewoo', direccion: 'Calle 1', principal: true, activa: true },
      { _id: 's2', nombre: 'Anexo', direccion: 'Calle 2', principal: false, activa: true },
      { _id: 's3', nombre: 'Viejo', direccion: 'Calle 3', principal: false, activa: false },
    ],
    unidades: [
      { _id: 'u1', sede: 's1', tipo: 'habitacion', identificador: '4', activa: true },
      { _id: 'u2', sede: 's1', tipo: 'apartamento', identificador: '2A', activa: true },
      { _id: 'u3', sede: 's1', tipo: 'habitacion', identificador: '5', activa: false },
      { _id: 'u9', sede: 's2', tipo: 'habitacion', identificador: '1', activa: true },
    ],
    inquilinos: [
      {
        _id: 'i1',
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        email: 'jen@example.com',
        email2: 'jen2@example.com',
        sede: 's1',
        unidad: 'u1',
        fechaEntrada: '2025-03-01T00:00:00.000Z',
        fechaVencimientoContrato: JEN_VENCE,
        contrato: { tamano: 1572864, subidoEn: '2026-12-20T15:00:00.000Z' },
        tieneCuenta: false,
      },
      {
        _id: 'i2',
        nombre: 'Ana',
        apellido: 'Paz',
        dni: '30111222',
        email: 'ana@example.com',
        email2: null,
        sede: 's1',
        unidad: null,
        fechaEntrada: '2026-03-15T00:00:00.000Z',
        fechaVencimientoContrato: null,
        contrato: null,
        tieneCuenta: true,
      },
      {
        _id: 'i3',
        nombre: 'Luis',
        apellido: 'Sosa',
        dni: '40111222',
        email: 'luis@example.com',
        sede: null,
        unidad: null,
        fechaEntrada: '2026-03-10T00:00:00.000Z',
        fechaVencimientoContrato: '2099-01-01',
        contrato: null,
        tieneCuenta: false,
      },
    ],
  };
  const requests = [];
  const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const ok = (data, status = 200) => reply({ success: true, message: 'ok', data }, status);
  const vigentes = () => db.inquilinos.filter((i) => !i.fechaSalida);
  const estado = (i) => (i.unidad ? 'confirmado' : 'pendiente');
  const populate = (i) => {
    const sede = db.sedes.find((s) => s._id === i.sede);
    const unidad = db.unidades.find((u) => u._id === i.unidad);
    return {
      ...i,
      estado: estado(i),
      sede: sede ? { _id: sede._id, nombre: sede.nombre } : null,
      unidad: unidad ? { _id: unidad._id, tipo: unidad.tipo, identificador: unidad.identificador } : null,
    };
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const { pathname, searchParams } = new URL(url);
    // The meter and voucher loads (SPEC 08) are multipart: their FormData is kept as it is.
    const body = init.body instanceof FormData ? init.body : init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method: init.method, path: pathname + (searchParams.size ? `?${searchParams}` : ''), body, auth: init.headers.Authorization });

    if (failWrites && init.method !== 'GET') return reply({ success: false, message: failWrites }, 409);
    if (init.method === 'POST' && (pathname === '/api/calculos-medidor' || pathname === '/api/vouchers')) {
      if (failCarga) return reply({ success: false, message: failCarga }, 409);
      // The backend calculates the consumption (SPEC 17).
      const data = pathname === '/api/calculos-medidor'
        ? { consumoCalculado: Number(body.get('medicionActual')) - Number(body.get('medicionAnterior')) }
        : undefined;
      return reply({ success: true, message: 'ok', data }, 201);
    }
    if (init.method === 'GET' && pathname === '/api/calculos-medidor/anterior') return ok(anterior);
    if (init.method === 'GET' && pathname === '/api/inquilinos') {
      if (failList) return reply({ success: false, message: failList }, 500);
      const filtro = searchParams.get('estado');
      return ok(vigentes().filter((i) => !filtro || estado(i) === filtro).map(populate));
    }
    if (init.method === 'GET' && pathname === '/api/sedes') {
      return ok(
        db.sedes.map((s) => ({
          ...s,
          unidades: db.unidades
            .filter((u) => u.sede === s._id)
            .map((u) => ({ ...u, inquilino: vigentes().find((i) => i.unidad === u._id) ?? null })),
        })),
      );
    }
    if (init.method === 'POST' && pathname === '/api/inquilinos') {
      const { sedeId, unidadId, ...rest } = body;
      const inquilino = {
        _id: `i${db.inquilinos.length + 1}`,
        ...rest,
        sede: sedeId,
        unidad: unidadId ?? null,
        fechaEntrada: `${body.fechaEntrada}T00:00:00.000Z`,
        tieneCuenta: false,
      };
      db.inquilinos.push(inquilino);
      return ok(populate(inquilino), 201);
    }
    let match = pathname.match(/^\/api\/inquilinos\/(\w+)\/liberar$/);
    if (init.method === 'POST' && match) {
      const inquilino = db.inquilinos.find((i) => i._id === match[1]);
      inquilino.fechaSalida = body.fechaSalida;
      return ok(inquilino);
    }
    match = pathname.match(/^\/api\/inquilinos\/(\w+)\/contrato$/);
    if (match) {
      // The contract of the stay (SPEC 17).
      const inquilino = db.inquilinos.find((i) => i._id === match[1]);
      if (init.method === 'PUT') {
        inquilino.contrato = { tamano: body.get('contrato').size, subidoEn: '2026-12-23T15:00:00.000Z' };
        return ok({ contrato: inquilino.contrato });
      }
      if (init.method === 'DELETE') {
        inquilino.contrato = null;
        return reply({ success: true });
      }
    }
    match = pathname.match(/^\/api\/inquilinos\/(\w+)\/lectura-anterior$/);
    if (init.method === 'PATCH' && match) {
      if (failCorreccion) return reply({ success: false, message: failCorreccion }, 409);
      return ok({ lecturaCorregida: { ...body, fecha: '2026-12-20T14:03:00.000Z' } });
    }
    match = pathname.match(/^\/api\/inquilinos\/(\w+)\/reset-password$/);
    if (init.method === 'POST' && match) return ok({ passwordTemporal: 'Ab3dE5gH7j' });
    match = pathname.match(/^\/api\/inquilinos\/(\w+)$/);
    if (init.method === 'DELETE' && match) {
      if (failDelete) return reply({ success: false, message: failDelete }, 409);
      db.inquilinos = db.inquilinos.filter((i) => i._id !== match[1]);
      return reply({ success: true, message: 'Inquilino borrado', data: { estadiasBorradas: 1, cuentaBorrada: true } });
    }
    if (init.method === 'PATCH' && match) {
      const inquilino = db.inquilinos.find((i) => i._id === match[1]);
      const { sedeId, unidadId, ...rest } = body;
      const entrada = body.fechaEntrada ?? inquilino.fechaEntrada.slice(0, 10);
      if (body.fechaVencimientoContrato && body.fechaVencimientoContrato <= entrada) {
        return reply({ success: false, message: VENCIMIENTO_ERROR }, 400);
      }
      Object.assign(inquilino, rest);
      if (body.fechaEntrada) inquilino.fechaEntrada = `${body.fechaEntrada}T00:00:00.000Z`;
      if (sedeId) inquilino.sede = sedeId;
      if (unidadId) inquilino.unidad = unidadId;
      return ok(populate(inquilino));
    }
    return reply({ message: 'not found' }, 404);
  });
  return { db, requests };
}

const renderPage = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/admin/inquilinos']}>
        <Inquilinos />
      </MemoryRouter>
    </AuthProvider>,
  );

const writes = (requests) => requests.filter((r) => r.method !== 'GET');
const listCalls = (requests) => requests.filter((r) => r.method === 'GET' && r.path.startsWith('/api/inquilinos')).map((r) => r.path);
const row = (name) => screen.getByText(name).closest('tr');
const cells = (name) => [...row(name).querySelectorAll('td')].slice(0, -1).map((td) => td.textContent);
const names = () => [...document.querySelectorAll('#inquilinosTable tbody tr')].map((tr) => tr.querySelector('td').textContent);
const dialog = () => document.querySelector('#inquilinosModal');
const type = (id, value) => fireEvent.change(document.querySelector(`#${id}`), { target: { value } });
const options = (id) => [...document.querySelector(`#${id}`).options].map((o) => [o.value, o.textContent]);
const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Guardar' }));
const loaded = () => waitFor(() => expect(names().length).toBeGreaterThan(0));
/** Opens the ⋯ menu of a row (SPEC 21). */
const openActions = (name) => fireEvent.click(within(row(name)).getByRole('button', { name: `Acciones de ${name}` }));
/** Row action (SPEC 21): opens the ⋯ menu of the tenant and chooses the item with that accessible name. */
const chooseAction = (name, action) => {
  openActions(name);
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
};
/** Texts of the items of a row's ⋯ menu; closes it again. */
const menuItems = (name) => {
  openActions(name);
  const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
  fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });
  return items;
};

beforeEach(() => sessionStorage.setItem('mayelewoo_admin_token', 'abc'));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Inquilinos', () => {
  it('has the «Inquilinos» link in the admin navbar, marked as the current page', () => {
    fakeApi();
    const { container } = renderPage();
    const current = [...container.querySelectorAll('nav.nav-menu a[aria-current="page"]')];
    expect(current.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Inquilinos', '/admin/inquilinos']]);
  });

  it('lists the current tenants with sede, unit, date, state and account, with the admin token', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();

    expect([...document.querySelectorAll('#inquilinosTable th')].map((th) => th.textContent)).toEqual([
      'Nombre',
      'DNI',
      'Correo',
      'Sede',
      'Unidad',
      'Fecha de registro',
      'Vencimiento del contrato',
      'Estado',
      'Cuenta',
      'Acciones',
    ]);
    expect(cells('Jennifer Martínez')).toEqual([
      'Jennifer Martínez',
      '12.345.678',
      'jen@example.com',
      'Hostal Mayelewoo',
      'Habitación 4',
      '01/03/2025',
      `${ddmmyyyy(JEN_VENCE)} · Vence en 10 días`,
      'Confirmado',
      'Sin cuenta',
    ]);
    expect(cells('Ana Paz')).toEqual([
      'Ana Paz',
      '30111222',
      'ana@example.com',
      'Hostal Mayelewoo',
      'Sin unidad',
      '15/03/2026',
      '—',
      'Pendiente',
      'Tiene cuenta',
    ]);
    expect(cells('Luis Sosa').slice(3, 5)).toEqual(['Sin sede', 'Sin unidad']);
    expect(cells('Luis Sosa')[6]).toBe('01/01/2099');
    expect(requests.find((r) => r.path === '/api/inquilinos')).toMatchObject({ method: 'GET', auth: 'Bearer abc' });
  });

  it('each row has a single «Acciones de {nombre}» menu button and no other action button (SPEC 21)', async () => {
    fakeApi();
    renderPage();
    await loaded();
    for (const name of ['Jennifer Martínez', 'Ana Paz', 'Luis Sosa']) {
      const buttons = within(row(name)).getAllByRole('button');
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([`Acciones de ${name}`]);
      expect(buttons[0].getAttribute('aria-haspopup')).toBe('menu');
    }
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows each action only where it applies, in the menu of the row (SPEC 21)', async () => {
    fakeApi();
    renderPage();
    await loaded();
    // Confirmed, without account: the load actions, no reset.
    expect(menuItems('Jennifer Martínez')).toEqual([
      'Editar',
      'Contrato',
      'Cargar medición',
      'Cargar voucher',
      'Corregir lectura anterior',
      'Borrar',
    ]);
    // Pending, with account: assign/discard and reset, no load actions.
    expect(menuItems('Ana Paz')).toEqual(['Editar', 'Contrato', 'Asignar unidad', 'Descartar', 'Resetear contraseña', 'Borrar']);
    // Pending, without account.
    expect(menuItems('Luis Sosa')).toEqual(['Editar', 'Contrato', 'Asignar unidad', 'Descartar', 'Borrar']);
  });

  it('keeps the accessible name of each action and puts «Borrar» last, after a divider, in `ink` (SPEC 21)', async () => {
    fakeApi();
    renderPage();
    await loaded();
    openActions('Ana Paz');
    expect(screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Editar Ana Paz',
      'Contrato de Ana Paz',
      'Asignar unidad a Ana Paz',
      'Descartar Ana Paz',
      'Resetear contraseña de Ana Paz',
      'Borrar Ana Paz',
    ]);
    const borrar = screen.getByRole('menuitem', { name: 'Borrar Ana Paz' });
    expect(screen.getAllByRole('separator').map((s) => s.nextElementSibling)).toEqual([borrar]);
    expect(borrar.className.split(' ')).toContain('text-ink!');
    expect(screen.getByRole('menu').parentElement).toBe(document.body);
  });

  it('filters by «Pendientes», «Confirmados» and «Todos»', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    const filtro = (label) => screen.getByRole('button', { name: label });
    expect(filtro('Todos').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(filtro('Pendientes'));
    await waitFor(() => expect(names()).toEqual(['Ana Paz', 'Luis Sosa']));
    expect(filtro('Pendientes').getAttribute('aria-pressed')).toBe('true');
    expect(filtro('Todos').getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(filtro('Confirmados'));
    await waitFor(() => expect(names()).toEqual(['Jennifer Martínez']));

    fireEvent.click(filtro('Todos'));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(listCalls(requests)).toEqual([
      '/api/inquilinos',
      '/api/inquilinos?estado=pendiente',
      '/api/inquilinos?estado=confirmado',
      '/api/inquilinos',
    ]);
  });

  it('says so when there are no tenants for the filter', async () => {
    const { db } = fakeApi();
    db.inquilinos.length = 0;
    renderPage();
    expect(await screen.findByText('No hay inquilinos para mostrar')).toBeTruthy();
    expect(document.querySelector('#inquilinosTable')).toBeNull();
  });

  it('shows the error when the list does not load', async () => {
    fakeApi({ failList: 'Error interno' });
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toBe('Error interno');
  });

  it('«Agregar inquilino» without a unit creates a pending tenant, with today as the date', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar inquilino' }));

    expect(within(dialog()).getByText('Agregar inquilino', { selector: '#inquilinosModalTitle' })).toBeTruthy();
    expect(document.querySelector('#inquilinoFechaEntrada').value).toBe(TODAY);
    expect(screen.getByLabelText('Fecha de registro')).toBe(document.querySelector('#inquilinoFechaEntrada'));
    expect(options('inquilinoSede')).toEqual([
      ['', 'Elegí la sede'],
      ['s1', 'Hostal Mayelewoo'],
      ['s2', 'Anexo'],
    ]);
    type('inquilinoNombre', ' Pedro ');
    type('inquilinoApellido', 'Gómez');
    type('inquilinoDni', '35.000.111');
    type('inquilinoEmail', 'pedro@example.com');
    type('inquilinoSede', 's1');
    save();

    await waitFor(() => expect(names()).toContain('Pedro Gómez'));
    expect(cells('Pedro Gómez').slice(4, 8)).toEqual(['Sin unidad', TODAY.split('-').reverse().join('/'), '—', 'Pendiente']);
    expect(writes(requests)).toEqual([
      {
        method: 'POST',
        path: '/api/inquilinos',
        body: {
          nombre: 'Pedro',
          apellido: 'Gómez',
          dni: '35.000.111',
          email: 'pedro@example.com',
          email2: '',
          sedeId: 's1',
          fechaEntrada: TODAY,
        },
        auth: 'Bearer abc',
      },
    ]);
    expect(dialog().classList.contains('show')).toBe(false);
    expect(document.querySelector('#inquilinoVencimientoContrato')).toBeNull();
  });

  it('«Agregar inquilino» with a unit offers only the free active units of the sede and creates it confirmed', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar inquilino' }));
    expect(document.querySelector('#inquilinoUnidad').disabled).toBe(true);

    type('inquilinoSede', 's1');
    expect(options('inquilinoUnidad')).toEqual([
      ['', 'Sin unidad'],
      ['u2', 'Apartamento 2A'],
    ]);
    type('inquilinoUnidad', 'u2');
    type('inquilinoSede', 's2');
    expect(document.querySelector('#inquilinoUnidad').value).toBe('');
    expect(options('inquilinoUnidad')).toEqual([
      ['', 'Sin unidad'],
      ['u9', 'Habitación 1'],
    ]);
    type('inquilinoSede', 's1');
    type('inquilinoUnidad', 'u2');
    type('inquilinoNombre', 'Pedro');
    type('inquilinoApellido', 'Gómez');
    type('inquilinoDni', '35000111');
    type('inquilinoEmail', 'pedro@example.com');
    type('inquilinoFechaEntrada', '2026-02-01');
    save();

    await waitFor(() => expect(names()).toContain('Pedro Gómez'));
    expect(cells('Pedro Gómez').slice(4, 8)).toEqual(['Apartamento 2A', '01/02/2026', '—', 'Confirmado']);
    expect(writes(requests)[0].body).toMatchObject({ sedeId: 's1', unidadId: 'u2', fechaEntrada: '2026-02-01' });
  });

  it('checks the form before sending', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar inquilino' }));
    type('inquilinoFechaEntrada', '');
    save();
    for (const message of ['Ingresá el nombre', 'Ingresá el apellido', 'Ingresá el DNI', 'Ingresá un correo válido', 'Elegí la sede', 'Ingresá la fecha de registro']) {
      expect(within(dialog()).getByText(message, { selector: '.error-message' })).toBeTruthy();
    }
    expect(writes(requests)).toEqual([]);
  });

  it('«Editar» a confirmed tenant changes the date and keeps its sede and unit', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');

    expect(within(dialog()).getByText('Editar inquilino', { selector: '#inquilinosModalTitle' })).toBeTruthy();
    expect(document.querySelector('#inquilinoEmail2').value).toBe('jen2@example.com');
    expect(document.querySelector('#inquilinoFechaEntrada').value).toBe('2025-03-01');
    expect(document.querySelector('#inquilinoSede').value).toBe('s1');
    expect(document.querySelector('#inquilinoUnidad').value).toBe('u1');
    type('inquilinoFechaEntrada', '2025-02-20');
    save();

    await waitFor(() => expect(cells('Jennifer Martínez')[5]).toBe('20/02/2025'));
    expect(writes(requests)).toEqual([
      {
        method: 'PATCH',
        path: '/api/inquilinos/i1',
        body: {
          nombre: 'Jennifer',
          apellido: 'Martínez',
          dni: '12.345.678',
          email: 'jen@example.com',
          email2: 'jen2@example.com',
          fechaEntrada: '2025-02-20',
          fechaVencimientoContrato: JEN_VENCE,
          sedeId: 's1',
          unidadId: 'u1',
        },
        auth: 'Bearer abc',
      },
    ]);
  });

  describe('«Editar» moves a confirmed tenant (SPEC 25)', () => {
    it('to another free unit of its sede: offers its own unit and the free active ones', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');

      expect(document.querySelector('#inquilinoSede').disabled).toBe(false);
      expect(document.querySelector('#inquilinoUnidad').disabled).toBe(false);
      expect(within(dialog()).getByText('Unidad')).toBeTruthy();
      expect(within(dialog()).getByText('Un inquilino confirmado siempre tiene unidad.')).toBeTruthy();
      expect(options('inquilinoUnidad')).toEqual([
        ['', 'Elegí la unidad'],
        ['u1', 'Habitación 4'],
        ['u2', 'Apartamento 2A'],
      ]);
      type('inquilinoUnidad', 'u2');
      save();

      await waitFor(() => expect(cells('Jennifer Martínez')[4]).toBe('Apartamento 2A'));
      expect(writes(requests)[0]).toMatchObject({
        method: 'PATCH',
        path: '/api/inquilinos/i1',
        body: { sedeId: 's1', unidadId: 'u2' },
      });
      expect(cells('Jennifer Martínez')[7]).toBe('Confirmado');
    });

    it('to a unit of another sede', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');

      type('inquilinoSede', 's2');
      expect(document.querySelector('#inquilinoUnidad').value).toBe('');
      expect(options('inquilinoUnidad')).toEqual([
        ['', 'Elegí la unidad'],
        ['u9', 'Habitación 1'],
      ]);
      type('inquilinoUnidad', 'u9');
      save();

      await waitFor(() => expect(cells('Jennifer Martínez')[3]).toBe('Anexo'));
      expect(cells('Jennifer Martínez')[4]).toBe('Habitación 1');
      expect(writes(requests)[0].body).toMatchObject({ sedeId: 's2', unidadId: 'u9' });
    });

    it('asks for the unit when none is chosen and sends nothing', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');

      type('inquilinoSede', 's2');
      save();

      expect(within(dialog()).getByText('Elegí la unidad', { selector: '.error-message' })).toBeTruthy();
      expect(writes(requests)).toEqual([]);
    });
  });

  it('«Editar» shows «Vencimiento del contrato» next to «Fecha de registro» and saves a new expiry (SPEC 17)', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');

    const field = screen.getByLabelText('Vencimiento del contrato (opcional)');
    expect(field).toBe(document.querySelector('#inquilinoVencimientoContrato'));
    expect(field.type).toBe('date');
    expect(field.value).toBe(JEN_VENCE);
    expect(field.closest('.form-group').previousElementSibling.querySelector('label').textContent).toBe('Fecha de registro');
    type('inquilinoVencimientoContrato', inDays(40));
    save();

    await waitFor(() => expect(cells('Jennifer Martínez')[6]).toBe(ddmmyyyy(inDays(40))));
    expect(writes(requests)[0]).toMatchObject({
      method: 'PATCH',
      path: '/api/inquilinos/i1',
      body: { fechaEntrada: '2025-03-01', fechaVencimientoContrato: inDays(40) },
    });
    expect(dialog().classList.contains('show')).toBe(false);
  });

  it('«Editar» with «Vencimiento del contrato» empty sends null and the row shows «—» (SPEC 17)', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');
    type('inquilinoVencimientoContrato', '');
    save();

    await waitFor(() => expect(cells('Jennifer Martínez')[6]).toBe('—'));
    expect(writes(requests)[0].body.fechaVencimientoContrato).toBeNull();
  });

  it('«Editar» shows the backend expiry error under the field and keeps the modal open (SPEC 17)', async () => {
    const { db, requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Jennifer Martínez', 'Editar Jennifer Martínez');
    type('inquilinoVencimientoContrato', '2025-03-01');
    save();

    const message = await within(dialog()).findByText(VENCIMIENTO_ERROR, { selector: '.error-message' });
    expect(message.closest('.form-group').querySelector('input').id).toBe('inquilinoVencimientoContrato');
    expect(within(dialog()).queryByRole('alert')).toBeNull();
    expect(dialog().classList.contains('show')).toBe(true);
    expect(writes(requests)).toHaveLength(1);
    expect(db.inquilinos[0].fechaVencimientoContrato).toBe(JEN_VENCE);
    expect(cells('Jennifer Martínez')[6]).toBe(`${ddmmyyyy(JEN_VENCE)} · Vence en 10 días`);
  });

  it('«Editar» a pending tenant can change its sede', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Ana Paz', 'Editar Ana Paz');
    expect(document.querySelector('#inquilinoSede').disabled).toBe(false);
    type('inquilinoSede', 's2');
    save();

    await waitFor(() => expect(cells('Ana Paz')[3]).toBe('Anexo'));
    expect(writes(requests)[0]).toMatchObject({
      method: 'PATCH',
      path: '/api/inquilinos/i2',
      body: { nombre: 'Ana', email2: '', fechaEntrada: '2026-03-15', fechaVencimientoContrato: null, sedeId: 's2' },
    });
    expect(writes(requests)[0].body).not.toHaveProperty('unidadId');
  });

  it('shows the backend message in the modal and keeps it open', async () => {
    fakeApi({ failWrites: 'El inquilino ya tiene unidad' });
    renderPage();
    await loaded();
    chooseAction('Ana Paz', 'Editar Ana Paz');
    save();
    expect((await within(dialog()).findByRole('alert')).textContent).toBe('El inquilino ya tiene unidad');
    expect(dialog().classList.contains('show')).toBe(true);
  });

  it('«Asignar unidad» offers the free active units of its sede and confirms the tenant', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Ana Paz', 'Asignar unidad a Ana Paz');

    expect(within(dialog()).getByText('Asignar unidad', { selector: '#inquilinosModalTitle' })).toBeTruthy();
    expect(options('asignarUnidad')).toEqual([
      ['', 'Elegí la unidad'],
      ['u2', 'Apartamento 2A'],
    ]);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Asignar' }));
    expect(within(dialog()).getByText('Elegí la unidad', { selector: '.error-message' })).toBeTruthy();
    expect(writes(requests)).toEqual([]);

    type('asignarUnidad', 'u2');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Asignar' }));

    await waitFor(() => expect(cells('Ana Paz').slice(4, 8)).toEqual(['Apartamento 2A', '15/03/2026', '—', 'Confirmado']));
    expect(writes(requests)).toEqual([{ method: 'PATCH', path: '/api/inquilinos/i2', body: { unidadId: 'u2' }, auth: 'Bearer abc' }]);
  });

  it('«Asignar unidad» says so when the sede has no free unit', async () => {
    fakeApi();
    renderPage();
    await loaded();
    chooseAction('Luis Sosa', 'Asignar unidad a Luis Sosa');
    expect(within(dialog()).getByText('No hay unidades libres en su sede.')).toBeTruthy();
  });

  it('«Descartar» closes the pending stay with today and removes it from the list', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Ana Paz', 'Descartar Ana Paz');
    expect(within(dialog()).getByText('Descartar inquilino', { selector: '#inquilinosModalTitle' })).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Descartar' }));

    await waitFor(() => expect(names()).toEqual(['Jennifer Martínez', 'Luis Sosa']));
    expect(writes(requests)).toEqual([
      { method: 'POST', path: '/api/inquilinos/i2/liberar', body: { fechaSalida: TODAY }, auth: 'Bearer abc' },
    ]);
  });

  it('«Resetear contraseña» shows the temporary password once', async () => {
    const { requests } = fakeApi();
    renderPage();
    await loaded();
    chooseAction('Ana Paz', 'Resetear contraseña de Ana Paz');
    expect(within(dialog()).getByText('Resetear contraseña', { selector: '#inquilinosModalTitle' })).toBeTruthy();
    expect(writes(requests)).toEqual([]);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Resetear' }));

    expect(await within(dialog()).findByText(RESET_TEXT)).toBeTruthy();
    expect(writes(requests)).toEqual([
      { method: 'POST', path: '/api/inquilinos/i2/reset-password', body: undefined, auth: 'Bearer abc' },
    ]);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByText(RESET_TEXT)).toBeNull();

    chooseAction('Ana Paz', 'Resetear contraseña de Ana Paz');
    expect(screen.queryByText(RESET_TEXT)).toBeNull();
  });

  describe('«Contrato» (SPEC 17)', () => {
    const contratoDialog = () => document.querySelector('#contratoModal');

    it('«Contrato» opens the modal of the stay with its current contract', async () => {
      fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Contrato de Jennifer Martínez');

      expect(contratoDialog().classList.contains('show')).toBe(true);
      expect(within(contratoDialog()).getByText('Contrato de Jennifer Martínez', { selector: '#contratoModalTitle' })).toBeTruthy();
      expect(within(contratoDialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
    });

    it('uploading a PDF refreshes the list and the modal shows it', async () => {
      const { db, requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Ana Paz', 'Contrato de Ana Paz');
      expect(within(contratoDialog()).getByText('Todavía no cargaste el contrato.')).toBeTruthy();
      const pdf = new File(['%PDF-1.4'], 'contrato.pdf', { type: 'application/pdf' });
      fireEvent.change(contratoDialog().querySelector('input[type="file"]'), { target: { files: [pdf] } });

      expect(await within(contratoDialog()).findByText('Subido el 23/12/2026 · 0,0 MB')).toBeTruthy();
      await waitFor(() => expect(listCalls(requests)).toEqual(['/api/inquilinos', '/api/inquilinos']));
      expect(writes(requests).map((r) => [r.method, r.path, r.auth])).toEqual([['PUT', '/api/inquilinos/i2/contrato', 'Bearer abc']]);
      expect(db.inquilinos[1].contrato).toEqual({ tamano: 8, subidoEn: '2026-12-23T15:00:00.000Z' });
    });
  });

  describe('«Borrar» (SPEC 06)', () => {
    const borrarDialog = () => document.querySelector('#borrarInquilinoModal');

    it('opens the confirmation with name and DNI; «Cancelar» keeps the tenant', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Ana Paz', 'Borrar Ana Paz');

      expect(borrarDialog().classList.contains('show')).toBe(true);
      expect(within(borrarDialog()).getByText('Ana Paz (DNI 30111222)')).toBeTruthy();
      fireEvent.click(within(borrarDialog()).getByRole('button', { name: 'Cancelar' }));

      expect(borrarDialog().classList.contains('show')).toBe(false);
      expect(names()).toEqual(['Jennifer Martínez', 'Ana Paz', 'Luis Sosa']);
      expect(writes(requests)).toEqual([]);
    });

    it('«Borrar definitivamente» deletes a pending tenant, removes it from the list and says so', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Ana Paz', 'Borrar Ana Paz');
      fireEvent.click(within(borrarDialog()).getByRole('button', { name: 'Borrar definitivamente' }));

      await waitFor(() => expect(names()).toEqual(['Jennifer Martínez', 'Luis Sosa']));
      expect(borrarDialog().classList.contains('show')).toBe(false);
      expect(screen.getByText('Inquilino borrado').dataset.tone).toBe('success');
      expect(writes(requests)).toEqual([{ method: 'DELETE', path: '/api/inquilinos/i2', body: undefined, auth: 'Bearer abc' }]);
    });

    it('deletes a confirmed tenant too', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Borrar Jennifer Martínez');
      fireEvent.click(within(borrarDialog()).getByRole('button', { name: 'Borrar definitivamente' }));

      await waitFor(() => expect(names()).toEqual(['Ana Paz', 'Luis Sosa']));
      expect(writes(requests).map((r) => [r.method, r.path])).toEqual([['DELETE', '/api/inquilinos/i1']]);
    });

    it('shows the API message in the modal and keeps the tenant in the list', async () => {
      fakeApi({ failDelete: 'La estadía ya terminó' });
      renderPage();
      await loaded();
      chooseAction('Ana Paz', 'Borrar Ana Paz');
      fireEvent.click(within(borrarDialog()).getByRole('button', { name: 'Borrar definitivamente' }));

      expect((await within(borrarDialog()).findByRole('alert')).textContent).toBe('La estadía ya terminó');
      expect(borrarDialog().classList.contains('show')).toBe(true);
      expect(names()).toEqual(['Jennifer Martínez', 'Ana Paz', 'Luis Sosa']);
      expect(screen.queryByText('Inquilino borrado')).toBeNull();
    });
  });

  describe('loads for a confirmed tenant (SPEC 08)', () => {
    const cargaDialog = () => document.querySelector('#cargaModal');
    const png = (name) => new File(['x'], name, { type: 'image/png' });
    const identityValues = () => [...within(cargaDialog()).getByTestId('carga-identity').querySelectorAll('dd')].map((dd) => dd.textContent);

    it('a pending tenant has no load actions in its menu; a confirmed one has both', async () => {
      fakeApi();
      renderPage();
      await loaded();
      expect(menuItems('Ana Paz').filter((item) => item.startsWith('Cargar'))).toEqual([]);
      expect(menuItems('Luis Sosa').filter((item) => item.startsWith('Cargar'))).toEqual([]);
      expect(menuItems('Jennifer Martínez').filter((item) => item.startsWith('Cargar'))).toEqual(['Cargar medición', 'Cargar voucher']);
    });

    it('«Cargar medición» opens the form with the tenant fixed and sends it with the admin token and `inquilinoId`', async () => {
      const { requests } = fakeApi();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Cargar medición de Jennifer Martínez');

      expect(cargaDialog().classList.contains('show')).toBe(true);
      expect(within(cargaDialog()).getByText('Cargar medición', { selector: '#cargaModalTitle' })).toBeTruthy();
      expect(within(cargaDialog()).getByText('Jennifer Martínez · Habitación 4')).toBeTruthy();
      await waitFor(() => expect(document.querySelector('#calculatorForm')).toBeTruthy());
      expect(identityValues()).toEqual(['Jennifer', 'Martínez', '12.345.678', 'jen@example.com', '4']);

      fireEvent.change(document.querySelector('#medicionAnterior'), { target: { value: '100.0' } });
      fireEvent.change(document.querySelector('#medicionActual'), { target: { value: '110,5' } });
      fireEvent.change(document.querySelector('#fotoAnterior'), { target: { files: [png('ant.png')] } });
      fireEvent.change(document.querySelector('#fotoActual'), { target: { files: [png('act.png')] } });
      fireEvent.submit(document.querySelector('#calculatorForm'));

      await waitFor(() => expect(document.querySelector('#resultModal').classList.contains('show')).toBe(true));
      const [carga] = writes(requests);
      expect([carga.method, carga.path, carga.auth]).toEqual(['POST', '/api/calculos-medidor', 'Bearer abc']);
      expect(carga.body.get('inquilinoId')).toBe('i1');
      expect(carga.body.has('consumoCalculado')).toBe(false);
      expect(requests.find((r) => r.path.startsWith('/api/calculos-medidor/anterior'))).toEqual({
        method: 'GET',
        path: '/api/calculos-medidor/anterior?inquilinoId=i1',
        body: undefined,
        auth: 'Bearer abc',
      });
      expect(document.querySelector('#modalAmount').textContent).toBe('10.5 kWh');
    });

    it('«Cargar medición» for a tenant that already has this month\'s reading shows the notice (SPEC 17)', async () => {
      fakeApi({ anterior: { inicial: false, medicionAnterior: 2.45, origen: 'previa', fecha: '2026-12-20T14:03:00.000Z', yaCargoEsteMes: true } });
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Cargar medición de Jennifer Martínez');
      expect((await within(cargaDialog()).findByTestId('medicion-notice')).textContent).toBe('Este inquilino ya tiene la medición de este mes.');
      expect(cargaDialog().querySelector('#calculatorForm')).toBeNull();
    });

    it('«Cargar voucher» sends with the admin token and `inquilinoId`, and shows a backend rejection', async () => {
      const { requests } = fakeApi({ failCarga: 'La estadía ya terminó' });
      Element.prototype.scrollIntoView = vi.fn();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Cargar voucher de Jennifer Martínez');

      expect(within(cargaDialog()).getByText('Cargar voucher', { selector: '#cargaModalTitle' })).toBeTruthy();
      expect(within(cargaDialog()).getByText('Jennifer Martínez · Habitación 4')).toBeTruthy();
      expect(identityValues()).toEqual(['Jennifer', 'Martínez', '12.345.678', 'jen@example.com', '4']);

      fireEvent.change(document.querySelector('#ref4'), { target: { value: '1234' } });
      fireEvent.change(document.querySelector('#monto'), { target: { value: '50.000' } });
      await waitFor(() => expect(document.querySelector('[data-hs-file-upload]').dataset.ready).toBe('true'));
      fireEvent.change(document.querySelector('.dz-hidden-input'), { target: { files: [png('a.png')] } });
      fireEvent.submit(document.querySelector('#voucherForm'));

      await waitFor(() => expect(document.querySelector('.voucher-banner')?.textContent).toBe('La estadía ya terminó'));
      const [carga] = writes(requests);
      expect([carga.method, carga.path, carga.auth]).toEqual(['POST', '/api/vouchers', 'Bearer abc']);
      expect(carga.body.get('inquilinoId')).toBe('i1');
      expect(carga.body.get('hab')).toBe('4');
    });

    it('closing the modal sends nothing and leaves the list as it was', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      chooseAction('Jennifer Martínez', 'Cargar medición de Jennifer Martínez');
      fireEvent.click(cargaDialog().querySelector('.carga-close'));
      expect(cargaDialog().classList.contains('show')).toBe(false);
      expect(writes(requests)).toEqual([]);
      expect(names()).toEqual(['Jennifer Martínez', 'Ana Paz', 'Luis Sosa']);
    });
  });

  describe('«Corregir lectura anterior» (SPEC 17)', () => {
    const corregir = () => chooseAction('Jennifer Martínez', 'Corregir lectura anterior de Jennifer Martínez');
    const fieldError = (id) => document.querySelector(`#${id}`).closest('.form-group').querySelector('.error-message')?.textContent;

    it('only a confirmed tenant has it', async () => {
      fakeApi();
      renderPage();
      await loaded();
      expect(menuItems('Ana Paz')).not.toContain('Corregir lectura anterior');
      expect(menuItems('Luis Sosa')).not.toContain('Corregir lectura anterior');
      expect(menuItems('Jennifer Martínez')).toContain('Corregir lectura anterior');
    });

    it('opens the modal with the tenant and unit, «Lectura anterior *», «Motivo *» and «Guardar»', async () => {
      fakeApi();
      renderPage();
      await loaded();
      corregir();
      expect(dialog().classList.contains('show')).toBe(true);
      expect(within(dialog()).getByText('Corregir lectura anterior', { selector: '#inquilinosModalTitle' })).toBeTruthy();
      expect(within(dialog()).getByText('Jennifer Martínez · Habitación 4')).toBeTruthy();
      expect(within(dialog()).getByLabelText('Lectura anterior *').value).toBe('');
      expect(within(dialog()).getByLabelText('Motivo *').value).toBe('');
      expect(within(dialog()).getByRole('button', { name: 'Guardar' })).toBeTruthy();
    });

    it('checks the reading and the reason before sending', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      corregir();
      save();
      expect(fieldError('correccionValor')).toBe('Ingresá una lectura válida');
      expect(fieldError('correccionMotivo')).toBe('Escribí el motivo de la corrección');
      expect(writes(requests)).toEqual([]);
    });

    it('sends the correction, closes the modal and says which reading the next load uses', async () => {
      const { requests } = fakeApi();
      renderPage();
      await loaded();
      corregir();
      type('correccionValor', '2,45');
      type('correccionMotivo', '  Lectura mal cargada ');
      save();

      expect((await screen.findByText('La próxima medición va a usar 2.45 como anterior.')).dataset.tone).toBe('success');
      expect(dialog().classList.contains('show')).toBe(false);
      expect(writes(requests)).toEqual([
        { method: 'PATCH', path: '/api/inquilinos/i1/lectura-anterior', body: { valor: 2.45, motivo: 'Lectura mal cargada' }, auth: 'Bearer abc' },
      ]);
    });

    it('shows the backend message in the modal and keeps it open', async () => {
      fakeApi({ failCorreccion: 'La estadía ya terminó' });
      renderPage();
      await loaded();
      corregir();
      type('correccionValor', '2.45');
      type('correccionMotivo', 'Lectura mal cargada');
      save();
      expect((await within(dialog()).findByRole('alert')).textContent).toBe('La estadía ya terminó');
      expect(dialog().classList.contains('show')).toBe(true);
      expect(screen.queryByText(/La próxima medición/)).toBeNull();
    });
  });
});
