import { ADMIN_SCOPE, MOVED_PAGES, PATHS, TENANT_SCOPE } from '../app/paths';

/**
 * The two installable apps served by this site (SPEC 04): the tenant app (scope `/app`) and the admin app
 * (scope `/admin`). The scopes must not overlap, or Android does not offer the second install. The route
 * decides which manifest the page links (see `pwaHead.js`).
 */
export const PWA_APPS = {
  inquilinos: {
    manifest: '/manifest-inquilinos.webmanifest',
    appleIcon: '/icons/inquilinos-apple-180.png',
    appleTitle: 'Mayelewoo',
    name: 'Hostal Mayelewoo',
    scope: TENANT_SCOPE,
    bannerPaths: [PATHS.landing, PATHS.appHome, PATHS.vouchers, PATHS.medidores],
  },
  admin: {
    manifest: '/manifest-admin.webmanifest',
    appleIcon: '/icons/admin-apple-180.png',
    appleTitle: 'MW Admin',
    name: 'Mayelewoo Admin',
    scope: ADMIN_SCOPE,
    bannerPaths: [
      PATHS.login,
      PATHS.dashboard,
      PATHS.dashboardCalculator,
      PATHS.calcularPago,
      PATHS.comprobantePago,
      PATHS.comprobanteServicios,
      PATHS.sedes,
      PATHS.inquilinos,
    ],
  },
};

/**
 * `/admin/sedes/` is the same page as `/admin/sedes`, and a URL from before SPEC 04 (`/login`, `/vouchers.html`...)
 * is the page it redirects to, so the right manifest is linked before the redirect runs.
 */
function normalizePath(pathname) {
  const trimmed = pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  const path = trimmed === '' ? '/' : trimmed;
  return MOVED_PAGES[path] ?? path;
}

/** `'admin'` for every page under `/admin`; `'inquilinos'` for any other path. */
export function appForPath(pathname) {
  const path = normalizePath(pathname);
  return path === ADMIN_SCOPE || path.startsWith(`${ADMIN_SCOPE}/`) ? 'admin' : 'inquilinos';
}

/** The app whose install banner belongs on this path, or `null` when no banner goes there. */
export function bannerAppForPath(pathname) {
  const path = normalizePath(pathname);
  return Object.keys(PWA_APPS).find((app) => PWA_APPS[app].bannerPaths.includes(path)) ?? null;
}
