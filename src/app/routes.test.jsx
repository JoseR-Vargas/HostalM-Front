import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import AppRoutes from './routes';

const KEY = 'mayelewoo_admin_token';
const TENANT_KEY = 'mayelewoo_inquilino_token';

/** A tenant session whose profile request never answers: the page stays where it is (SPEC 08). */
function tenantSession() {
  localStorage.setItem(TENANT_KEY, 'tenant-tok');
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
}

function LocationProbe() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{pathname + search + hash}</output>;
}

function renderAt(entry) {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[entry]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </AuthProvider>,
  );
  return screen.getByTestId('location').textContent;
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('legacy URL redirects', () => {
  it.each([
    ['/index.html', '/'],
    ['/contadores-luz', '/'],
    ['/contadores-luz.html', '/'],
    ['/dashboard-luz', '/'],
    ['/dashboard-luz.html', '/'],
    ['/unknown/path', '/'],
  ])('%s -> %s', (from, to) => {
    expect(renderAt(from)).toBe(to);
  });

  // Links already sent to tenants and bookmarks from before SPEC 04, with and without `.html`.
  it.each([
    ['/vouchers', '/app/vouchers'],
    ['/vouchers.html', '/app/vouchers'],
    ['/calculator-medidor', '/app/medidores'],
    ['/calculator-medidor.html', '/app/medidores'],
  ])('%s moved to %s (with the tenant session, SPEC 08)', (from, to) => {
    tenantSession();
    expect(renderAt(from)).toBe(to);
  });

  it.each([
    ['/vouchers', '/app/login?volver=%2Fapp%2Fvouchers'],
    ['/vouchers.html', '/app/login?volver=%2Fapp%2Fvouchers'],
    ['/calculator-medidor', '/app/login?volver=%2Fapp%2Fmedidores'],
    ['/calculator-medidor.html', '/app/login?volver=%2Fapp%2Fmedidores'],
  ])('%s without a tenant session ends at %s (SPEC 08)', (from, to) => {
    expect(renderAt(from)).toBe(to);
  });

  it.each([
    ['/login', '/admin/login'],
    ['/login.html', '/admin/login'],
  ])('%s moved to %s', (from, to) => {
    expect(renderAt(from)).toBe(to);
  });

  it('keeps the query string and hash', () => {
    tenantSession();
    expect(renderAt('/vouchers.html?backend=local#top')).toBe('/app/vouchers?backend=local#top');
    cleanup();
    expect(renderAt('/vouchers?backend=local#top')).toBe('/app/vouchers?backend=local#top');
  });

  it.each([
    'dashboard',
    'dashboard-calculator',
    'calcular-pago',
    'comprobante-pago',
    'comprobante-servicios',
    'sedes',
  ])('redirects /%s and /%s.html to /admin/%s (and to the login without a token)', (page) => {
    expect(renderAt(`/${page}`)).toBe('/admin/login');
    cleanup();
    expect(renderAt(`/${page}.html`)).toBe('/admin/login');
    cleanup();
    sessionStorage.setItem(KEY, 'abc');
    expect(renderAt(`/${page}`)).toBe(`/admin/${page}`);
    cleanup();
    expect(renderAt(`/${page}.html`)).toBe(`/admin/${page}`);
  });
});

describe('route access', () => {
  it.each(['/', '/app', '/admin/login', '/app/registro', '/app/login'])('%s is public', (path) => {
    expect(renderAt(path)).toBe(path);
  });

  it.each(['/app/vouchers', '/app/medidores'])('%s requires the tenant session (SPEC 08), not the admin one', (path) => {
    const login = `/app/login?volver=${encodeURIComponent(path)}`;
    expect(renderAt(path)).toBe(login);
    cleanup();
    sessionStorage.setItem(KEY, 'abc');
    expect(renderAt(path)).toBe(login);
    cleanup();
    tenantSession();
    expect(renderAt(path)).toBe(path);
  });

  it.each([
    '/admin/dashboard',
    '/admin/dashboard-calculator',
    '/admin/calcular-pago',
    '/admin/comprobante-pago',
    '/admin/comprobante-servicios',
    '/admin/sedes',
    '/admin/inquilinos',
  ])('%s requires a token', (path) => {
    expect(renderAt(path)).toBe('/admin/login');
    cleanup();
    sessionStorage.setItem(KEY, 'abc');
    expect(renderAt(path)).toBe(path);
  });
});

describe('tenant account pages (SPEC 05)', () => {
  it('/app/perfil without a tenant session goes to /app/login', () => {
    expect(renderAt('/app/perfil')).toBe('/app/login');
  });

  it('/app/registro/google without Google data goes to /app/registro', () => {
    expect(renderAt('/app/registro/google')).toBe('/app/registro');
  });

  it('an admin session does not open the tenant profile', () => {
    sessionStorage.setItem(KEY, 'abc');
    expect(renderAt('/app/perfil')).toBe('/app/login');
  });
});

describe('installed tenant app', () => {
  const stubStandalone = () =>
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(display-mode: standalone)' }));

  it('opens the tenant start screen instead of the landing page', () => {
    stubStandalone();
    expect(renderAt('/')).toBe('/app');
  });

  it('keeps the tenant pages where they are', () => {
    stubStandalone();
    tenantSession();
    expect(renderAt('/app/vouchers')).toBe('/app/vouchers');
  });

  it('shows the start screen with only the account links without a tenant session (SPEC 16)', () => {
    stubStandalone();
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Registrarme como inquilino' }).getAttribute('href')).toBe('/app/registro');
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/app/login');
    expect(screen.queryByRole('link', { name: /Medidores/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Vouchers/ })).toBeNull();
  });
});
