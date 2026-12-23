import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import CalculatorMedidor from './CalculatorMedidor';
import { PERFIL, TOKEN_KEY, currentPath, currentSearch, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const CONFIRMADO = { ...PERFIL, estado: 'confirmado', unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' } };
const PENDING_NOTICE =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';

const renderPage = () => renderAt('/app/medidores', <CalculatorMedidor />);
const png = (name) => new File(['x'], name, { type: 'image/png' });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.alert = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('CalculatorMedidor', () => {
  it('renders the header with a nav link to the home page', () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO) });
    const { container } = renderPage();
    const links = [...container.querySelectorAll('header.header nav.nav-menu a.nav-link')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Inicio', '/#inicio']]);
    expect(screen.getByText('Calculadora de Medidor')).toBeTruthy();
  });

  it('inside the installed tenant app, «Inicio» opens the tenant start screen', () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO) });
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(display-mode: standalone)' }));
    const { container } = renderPage();
    const links = [...container.querySelectorAll('header.header nav.nav-menu a.nav-link')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Inicio', '/app']]);
  });

  describe('tenant session (SPEC 08)', () => {
    it('without a session opens the login with the way back to this form', () => {
      const requests = mockApi({});
      renderPage();
      expect(currentPath()).toBe('/app/login');
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fmedidores');
      expect(requests).toEqual([]);
    });

    it('a confirmed tenant gets the form with its identity fixed', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO) });
      const { container } = renderPage();
      const identity = await screen.findByTestId('carga-identity');
      expect([...identity.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual([
        'Ana',
        'Paz',
        '30111222',
        'ana@example.com',
        '4',
      ]);
      expect(container.querySelector('#nombre')).toBeNull();
      expect(requests).toEqual([{ method: 'GET', path: '/api/auth/inquilinos/me', body: undefined, auth: 'Bearer tok' }]);
    });

    it('a pending tenant sees the notice instead of the form', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok(PERFIL) });
      const { container } = renderPage();
      expect(await screen.findByText(PENDING_NOTICE)).toBeTruthy();
      expect(container.querySelector('#calculatorForm')).toBeNull();
    });

    it('a tenant without a current stay sees «No tenés una estadía vigente.»', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok({ ...PERFIL, estado: 'sin_estadia', sede: null }) });
      const { container } = renderPage();
      expect(await screen.findByText('No tenés una estadía vigente.')).toBeTruthy();
      expect(container.querySelector('#calculatorForm')).toBeNull();
    });

    it('an expired session closes it and opens the login with the way back', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': fail('Unauthorized', 401) });
      renderPage();
      await waitFor(() => expect(currentPath()).toBe('/app/login'));
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fmedidores');
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    });

    it('when the profile does not load, says why', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': fail('Error del servidor', 500) });
      renderPage();
      expect((await screen.findByRole('alert')).textContent).toBe('Error del servidor');
    });

    it('sends the reading with the tenant token, even with an admin session in the same browser', async () => {
      localStorage.setItem(TOKEN_KEY, 'tenant-tok');
      sessionStorage.setItem('mayelewoo_admin_token', 'admin-tok');
      const requests = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
        requests.push([new URL(url).pathname, init]);
        const data = url.endsWith('/me') ? { success: true, data: CONFIRMADO } : { success: true };
        return Promise.resolve(new Response(JSON.stringify(data)));
      });
      const { container } = renderPage();
      await screen.findByTestId('carga-identity');
      fireEvent.change(container.querySelector('#medicionAnterior'), { target: { value: '100.0' } });
      fireEvent.change(container.querySelector('#medicionActual'), { target: { value: '110,5' } });
      fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png('ant.png')] } });
      fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [png('act.png')] } });
      fireEvent.submit(container.querySelector('#calculatorForm'));

      await waitFor(() => expect(container.querySelector('#resultModal').classList.contains('show')).toBe(true));
      const [path, init] = requests.at(-1);
      expect(path).toBe('/api/calculos-medidor');
      expect(init.headers.Authorization).toBe('Bearer tenant-tok');
      expect(init.body.get('habitacion')).toBe('4');
      expect(container.querySelector('#modalAmount').textContent).toBe('10.5 kWh');
    });

    it('a 401 while sending closes the session and opens the login with the way back', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
        Promise.resolve(
          url.endsWith('/me')
            ? new Response(JSON.stringify({ success: true, data: CONFIRMADO }))
            : new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }),
        ),
      );
      const { container } = renderPage();
      await screen.findByTestId('carga-identity');
      fireEvent.change(container.querySelector('#medicionAnterior'), { target: { value: '100.0' } });
      fireEvent.change(container.querySelector('#medicionActual'), { target: { value: '110,5' } });
      fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png('ant.png')] } });
      fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [png('act.png')] } });
      fireEvent.submit(container.querySelector('#calculatorForm'));

      await waitFor(() => expect(currentPath()).toBe('/app/login'));
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fmedidores');
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    });
  });
});
