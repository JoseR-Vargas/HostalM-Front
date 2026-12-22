import { describe, expect, it } from 'vitest';
import { appForPath, bannerAppForPath, PWA_APPS } from './pwaApps';

const ADMIN_PAGES = [
  '/dashboard',
  '/dashboard-calculator',
  '/calcular-pago',
  '/comprobante-pago',
  '/comprobante-servicios',
  '/sedes',
];

describe('appForPath', () => {
  it.each(['/login', ...ADMIN_PAGES])('%s belongs to the admin app', (path) => {
    expect(appForPath(path)).toBe('admin');
  });

  it.each(['/', '/app', '/vouchers', '/calculator-medidor', '/unknown'])('%s belongs to the tenant app', (path) => {
    expect(appForPath(path)).toBe('inquilinos');
  });

  it('treats the legacy .html URL and a trailing slash as the same page', () => {
    expect(appForPath('/sedes.html')).toBe('admin');
    expect(appForPath('/dashboard/')).toBe('admin');
    expect(appForPath('/vouchers.html')).toBe('inquilinos');
  });
});

describe('bannerAppForPath', () => {
  it.each(['/', '/app', '/vouchers', '/calculator-medidor'])('%s shows the tenant banner', (path) => {
    expect(bannerAppForPath(path)).toBe('inquilinos');
  });

  it.each(['/login', ...ADMIN_PAGES])('%s shows the admin banner', (path) => {
    expect(bannerAppForPath(path)).toBe('admin');
  });

  it('shows no banner on paths outside both lists', () => {
    expect(bannerAppForPath('/unknown')).toBeNull();
  });
});

describe('PWA_APPS', () => {
  it('points each app at its own manifest, icon and home-screen title', () => {
    expect(PWA_APPS.inquilinos).toMatchObject({
      manifest: '/manifest-inquilinos.webmanifest',
      appleIcon: '/icons/inquilinos-apple-180.png',
      appleTitle: 'Mayelewoo',
    });
    expect(PWA_APPS.admin).toMatchObject({
      manifest: '/manifest-admin.webmanifest',
      appleIcon: '/icons/admin-apple-180.png',
      appleTitle: 'MW Admin',
    });
  });
});
