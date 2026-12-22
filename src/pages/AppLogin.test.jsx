import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import AppLogin from './AppLogin';
import { PERFIL, TOKEN_KEY, currentPath, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const renderPage = () => renderAt('/app/login', <AppLogin />);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('AppLogin', () => {
  it('shows the form, the link to register and no Google button without a client id', () => {
    const requests = mockApi({});
    const { container } = renderPage();
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(screen.getByLabelText('Correo electrónico')).toBeTruthy();
    expect(screen.getByLabelText('Contraseña').getAttribute('type')).toBe('password');
    expect(screen.getByRole('link', { name: 'Registrarme como inquilino' }).getAttribute('href')).toBe('/app/registro');
    expect(container.querySelector('[data-testid="google-signin"]')).toBeNull();
    expect(requests).toEqual([]);
  });

  it('signs in with email and password and opens /app/perfil', async () => {
    const requests = mockApi({ 'POST /api/auth/inquilinos/login': ok({ access_token: 'tok', perfil: PERFIL }) });
    renderPage();
    type('Correo electrónico', ' ana@example.com ');
    type('Contraseña', 'secreto123');
    submit();

    await waitFor(() => expect(currentPath()).toBe('/app/perfil'));
    expect(requests).toEqual([
      {
        method: 'POST',
        path: '/api/auth/inquilinos/login',
        body: { email: 'ana@example.com', password: 'secreto123' },
        auth: undefined,
      },
    ]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('checks the fields before sending', () => {
    const requests = mockApi({});
    renderPage();
    type('Correo electrónico', 'ana');
    submit();
    expect(screen.getByText('Ingresá un correo válido')).toBeTruthy();
    expect(screen.getByText('Ingresá la contraseña')).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it('shows «Credenciales incorrectas» on a wrong password and stays', async () => {
    mockApi({ 'POST /api/auth/inquilinos/login': fail('Credenciales incorrectas', 401) });
    renderPage();
    type('Correo electrónico', 'ana@example.com');
    type('Contraseña', 'mala');
    submit();

    expect((await screen.findByRole('alert')).textContent).toBe('Credenciales incorrectas');
    expect(currentPath()).toBe('/app/login');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('with a tenant session already open goes to /app/perfil', () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({});
    renderPage();
    expect(currentPath()).toBe('/app/perfil');
  });
});
