import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import AppRegistroGoogle from './AppRegistroGoogle';
import { PERFIL, SEDES, TOKEN_KEY, currentPath, currentSearch, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const GOOGLE = { registroToken: 'reg', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' };
const STORAGE_KEY = 'mayelewoo_registro_google';

const renderPage = (state, search) => renderAt('/app/registro/google', <AppRegistroGoogle />, { state, search });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Terminar registro' }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AppRegistroGoogle', () => {
  it('shows «Completá tu perfil» with the Google name and surname filled in', async () => {
    mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage(GOOGLE);
    expect(screen.getByRole('heading', { name: 'Completá tu perfil' })).toBeTruthy();
    expect(screen.getByLabelText('Nombre').value).toBe('Ana');
    expect(screen.getByLabelText('Apellido').value).toBe('Paz');
    expect(screen.getByLabelText('DNI').value).toBe('');
    expect(screen.getByText('ana@gmail.com')).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
  });

  it('finishes the registration, saves the session and opens /app/perfil', async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(GOOGLE));
    const requests = mockApi({
      'GET /api/sedes/opciones': ok(SEDES),
      'POST /api/auth/inquilinos/registro/google': ok({ access_token: 'tok', perfil: PERFIL }, 201),
    });
    renderPage(GOOGLE);
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Paz Gómez ' } });
    fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30111222' } });
    submit();

    await waitFor(() => expect(currentPath()).toBe('/app/perfil'));
    expect(requests.filter((r) => r.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: '/api/auth/inquilinos/registro/google',
        body: { registroToken: 'reg', nombre: 'Ana', apellido: 'Paz Gómez', dni: '30111222', sedeId: 's1' },
        auth: undefined,
      },
    ]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('after a reload takes the Google data from sessionStorage', () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(GOOGLE));
    mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage(undefined);
    expect(currentPath()).toBe('/app/registro/google');
    expect(screen.getByLabelText('Nombre').value).toBe('Ana');
  });

  it('without Google data goes to /app/registro', () => {
    const requests = mockApi({});
    renderPage(undefined);
    expect(currentPath()).toBe('/app/registro');
    expect(requests).toEqual([]);
  });

  it('checks the DNI before sending', async () => {
    const requests = mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage(GOOGLE);
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    submit();
    expect(screen.getByText('Ingresá el DNI')).toBeTruthy();
    expect(requests.filter((r) => r.method === 'POST')).toEqual([]);
  });

  it('shows the expired registration message and stays', async () => {
    mockApi({
      'GET /api/sedes/opciones': ok(SEDES),
      'POST /api/auth/inquilinos/registro/google': fail('El registro con Google venció; volvé a intentarlo', 401),
    });
    renderPage(GOOGLE);
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30111222' } });
    submit();

    expect((await screen.findByRole('alert')).textContent).toBe('El registro con Google venció; volvé a intentarlo');
    expect(currentPath()).toBe('/app/registro/google');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  describe('?volver= (SPEC 08)', () => {
    it('after «Completá tu perfil» goes back to the form that was opened', async () => {
      mockApi({
        'GET /api/sedes/opciones': ok(SEDES),
        'POST /api/auth/inquilinos/registro/google': ok({ access_token: 'tok', perfil: PERFIL }, 201),
      });
      renderPage(GOOGLE, '?volver=%2Fapp%2Fvouchers');
      await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
      fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30111222' } });
      submit();
      await waitFor(() => expect(currentPath()).toBe('/app/vouchers'));
      expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
    });

    it('an outside return path ends at /app/perfil', async () => {
      mockApi({
        'GET /api/sedes/opciones': ok(SEDES),
        'POST /api/auth/inquilinos/registro/google': ok({ access_token: 'tok', perfil: PERFIL }, 201),
      });
      renderPage(GOOGLE, '?volver=https://otro.sitio');
      await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
      fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30111222' } });
      submit();
      await waitFor(() => expect(currentPath()).toBe('/app/perfil'));
    });

    it('without Google data goes to /app/registro keeping the return path', () => {
      mockApi({});
      renderPage(undefined, '?volver=%2Fapp%2Fmedidores');
      expect(currentPath()).toBe('/app/registro');
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fmedidores');
    });
  });
});
