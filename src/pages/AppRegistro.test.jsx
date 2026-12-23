import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import AppRegistro from './AppRegistro';
import { PERFIL, SEDES, TOKEN_KEY, currentPath, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const renderPage = (search) => renderAt('/app/registro', <AppRegistro />, { search });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
const posts = (requests) => requests.filter((r) => r.method === 'POST');

function fillForm({ password = '12345678' } = {}) {
  type('Nombre', ' Ana ');
  type('Apellido', 'Paz');
  type('DNI', '30.111.222');
  type('Correo electrónico', 'ana@example.com');
  type('Contraseña', password);
}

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

describe('AppRegistro', () => {
  it('shows the form, with the sedes of the system in «Sede» and no Google button without a client id', async () => {
    const requests = mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    const { container } = renderPage();

    expect(screen.getByRole('heading', { name: 'Registrarme como inquilino' })).toBeTruthy();
    for (const label of ['Nombre', 'Apellido', 'DNI', 'Correo electrónico', 'Contraseña']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    const sede = screen.getByLabelText('Sede');
    await waitFor(() => expect(sede.value).toBe('s1'));
    expect(sede.selectedOptions[0].textContent).toBe('Hostal Mayelewoo');
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/app/login');
    expect(container.querySelector('[data-testid="google-signin"]')).toBeNull();
    expect(requests).toEqual([{ method: 'GET', path: '/api/sedes/opciones', body: undefined, auth: undefined }]);
  });

  it('asks to choose when there are several sedes', async () => {
    mockApi({ 'GET /api/sedes/opciones': ok([...SEDES, { _id: 's2', nombre: 'Anexo' }]) });
    renderPage();
    await screen.findByRole('option', { name: 'Anexo' });
    expect(screen.getByLabelText('Sede').value).toBe('');
    expect([...screen.getByLabelText('Sede').options].map((o) => o.textContent)).toEqual([
      'Elegí tu sede',
      'Hostal Mayelewoo',
      'Anexo',
    ]);
  });

  it('shows the Google button when VITE_GOOGLE_CLIENT_ID is set', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    window.google = { accounts: { id: { initialize: vi.fn(), renderButton: vi.fn() } } };
    mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    const { container } = renderPage();
    expect(container.querySelector('[data-testid="google-signin"]')).not.toBeNull();
    await waitFor(() => expect(window.google.accounts.id.renderButton).toHaveBeenCalled());
    delete window.google;
  });

  it('creates the account, saves the session and opens /app/perfil', async () => {
    const requests = mockApi({
      'GET /api/sedes/opciones': ok(SEDES),
      'POST /api/auth/inquilinos/registro': ok({ access_token: 'tok', perfil: PERFIL }, 201),
    });
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    fillForm();
    submit();

    await waitFor(() => expect(currentPath()).toBe('/app/perfil'));
    expect(posts(requests)).toEqual([
      {
        method: 'POST',
        path: '/api/auth/inquilinos/registro',
        body: { nombre: 'Ana', apellido: 'Paz', dni: '30.111.222', email: 'ana@example.com', password: '12345678', sedeId: 's1' },
        auth: undefined,
      },
    ]);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
  });

  it('checks the fields before sending: nothing is posted and the errors are shown', async () => {
    const requests = mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    submit();

    for (const message of ['Ingresá el nombre', 'Ingresá el apellido', 'Ingresá el DNI', 'Ingresá un correo válido', 'Ingresá la contraseña']) {
      expect(screen.getByText(message)).toBeTruthy();
    }
    expect(posts(requests)).toEqual([]);
    expect(currentPath()).toBe('/app/registro');
  });

  it('rejects a password shorter than 8 characters', async () => {
    const requests = mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    fillForm({ password: '1234567' });
    submit();

    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres')).toBeTruthy();
    expect(posts(requests)).toEqual([]);
  });

  it.each([
    ['Ya hay una cuenta con ese correo', 409],
    ['Ya hay una cuenta con ese DNI', 409],
    ['Ya hay un inquilino con ese DNI. Contactá al hostal.', 409],
    ['password must be longer than or equal to 8 characters', 400],
  ])('shows the backend message «%s» and stays without a session', async (message, status) => {
    mockApi({
      'GET /api/sedes/opciones': ok(SEDES),
      'POST /api/auth/inquilinos/registro': fail(message, status),
    });
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    fillForm();
    submit();

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(currentPath()).toBe('/app/registro');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('when the sedes do not load, says so and «Reintentar» loads them again', async () => {
    let calls = 0;
    const requests = mockApi({
      'GET /api/sedes/opciones': () => (calls++ === 0 ? fail('boom', 500) : ok(SEDES)),
    });
    renderPage();

    expect(await screen.findByText('No se pudieron cargar las sedes. Intentá de nuevo.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
    expect(screen.queryByText('No se pudieron cargar las sedes. Intentá de nuevo.')).toBeNull();
    expect(requests.filter((r) => r.path === '/api/sedes/opciones')).toHaveLength(2);
  });

  it('with a tenant session already open goes to /app/perfil', () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    const requests = mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
    renderPage();
    expect(currentPath()).toBe('/app/perfil');
    expect(requests).toEqual([]);
  });

  describe('?volver= (SPEC 08)', () => {
    it('after creating the account goes back to the form that was opened', async () => {
      mockApi({
        'GET /api/sedes/opciones': ok(SEDES),
        'POST /api/auth/inquilinos/registro': ok({ access_token: 'tok', perfil: PERFIL }, 201),
      });
      renderPage('?volver=%2Fapp%2Fmedidores');
      await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
      fillForm();
      submit();
      await waitFor(() => expect(currentPath()).toBe('/app/medidores'));
      expect(localStorage.getItem(TOKEN_KEY)).toBe('tok');
    });

    it('an outside return path ends at /app/perfil', async () => {
      mockApi({
        'GET /api/sedes/opciones': ok(SEDES),
        'POST /api/auth/inquilinos/registro': ok({ access_token: 'tok', perfil: PERFIL }, 201),
      });
      renderPage('?volver=https://otro.sitio');
      await waitFor(() => expect(screen.getByLabelText('Sede').value).toBe('s1'));
      fillForm();
      submit();
      await waitFor(() => expect(currentPath()).toBe('/app/perfil'));
    });

    it('the link to sign in keeps the return path', () => {
      mockApi({ 'GET /api/sedes/opciones': ok(SEDES) });
      renderPage('?volver=%2Fapp%2Fvouchers');
      expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/app/login?volver=%2Fapp%2Fvouchers');
    });
  });
});
