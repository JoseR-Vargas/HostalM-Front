import { ADMIN_PATHS } from '../app/routes';

/**
 * The two installable apps served by this site (SPEC 04). Both use scope `/` with a different manifest `id`;
 * the route decides which manifest the page links (see `pwaHead.js`).
 */
export const PWA_APPS = {
  inquilinos: {
    manifest: '/manifest-inquilinos.webmanifest',
    appleIcon: '/icons/inquilinos-apple-180.png',
    appleTitle: 'Mayelewoo',
    name: 'Hostal Mayelewoo',
    bannerPaths: ['/', '/app', '/vouchers', '/calculator-medidor'],
  },
  admin: {
    manifest: '/manifest-admin.webmanifest',
    appleIcon: '/icons/admin-apple-180.png',
    appleTitle: 'MW Admin',
    name: 'Mayelewoo Admin',
    bannerPaths: ['/login', ...ADMIN_PATHS],
  },
};

/** `/sedes/` and `/sedes.html` (legacy URL) are the same page as `/sedes`. */
function normalizePath(pathname) {
  const path = pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  return path === '' ? '/' : path;
}

/** `'admin'` for `/login` and every admin route; `'inquilinos'` for any other path. */
export function appForPath(pathname) {
  return PWA_APPS.admin.bannerPaths.includes(normalizePath(pathname)) ? 'admin' : 'inquilinos';
}

/** The app whose install banner belongs on this path, or `null` when no banner goes there. */
export function bannerAppForPath(pathname) {
  const path = normalizePath(pathname);
  return Object.keys(PWA_APPS).find((app) => PWA_APPS[app].bannerPaths.includes(path)) ?? null;
}
