import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import GoogleSignInButton, { GSI_SCRIPT_SRC } from './GoogleSignInButton';

const PERFIL = { nombre: 'Ana', apellido: 'Paz', estado: 'pendiente' };

function LocationProbe({ withSearch = false }) {
  const { pathname, search, state } = useLocation();
  return <output data-testid="location">{JSON.stringify(withSearch ? { pathname, search, state } : { pathname, state })}</output>;
}
const location = () => JSON.parse(screen.getByTestId('location').textContent);

/** Stand-in for Google Identity Services; `credential(...)` plays the user picking an account. */
function mockGoogle() {
  const google = { initialize: vi.fn(), renderButton: vi.fn() };
  window.google = { accounts: { id: google } };
  return {
    ...google,
    credential: (value) => act(() => google.initialize.mock.calls.at(-1)[0].callback({ credential: value })),
  };
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

const renderButton = (props = {}) =>
  render(
    <MemoryRouter initialEntries={['/app/login']}>
      <Routes>
        <Route path="*" element={<GoogleSignInButton {...props} />} />
      </Routes>
      <LocationProbe withSearch={'volver' in props} />
    </MemoryRouter>,
  );

const gsiScripts = () => [...document.querySelectorAll(`script[src="${GSI_SCRIPT_SRC}"]`)];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  delete window.google;
  gsiScripts().forEach((script) => script.remove());
});

describe('GoogleSignInButton', () => {
  it('renders nothing and loads no script without VITE_GOOGLE_CLIENT_ID', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { container } = renderButton();
    expect(container.querySelector('[data-testid="google-signin"]')).toBeNull();
    expect(gsiScripts()).toHaveLength(0);
  });

  it('loads the Google script once when it is not on the page yet', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    renderButton();
    expect(gsiScripts()).toHaveLength(1);
    cleanup();
    renderButton();
    expect(gsiScripts()).toHaveLength(1);
  });

  it('renders the «Continuar con Google» button with the client id', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    const google = mockGoogle();
    renderButton();
    await waitFor(() => expect(google.renderButton).toHaveBeenCalledTimes(1));
    expect(google.initialize.mock.calls[0][0]).toMatchObject({ client_id: 'client-123' });
    const [element, options] = google.renderButton.mock.calls[0];
    expect(element.closest('[data-testid="google-signin"]')).not.toBeNull();
    expect(options).toMatchObject({ text: 'continue_with', locale: 'es' });
  });

  it('an existing account saves the session and opens /app/perfil', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    const google = mockGoogle();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data: { access_token: 'tok', perfil: PERFIL } }));
    renderButton();
    await waitFor(() => expect(google.initialize).toHaveBeenCalled());

    await google.credential('google-id-token');

    await waitFor(() => expect(location().pathname).toBe('/app/perfil'));
    const [url, init] = fetchSpy.mock.calls[0];
    expect([url, init.method, JSON.parse(init.body)]).toEqual([
      'http://localhost:3000/api/auth/google',
      'POST',
      { credential: 'google-id-token' },
    ]);
    expect(localStorage.getItem('mayelewoo_inquilino_token')).toBe('tok');
  });

  it('a first login goes to /app/registro/google with the Google data, also kept for a reload', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    const google = mockGoogle();
    const data = { registroToken: 'reg', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data }));
    renderButton();
    await waitFor(() => expect(google.initialize).toHaveBeenCalled());

    await google.credential('google-id-token');

    await waitFor(() => expect(location()).toEqual({ pathname: '/app/registro/google', state: data }));
    expect(JSON.parse(sessionStorage.getItem('mayelewoo_registro_google'))).toEqual(data);
    expect(localStorage.getItem('mayelewoo_inquilino_token')).toBeNull();
  });

  it('shows the backend message when Google sign-in is rejected, and stays', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
    const google = mockGoogle();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: false, message: 'No se pudo iniciar sesión con Google' }, 401));
    renderButton();
    await waitFor(() => expect(google.initialize).toHaveBeenCalled());

    await google.credential('bad');

    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo iniciar sesión con Google');
    expect(location().pathname).toBe('/app/login');
    expect(localStorage.getItem('mayelewoo_inquilino_token')).toBeNull();
  });

  describe('volver (SPEC 08)', () => {
    it('an existing account opens the return path', async () => {
      vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
      const google = mockGoogle();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data: { access_token: 'tok', perfil: PERFIL } }));
      renderButton({ volver: '/app/medidores' });
      await waitFor(() => expect(google.initialize).toHaveBeenCalled());

      await google.credential('google-id-token');

      await waitFor(() => expect(location().pathname).toBe('/app/medidores'));
      expect(localStorage.getItem('mayelewoo_inquilino_token')).toBe('tok');
    });

    it('a first login keeps the return path on «Completá tu perfil»', async () => {
      vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
      const google = mockGoogle();
      const data = { registroToken: 'reg', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' };
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data }));
      renderButton({ volver: '/app/vouchers' });
      await waitFor(() => expect(google.initialize).toHaveBeenCalled());

      await google.credential('google-id-token');

      await waitFor(() =>
        expect(location()).toEqual({ pathname: '/app/registro/google', search: '?volver=%2Fapp%2Fvouchers', state: data }),
      );
    });

    it('an outside return path opens /app/perfil', async () => {
      vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-123');
      const google = mockGoogle();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data: { access_token: 'tok', perfil: PERFIL } }));
      renderButton({ volver: 'https://otro.sitio' });
      await waitFor(() => expect(google.initialize).toHaveBeenCalled());

      await google.credential('google-id-token');

      await waitFor(() => expect(location().pathname).toBe('/app/perfil'));
    });
  });
});
