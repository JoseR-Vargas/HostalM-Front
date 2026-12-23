import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import AppRoutes from './routes';

const KEY = 'mayelewoo_admin_token';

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

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
    ['/login', '/admin/login'],
    ['/login.html', '/admin/login'],
  ])('%s moved to %s', (from, to) => {
    expect(renderAt(from)).toBe(to);
  });

  it('keeps the query string and hash', () => {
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
  it.each(['/', '/app', '/app/vouchers', '/app/medidores', '/admin/login', '/app/registro', '/app/login'])('%s is public', (path) => {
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
    expect(renderAt('/app/vouchers')).toBe('/app/vouchers');
  });

  it('shows the start screen with both tenant sections', () => {
    stubStandalone();
    renderAt('/');
    expect(screen.getByRole('link', { name: /Medidores/ }).getAttribute('href')).toBe('/app/medidores');
    expect(screen.getByRole('link', { name: /Vouchers/ }).getAttribute('href')).toBe('/app/vouchers');
  });
});
