import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import AppPerfil from './AppPerfil';
import { PERFIL, TOKEN_KEY, currentPath, fail, mockApi, ok, pdf, renderAt } from './tenantTestUtils';

const PENDING_TEXT = 'Tu registro está pendiente de confirmación por el hostal.';
const NO_STAY_TEXT = 'No tenés una estadía vigente.';
const SIN_CONTRATO_TEXT = 'El hostal todavía no cargó tu contrato.';
const OPEN_ERROR = 'No se pudo abrir el contrato.';
const CON_CONTRATO = {
  ...PERFIL,
  estado: 'confirmado',
  unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' },
  fechaVencimientoContrato: '2099-01-01',
  contrato: { tamano: 1572864, subidoEn: '2026-12-20T15:00:00.000Z' },
};
/** `YYYY-MM-DD` of the local day `days` from today. */
const inDays = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-CA');
};
const contratoSection = () => document.querySelector('[data-testid="contrato"]');

const renderPage = () => renderAt('/app/perfil', <AppPerfil />);

/** The read-only rows of the profile, as [label, value]. */
const rows = () =>
  [...document.querySelectorAll('[data-testid="perfil"] dt')].map((dt) => [dt.textContent, dt.nextElementSibling.textContent]);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AppPerfil', () => {
  it('without a session goes to /app/login and asks nothing to the API', () => {
    const requests = mockApi({});
    renderPage();
    expect(currentPath()).toBe('/app/login');
    expect(requests).toEqual([]);
  });

  it('shows a pending profile with the notice, read only', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(PERFIL) });
    renderPage();

    expect(await screen.findByText(PENDING_TEXT)).toBeTruthy();
    expect(rows()).toEqual([
      ['Nombre', 'Ana'],
      ['Apellido', 'Paz'],
      ['DNI', '30111222'],
      ['Correo electrónico', 'ana@example.com'],
      ['Sede', 'Hostal Mayelewoo'],
      ['Unidad', 'Sin unidad'],
      ['Fecha de registro', '15/03/2026'],
      ['Vencimiento del contrato', '—'],
      ['Estado', 'Pendiente'],
    ]);
    expect(screen.queryByText(NO_STAY_TEXT)).toBeNull();
    expect(document.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(requests).toEqual([{ method: 'GET', path: '/api/auth/inquilinos/me', body: undefined, auth: 'Bearer tok' }]);
  });

  it('shows the unit of a confirmed tenant, without notices', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({
      'GET /api/auth/inquilinos/me': ok({
        ...PERFIL,
        estado: 'confirmado',
        unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' },
        fechaEntrada: '2026-02-01',
      }),
    });
    renderPage();
    await waitFor(() => expect(rows()).toHaveLength(9));
    expect(rows().slice(5)).toEqual([
      ['Unidad', 'Habitación 4'],
      ['Fecha de registro', '01/02/2026'],
      ['Vencimiento del contrato', '—'],
      ['Estado', 'Confirmado'],
    ]);
    expect(screen.queryByText(PENDING_TEXT)).toBeNull();
    expect(screen.queryByText(NO_STAY_TEXT)).toBeNull();
  });

  it('a tenant without a current stay sees «No tenés una estadía vigente.»', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({
      'GET /api/auth/inquilinos/me': ok({ ...PERFIL, estado: 'sin_estadia', sede: null, unidad: null, fechaEntrada: null }),
    });
    renderPage();
    expect(await screen.findByText(NO_STAY_TEXT)).toBeTruthy();
    expect(rows().slice(4)).toEqual([
      ['Sede', 'Sin sede'],
      ['Unidad', 'Sin unidad'],
      ['Fecha de registro', '—'],
      ['Vencimiento del contrato', '—'],
      ['Estado', 'Sin estadía'],
    ]);
    expect(screen.queryByText(PENDING_TEXT)).toBeNull();
  });

  describe('contract (SPEC 17)', () => {
    const { createObjectURL, revokeObjectURL } = URL;
    beforeEach(() => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      URL.createObjectURL = vi.fn(() => 'blob:contrato');
      URL.revokeObjectURL = vi.fn();
    });
    afterEach(() => {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    });

    it('shows the expiry with its label when 30 days or less are left', async () => {
      mockApi({ 'GET /api/auth/inquilinos/me': ok({ ...CON_CONTRATO, fechaVencimientoContrato: inDays(30) }) });
      renderPage();
      await waitFor(() => expect(rows()).toHaveLength(9));
      expect(rows()[7]).toEqual(['Vencimiento del contrato', `${inDays(30).split('-').reverse().join('/')} · Vence en 30 días`]);
    });

    it('shows only the date of an expiry 31 days or more away', async () => {
      mockApi({ 'GET /api/auth/inquilinos/me': ok(CON_CONTRATO) });
      renderPage();
      await waitFor(() => expect(rows()).toHaveLength(9));
      expect(rows()[7]).toEqual(['Vencimiento del contrato', '01/01/2099']);
    });

    it('with a contract the «Contrato» section offers «Ver contrato» and «Descargar»', async () => {
      const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(CON_CONTRATO) });
      renderPage();
      await waitFor(() => expect(contratoSection()).not.toBeNull());
      expect(within(contratoSection()).getByRole('heading', { name: 'Contrato' })).toBeTruthy();
      expect(within(contratoSection()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Ver contrato', 'Descargar']);
      expect(screen.queryByText(SIN_CONTRATO_TEXT)).toBeNull();
      expect(requests).toHaveLength(1);
    });

    it('without a contract says «El hostal todavía no cargó tu contrato.»', async () => {
      mockApi({ 'GET /api/auth/inquilinos/me': ok({ ...PERFIL, fechaVencimientoContrato: null, contrato: null }) });
      renderPage();
      expect(await within(await screen.findByTestId('contrato')).findByText(SIN_CONTRATO_TEXT)).toBeTruthy();
      expect(within(contratoSection()).queryAllByRole('button')).toEqual([]);
    });

    it('«Ver contrato» opens a new tab inside the click and gives it the PDF fetched with the tenant token', async () => {
      const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(CON_CONTRATO), 'GET /api/auth/inquilinos/me/contrato': pdf() });
      const tab = { location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(tab);
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Ver contrato' }));

      expect(open).toHaveBeenCalledWith('', '_blank');
      await waitFor(() => expect(tab.location.href).toBe('blob:contrato'));
      expect(requests.at(-1)).toEqual({ method: 'GET', path: '/api/auth/inquilinos/me/contrato', body: undefined, auth: 'Bearer tok' });
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('«Ver contrato» says «No se pudo abrir el contrato.» when the tab cannot open', async () => {
      const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(CON_CONTRATO), 'GET /api/auth/inquilinos/me/contrato': pdf() });
      vi.spyOn(window, 'open').mockReturnValue(null);
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Ver contrato' }));

      expect((await within(contratoSection()).findByRole('alert')).textContent).toBe(OPEN_ERROR);
      expect(requests).toHaveLength(1);
      expect(within(contratoSection()).getByRole('button', { name: 'Descargar' })).toBeTruthy();
    });

    it('«Descargar» saves contrato-<dniNormalizado>.pdf', async () => {
      const requests = mockApi({
        'GET /api/auth/inquilinos/me': ok({ ...CON_CONTRATO, dni: '30.111.222' }),
        'GET /api/auth/inquilinos/me/contrato': pdf(),
      });
      const downloads = [];
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function save() {
        downloads.push([this.getAttribute('href'), this.getAttribute('download')]);
      });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Descargar' }));

      await waitFor(() => expect(downloads).toEqual([['blob:contrato', 'contrato-30111222.pdf']]));
      expect(requests.at(-1)).toMatchObject({ method: 'GET', path: '/api/auth/inquilinos/me/contrato', auth: 'Bearer tok' });
    });

    it('«Descargar» says «No se pudo abrir el contrato.» when the PDF does not arrive', async () => {
      mockApi({
        'GET /api/auth/inquilinos/me': ok(CON_CONTRATO),
        'GET /api/auth/inquilinos/me/contrato': fail('Todavía no hay contrato cargado', 404),
      });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Descargar' }));
      expect((await within(contratoSection()).findByRole('alert')).textContent).toBe(OPEN_ERROR);
      expect(currentPath()).toBe('/app/perfil');
    });
  });

  it('a 401 clears the session and goes to /app/login', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({ 'GET /api/auth/inquilinos/me': fail('Unauthorized', 401) });
    renderPage();
    await waitFor(() => expect(currentPath()).toBe('/app/login'));
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('any other error is shown and keeps the session', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({ 'GET /api/auth/inquilinos/me': fail('Error interno', 500) });
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toBe('Error interno');
    expect(currentPath()).toBe('/app/perfil');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('«Cerrar sesión» clears the session and goes back to /app', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    localStorage.setItem('mayelewoo_admin_token', 'admin');
    mockApi({ 'GET /api/auth/inquilinos/me': ok(PERFIL) });
    renderPage();
    await screen.findByText(PENDING_TEXT);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(currentPath()).toBe('/app');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem('mayelewoo_admin_token')).toBe('admin');
  });
});
