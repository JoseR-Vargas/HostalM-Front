import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import AppHome from './AppHome';
import { PERFIL, PERFIL_CONFIRMADO, TOKEN_KEY, fail, mockApi, ok, pdf, renderAt } from './tenantTestUtils';

// pdf.js needs a real canvas and a worker (the viewer has its own tests): a one-page document stands in for it.
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/assets/pdf.worker.min.mjs' }));

const NO_SESSION_TEXT = 'Iniciá sesión para cargar tus mediciones y vouchers.';
const SESSION_TEXT = 'Elegí qué querés cargar.';
const PENDING_TEXT =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';
const NO_STAY_TEXT = 'No tenés una estadía vigente.';
const PERFIL_ROUTE = 'GET /api/auth/inquilinos/me';
const CARGAS_ROUTE = 'GET /api/auth/inquilinos/me/cargas';

// `me/cargas` sends each reading with only `_id` and `fechaRegistro` (SPEC 18).
const medicion = (day) => ({
  _id: `m${day}`,
  fechaRegistro: `2026-12-${String(day).padStart(2, '0')}T14:03:00.000Z`,
});
const voucher = (day, overrides = {}) => ({
  _id: `v${day}`,
  timestamp: `2026-12-${String(day).padStart(2, '0')}T13:00:00.000Z`,
  monto: 15000.5,
  ref4: '1234',
  estado: 'pendiente',
  ...overrides,
});

// `me/cargas` sends each receipt with only `_id`, `periodo` and `enviadoEn` (SPEC 19).
const recibo = (id, periodo, day) => ({ _id: id, periodo, enviadoEn: `2026-12-${String(day).padStart(2, '0')}T18:00:00.000Z` });

const ALL_HEADINGS = ['Mis mediciones', 'Mis vouchers', 'Mis recibos de alquiler', 'Mis recibos de servicios'];

function jwt(payload) {
  const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

const renderPage = () => renderAt('/app', <AppHome />);
const signIn = (token = 'tok') => localStorage.setItem(TOKEN_KEY, token);

const subtitle = () => screen.getByRole('heading', { name: 'Hostal Mayelewoo', level: 2 }).nextElementSibling.textContent;
const sectionLinks = () =>
  [...(screen.queryByRole('navigation', { name: 'Secciones para inquilinos' })?.querySelectorAll('a') ?? [])].map((a) => [
    a.querySelector('span').textContent,
    a.getAttribute('href'),
  ]);
const accountLinks = () =>
  [...screen.getByRole('navigation', { name: 'Cuenta del inquilino' }).querySelectorAll('a')].map((a) => [
    a.textContent,
    a.getAttribute('href'),
  ]);
const historyRows = (title) =>
  [...screen.getByRole('heading', { name: title, level: 3 }).parentElement.querySelectorAll('li')].map((li) => li.textContent);
const historyHeadings = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  getDocument.mockReset();
  getDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({
        getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => ({ promise: Promise.resolve() }),
      }),
    }),
    destroy: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The no-session view: register / sign in only, no cards, no history. */
function expectNoSessionView() {
  expect(subtitle()).toBe(NO_SESSION_TEXT);
  expect(accountLinks()).toEqual([
    ['Registrarme como inquilino', '/app/registro'],
    ['Iniciar sesión', '/app/login'],
  ]);
  expect(sectionLinks()).toEqual([]);
  expect(historyHeadings()).toEqual([]);
  expect(screen.queryByTestId('carga-notice')).toBeNull();
}

describe('AppHome without a session', () => {
  it('offers only to register and to sign in, without the Medidores and Vouchers cards', () => {
    const requests = mockApi({});
    renderPage();
    expect(screen.getByRole('heading', { name: 'Hostal Mayelewoo', level: 2 })).toBeTruthy();
    expectNoSessionView();
    expect(requests).toEqual([]);
  });

  it('an expired tenant token is dropped and shows the no-session view', () => {
    const requests = mockApi({});
    signIn(jwt({ sub: 'u1', role: 'inquilino', exp: Date.now() / 1000 - 1 }));
    renderPage();
    expectNoSessionView();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(requests).toEqual([]);
  });

  it('an admin session is not a tenant session', () => {
    const requests = mockApi({});
    sessionStorage.setItem('mayelewoo_admin_token', 'admin');
    localStorage.setItem('mayelewoo_admin_token', 'admin');
    renderPage();
    expectNoSessionView();
    expect(requests).toEqual([]);
  });
});

describe('AppHome with a confirmed tenant', () => {
  it('shows the cards, «Mi perfil» and the latest readings and vouchers', async () => {
    signIn();
    const requests = mockApi({
      [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO),
      [CARGAS_ROUTE]: ok({
        mediciones: [medicion(20), medicion(5)],
        vouchers: [voucher(21), voucher(3, { monto: 20000, ref4: '0042', estado: 'aprobado' })],
      }),
    });
    const { container } = renderPage();

    expect(await screen.findByText('20/12/2026')).toBeTruthy();
    expect(subtitle()).toBe(SESSION_TEXT);
    expect(sectionLinks()).toEqual([
      ['Medidores', '/app/medidores'],
      ['Vouchers', '/app/vouchers'],
    ]);
    expect(accountLinks()).toEqual([['Mi perfil', '/app/perfil']]);
    expect(historyHeadings()).toEqual(ALL_HEADINGS);
    expect(historyRows('Mis mediciones')).toEqual(['20/12/2026', '05/12/2026']);
    expect(historyRows('Mis vouchers')).toEqual([
      '21/12/2026 · $ 15.000,50 · •••• 1234 · Pendiente',
      '03/12/2026 · $ 20.000 · •••• 0042 · Aprobado',
    ]);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(screen.queryByTestId('carga-notice')).toBeNull();
    expect(requests).toEqual([
      { method: 'GET', path: '/api/auth/inquilinos/me', body: undefined, auth: 'Bearer tok' },
      { method: 'GET', path: '/api/auth/inquilinos/me/cargas', body: undefined, auth: 'Bearer tok' },
    ]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('shows at most 10 readings and 10 vouchers, in the order they come (newest first)', async () => {
    signIn();
    const days = Array.from({ length: 12 }, (_, index) => 28 - index);
    mockApi({
      [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO),
      [CARGAS_ROUTE]: ok({ mediciones: days.map((day) => medicion(day)), vouchers: days.map((day) => voucher(day)) }),
    });
    renderPage();

    await screen.findByText('28/12/2026');
    const mediciones = historyRows('Mis mediciones');
    const vouchers = historyRows('Mis vouchers');
    expect(mediciones).toHaveLength(10);
    expect(vouchers).toHaveLength(10);
    expect(mediciones).toEqual(days.slice(0, 10).map((day) => `${day}/12/2026`));
    expect(vouchers.map((row) => row.slice(0, 10))).toEqual(days.slice(0, 10).map((day) => `${day}/12/2026`));
  });

  it('without loads shows the empty texts', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: ok({ mediciones: [], vouchers: [] }) });
    renderPage();

    expect(await screen.findByText('Todavía no cargaste mediciones.')).toBeTruthy();
    expect(screen.getByText('Todavía no cargaste vouchers.')).toBeTruthy();
    // An older backend without the receipt lists: both receipt cards show their empty text (SPEC 19).
    expect(screen.getByText('Todavía no tenés recibos de alquiler.')).toBeTruthy();
    expect(screen.getByText('Todavía no tenés recibos de servicios.')).toBeTruthy();
    expect(historyHeadings()).toEqual(ALL_HEADINGS);
    expect(historyRows('Mis mediciones')).toEqual([]);
    expect(historyRows('Mis vouchers')).toEqual([]);
    expect(sectionLinks()).toHaveLength(2);
  });

  it('when the history cannot be read shows «No se pudo cargar tu historial.» and keeps the cards', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: fail('Error interno', 500) });
    renderPage();

    expect(await screen.findByText('No se pudo cargar tu historial.')).toBeTruthy();
    expect(screen.queryByText('Todavía no cargaste mediciones.')).toBeNull();
    expect(sectionLinks()).toHaveLength(2);
    expect(accountLinks()).toEqual([['Mi perfil', '/app/perfil']]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('a 401 from the history drops the token and shows the no-session view', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: fail('Unauthorized', 401) });
    renderPage();

    await waitFor(() => expect(localStorage.getItem(TOKEN_KEY)).toBeNull());
    expectNoSessionView();
  });

  it('has no link to the admin area', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: ok({ mediciones: [], vouchers: [] }) });
    const { container } = renderPage();
    await screen.findByText('Todavía no cargaste vouchers.');
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs.some((href) => /^\/admin|dashboard|sedes/.test(href))).toBe(false);
  });
});

describe('AppHome receipts of a confirmed tenant (SPEC 19)', () => {
  const RECIBO_ROUTE = 'GET /api/auth/inquilinos/me/recibos/r2/archivo';
  const cargas = (overrides = {}) => ({
    mediciones: [],
    vouchers: [],
    recibosAlquiler: [recibo('r2', 'Diciembre 2026', 24), recibo('r1', 'Noviembre 2026', 3)],
    recibosServicios: [recibo('s1', 'Diciembre 2026', 20)],
    ...overrides,
  });
  const rowButton = (title, name) =>
    [...screen.getByRole('heading', { name: title, level: 3 }).parentElement.querySelectorAll('button')].find(
      (button) => button.textContent === name,
    );
  const viewer = () => screen.queryByRole('dialog', { name: 'Diciembre 2026 · 24/12/2026' });

  it('shows «Mis recibos de alquiler» and «Mis recibos de servicios» as separate cards below «Mis vouchers»', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: ok(cargas()) });
    const { container } = renderPage();

    expect(await screen.findByText('Noviembre 2026 · 03/12/2026')).toBeTruthy();
    expect(historyHeadings()).toEqual(ALL_HEADINGS);
    expect(historyRows('Mis recibos de alquiler')).toEqual(['Diciembre 2026 · 24/12/2026', 'Noviembre 2026 · 03/12/2026']);
    expect(historyRows('Mis recibos de servicios')).toEqual(['Diciembre 2026 · 20/12/2026']);
    expect(rowButton('Mis recibos de alquiler', 'Diciembre 2026 · 24/12/2026').type).toBe('button');
    expect(container.querySelectorAll('a[href*="recibos"], iframe')).toHaveLength(0);
    expect(viewer()).toBeNull();
  });

  it('shows the empty texts when there are no receipts', async () => {
    signIn();
    mockApi({
      [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO),
      [CARGAS_ROUTE]: ok(cargas({ recibosAlquiler: [], recibosServicios: [] })),
    });
    renderPage();

    expect(await screen.findByText('Todavía no tenés recibos de alquiler.')).toBeTruthy();
    expect(screen.getByText('Todavía no tenés recibos de servicios.')).toBeTruthy();
    expect(historyRows('Mis recibos de alquiler')).toEqual([]);
    expect(historyRows('Mis recibos de servicios')).toEqual([]);
  });

  it('shows at most 10 receipts of each kind, in the order they come', async () => {
    signIn();
    const list = (prefix) => Array.from({ length: 12 }, (_, index) => recibo(`${prefix}${index}`, `Mes ${index}`, 28 - index));
    mockApi({
      [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO),
      [CARGAS_ROUTE]: ok(cargas({ recibosAlquiler: list('a'), recibosServicios: list('s') })),
    });
    renderPage();

    await screen.findAllByText('Mes 0 · 28/12/2026');
    expect(historyRows('Mis recibos de alquiler')).toEqual(list('a').slice(0, 10).map((r, i) => `Mes ${i} · ${28 - i}/12/2026`));
    expect(historyRows('Mis recibos de servicios')).toHaveLength(10);
  });

  it('tapping a receipt fetches its PDF with the tenant token and opens it in the viewer', async () => {
    signIn();
    const requests = mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: ok(cargas()), [RECIBO_ROUTE]: pdf() });
    renderPage();
    await screen.findByText('Diciembre 2026 · 24/12/2026');

    fireEvent.click(rowButton('Mis recibos de alquiler', 'Diciembre 2026 · 24/12/2026'));

    expect(viewer()).toBeTruthy();
    expect(screen.getByText('Cargando recibo…')).toBeTruthy();
    await waitFor(() => expect(viewer().querySelectorAll('canvas')).toHaveLength(1));
    expect(screen.queryByText('Cargando recibo…')).toBeNull();
    expect(requests.at(-1)).toEqual({
      method: 'GET',
      path: '/api/auth/inquilinos/me/recibos/r2/archivo',
      body: undefined,
      auth: 'Bearer tok',
    });
    expect(new TextDecoder().decode(getDocument.mock.calls[0][0].data)).toBe('%PDF-1.4');
    expect(viewer().querySelectorAll('a, iframe, embed, object')).toHaveLength(0);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar' })));
    expect(viewer()).toBeNull();
    expect(historyRows('Mis recibos de alquiler')).toHaveLength(2);
  });

  it('shows «No se pudo abrir el recibo.» when the PDF cannot be fetched, and keeps the session', async () => {
    signIn();
    mockApi({
      [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO),
      [CARGAS_ROUTE]: ok(cargas()),
      [RECIBO_ROUTE]: fail('Recibo no encontrado', 404),
    });
    renderPage();
    await screen.findByText('Diciembre 2026 · 24/12/2026');

    fireEvent.click(rowButton('Mis recibos de alquiler', 'Diciembre 2026 · 24/12/2026'));

    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo abrir el recibo.');
    expect(viewer().querySelectorAll('canvas')).toHaveLength(0);
    expect(getDocument).not.toHaveBeenCalled();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('a 401 while opening a receipt drops the token and shows the no-session view', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: ok(PERFIL_CONFIRMADO), [CARGAS_ROUTE]: ok(cargas()), [RECIBO_ROUTE]: fail('Unauthorized', 401) });
    renderPage();
    await screen.findByText('Diciembre 2026 · 24/12/2026');

    fireEvent.click(rowButton('Mis recibos de alquiler', 'Diciembre 2026 · 24/12/2026'));

    await waitFor(() => expect(localStorage.getItem(TOKEN_KEY)).toBeNull());
    expectNoSessionView();
    expect(viewer()).toBeNull();
  });
});

describe('AppHome with a tenant that cannot load', () => {
  it.each([
    ['pending', PERFIL, PENDING_TEXT],
    ['confirmed without a unit', { ...PERFIL_CONFIRMADO, unidad: null }, PENDING_TEXT],
    ['without a current stay', { ...PERFIL, estado: 'sin_estadia', sede: null }, NO_STAY_TEXT],
  ])('%s: shows the SPEC 08 notice and «Mi perfil», without cards or history', async (_, perfil, notice) => {
    signIn();
    const requests = mockApi({ [PERFIL_ROUTE]: ok(perfil) });
    renderPage();

    expect((await screen.findByTestId('carga-notice')).textContent).toBe(notice);
    expect(subtitle()).toBe(SESSION_TEXT);
    expect(accountLinks()).toEqual([['Mi perfil', '/app/perfil']]);
    expect(sectionLinks()).toEqual([]);
    expect(historyHeadings()).toEqual([]);
    expect(requests.map((request) => request.path)).toEqual(['/api/auth/inquilinos/me']);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('a 401 from the profile drops the token and shows the no-session view without reading the history', async () => {
    signIn();
    const requests = mockApi({ [PERFIL_ROUTE]: fail('Unauthorized', 401) });
    renderPage();

    await waitFor(() => expect(localStorage.getItem(TOKEN_KEY)).toBeNull());
    expectNoSessionView();
    expect(requests.map((request) => request.path)).toEqual(['/api/auth/inquilinos/me']);
  });

  it('another profile error shows its message and keeps «Mi perfil»', async () => {
    signIn();
    mockApi({ [PERFIL_ROUTE]: fail('Error interno', 500) });
    renderPage();

    expect((await screen.findByRole('alert')).textContent).toBe('Error interno');
    expect(accountLinks()).toEqual([['Mi perfil', '/app/perfil']]);
    expect(sectionLinks()).toEqual([]);
    expect(historyHeadings()).toEqual([]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });
});
