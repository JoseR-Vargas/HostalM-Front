import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appForPath, bannerAppForPath, PWA_APPS } from './pwaApps';

const ADMIN_PAGES = [
  '/admin/dashboard',
  '/admin/dashboard-calculator',
  '/admin/calcular-pago',
  '/admin/comprobante-pago',
  '/admin/comprobante-servicios',
  '/admin/sedes',
  '/admin/inquilinos',
];
const TENANT_PAGES = ['/', '/app', '/app/vouchers', '/app/medidores'];

const manifest = (name) => JSON.parse(readFileSync(`public/manifest-${name}.webmanifest`, 'utf8'));

/** Same rule as the browser: a URL is in scope when its path starts with the scope path. */
const inScope = (scope, path) => path.startsWith(scope);

describe('appForPath', () => {
  it.each(['/admin/login', ...ADMIN_PAGES])('%s belongs to the admin app', (path) => {
    expect(appForPath(path)).toBe('admin');
  });

  it.each([...TENANT_PAGES, '/unknown'])('%s belongs to the tenant app', (path) => {
    expect(appForPath(path)).toBe('inquilinos');
  });

  it('treats a trailing slash as the same page', () => {
    expect(appForPath('/admin/sedes/')).toBe('admin');
  });

  it.each([
    ['/login', 'admin'],
    ['/login.html', 'admin'],
    ['/dashboard', 'admin'],
    ['/sedes.html', 'admin'],
    ['/vouchers', 'inquilinos'],
    ['/calculator-medidor.html', 'inquilinos'],
  ])('links the right app on the old URL %s before it redirects', (path, app) => {
    expect(appForPath(path)).toBe(app);
  });
});

describe('bannerAppForPath', () => {
  it.each(TENANT_PAGES)('%s shows the tenant banner', (path) => {
    expect(bannerAppForPath(path)).toBe('inquilinos');
  });

  it.each(['/admin/login', ...ADMIN_PAGES])('%s shows the admin banner', (path) => {
    expect(bannerAppForPath(path)).toBe('admin');
  });

  it.each(['/app/registro', '/app/login', '/app/perfil', '/app/registro/google'])('%s belongs to the tenant app', (path) => {
    expect(appForPath(path)).toBe('inquilinos');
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
      scope: '/app',
    });
    expect(PWA_APPS.admin).toMatchObject({
      manifest: '/manifest-admin.webmanifest',
      appleIcon: '/icons/admin-apple-180.png',
      appleTitle: 'MW Admin',
      scope: '/admin',
    });
  });
});

describe('manifests', () => {
  it('use the scopes of PWA_APPS and start inside them', () => {
    const tenant = manifest('inquilinos');
    const admin = manifest('admin');
    expect(tenant).toMatchObject({ id: '/app', start_url: '/app', scope: PWA_APPS.inquilinos.scope });
    expect(admin).toMatchObject({ id: '/admin/dashboard', start_url: '/admin/dashboard', scope: PWA_APPS.admin.scope });
  });

  // Android does not offer to install a page that already belongs to an installed app, so neither
  // app may contain the other's pages.
  it('do not overlap: no page belongs to both apps', () => {
    const tenantScope = manifest('inquilinos').scope;
    const adminScope = manifest('admin').scope;
    expect(inScope(tenantScope, adminScope) || inScope(adminScope, tenantScope)).toBe(false);
    for (const path of ['/admin/login', ...ADMIN_PAGES]) expect(inScope(tenantScope, path)).toBe(false);
    for (const path of TENANT_PAGES.filter((p) => p !== '/')) expect(inScope(adminScope, path)).toBe(false);
  });
});
