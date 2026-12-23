import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import Vouchers from './Vouchers';
import { PERFIL, TOKEN_KEY, currentPath, currentSearch, fail, mockApi, ok, renderAt } from './tenantTestUtils';

const CONFIRMADO = { ...PERFIL, estado: 'confirmado', unidad: { _id: 'u2', tipo: 'apartamento', identificador: '2A' } };
const PENDING_NOTICE =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';

const renderPage = () => renderAt('/app/vouchers', <Vouchers />);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Vouchers', () => {
  it('renders the page with its title and footer', async () => {
    localStorage.setItem(TOKEN_KEY, 'tok');
    mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO) });
    const { container } = renderPage();
    expect(screen.getByText('Carga de Comprobante')).toBeTruthy();
    expect(container.querySelector('footer')).toBeTruthy();
    expect(await screen.findByTestId('carga-identity')).toBeTruthy();
    expect(container.querySelector('form#voucherForm.contact-form').hasAttribute('novalidate')).toBe(true);
    expect(screen.getByText('Fotos del comprobante (galería)*')).toBeTruthy();
    await waitFor(() => expect(container.querySelector('.dz-hidden-input')).toBeTruthy());
  });

  describe('tenant session (SPEC 08)', () => {
    it('without a session opens the login with the way back to this form', () => {
      const requests = mockApi({});
      renderPage();
      expect(currentPath()).toBe('/app/login');
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fvouchers');
      expect(requests).toEqual([]);
    });

    it('a confirmed tenant gets the form with its identity fixed: «Habitación» is the unit identifier', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok(CONFIRMADO) });
      const { container } = renderPage();
      const identity = await screen.findByTestId('carga-identity');
      expect([...identity.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual([
        'Ana',
        'Paz',
        '30111222',
        'ana@example.com',
        '2A',
      ]);
      for (const id of ['nombre', 'apellido', 'dni', 'email', 'hab']) expect(container.querySelector(`#${id}`)).toBeNull();
    });

    it('a pending tenant sees the notice instead of the form', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok(PERFIL) });
      const { container } = renderPage();
      expect(await screen.findByText(PENDING_NOTICE)).toBeTruthy();
      expect(container.querySelector('#voucherForm')).toBeNull();
    });

    it('a tenant without a current stay sees «No tenés una estadía vigente.»', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': ok({ ...PERFIL, estado: 'sin_estadia', sede: null }) });
      const { container } = renderPage();
      expect(await screen.findByText('No tenés una estadía vigente.')).toBeTruthy();
      expect(container.querySelector('#voucherForm')).toBeNull();
    });

    it('an expired session closes it and opens the login with the way back', async () => {
      localStorage.setItem(TOKEN_KEY, 'tok');
      mockApi({ 'GET /api/auth/inquilinos/me': fail('Unauthorized', 401) });
      renderPage();
      await waitFor(() => expect(currentPath()).toBe('/app/login'));
      expect(currentSearch()).toBe('?volver=%2Fapp%2Fvouchers');
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    });

    it('sends the voucher with the tenant token and the identity of the stay', async () => {
      localStorage.setItem(TOKEN_KEY, 'tenant-tok');
      const requests = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
        requests.push([new URL(url).pathname, init]);
        const data = url.endsWith('/me') ? { success: true, data: CONFIRMADO } : { success: true };
        return Promise.resolve(new Response(JSON.stringify(data), { status: url.endsWith('/me') ? 200 : 201 }));
      });
      const { container } = renderPage();
      await screen.findByTestId('carga-identity');
      fireEvent.change(container.querySelector('#ref4'), { target: { value: '1234' } });
      fireEvent.change(container.querySelector('#monto'), { target: { value: '50.000' } });
      await waitFor(() => expect(container.querySelector('[data-hs-file-upload]').dataset.ready).toBe('true'));
      fireEvent.change(container.querySelector('.dz-hidden-input'), {
        target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
      });
      fireEvent.submit(container.querySelector('#voucherForm'));

      await waitFor(() => expect(container.querySelector('.voucher-banner')?.textContent).toBe('¡Voucher enviado correctamente!'));
      const [path, init] = requests.at(-1);
      expect(path).toBe('/api/vouchers');
      expect(init.headers.Authorization).toBe('Bearer tenant-tok');
      expect(init.body.get('hab')).toBe('2A');
      expect(init.body.get('email')).toBe('ana@example.com');
    });
  });
});
