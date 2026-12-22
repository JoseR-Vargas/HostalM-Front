import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import AppPerfil from './AppPerfil';
import { PERFIL, TOKEN_KEY, currentPath, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const PENDING_TEXT = 'Tu registro está pendiente de confirmación por el hostal.';
const NO_STAY_TEXT = 'No tenés una estadía vigente.';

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
    await waitFor(() => expect(rows()).toHaveLength(8));
    expect(rows().slice(5)).toEqual([
      ['Unidad', 'Habitación 4'],
      ['Fecha de registro', '01/02/2026'],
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
      ['Estado', 'Sin estadía'],
    ]);
    expect(screen.queryByText(PENDING_TEXT)).toBeNull();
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
