import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import CalculatorMedidor from './CalculatorMedidor';
import { PERFIL, TOKEN_KEY, currentPath, currentSearch, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const CONFIRMADO = { ...PERFIL, estado: 'confirmado', unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' } };
const PENDING_NOTICE =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';

const INICIAL = { inicial: true, medicionAnterior: null, origen: 'inicial', fecha: null, yaCargoEsteMes: false };
const PREVIA = { inicial: false, medicionAnterior: 2.45, origen: 'previa', fecha: '2026-12-20T14:03:00.000Z', yaCargoEsteMes: false };

/** Body of each API call: the profile, the chain state (SPEC 17) and `post` for the load. */
const answer = (url, post = { success: true, data: { consumoCalculado: 10.5 } }, anterior = INICIAL) => {
  if (url.endsWith('/me')) return { success: true, data: CONFIRMADO };
  if (url.includes('/anterior')) return { success: true, data: anterior };
  return post;
};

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
      const requests = mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO), 'GET /api/calculos-medidor/anterior': ok(INICIAL) });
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
      expect(requests).toEqual([
        { method: 'GET', path: '/api/auth/inquilinos/me', body: undefined, auth: 'Bearer tok' },
        { method: 'GET', path: '/api/calculos-medidor/anterior', body: undefined, auth: 'Bearer tok' },
      ]);
      expect(screen.getByLabelText('Medición inicial *')).toBeTruthy();
    });

    it('a tenant with previous loads sees the previous reading fixed (SPEC 17)', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO), 'GET /api/calculos-medidor/anterior': ok(PREVIA) });
      const { container } = renderPage();
      expect((await screen.findByTestId('medicion-anterior')).textContent).toBe('Medición anterior: 2.45 (del 20/12/2026)');
      expect(container.querySelector('#medicionAnterior')).toBeNull();
    });

    it('a tenant that already loaded this month sees «Ya cargaste la medición de este mes.» (SPEC 17)', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({
        'GET /api/auth/inquilinos/me': ok(CONFIRMADO),
        'GET /api/calculos-medidor/anterior': ok({ ...PREVIA, yaCargoEsteMes: true }),
      });
      const { container } = renderPage();
      expect((await screen.findByTestId('medicion-notice')).textContent).toBe('Ya cargaste la medición de este mes.');
      expect(container.querySelector('#calculatorForm')).toBeNull();
    });

    it('an expired session while reading the previous reading closes it and opens the login (SPEC 17)', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO), 'GET /api/calculos-medidor/anterior': fail('Unauthorized', 401) });
      renderPage();
      await waitFor(() => expect(currentPath()).toBe('/app/login'));
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fmedidores');
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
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
        return Promise.resolve(new Response(JSON.stringify(answer(url))));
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
          url.endsWith('/api/calculos-medidor')
            ? new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 })
            : new Response(JSON.stringify(answer(url))),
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
