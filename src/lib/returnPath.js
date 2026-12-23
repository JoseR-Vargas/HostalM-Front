import { PATHS, TENANT_SCOPE } from '../app/paths';

/**
 * Return path after the tenant login (SPEC 08): `/app/login?volver=/app/medidores`. Only paths of the tenant app
 * (`/app/...`) are accepted; anything else opens `/app/perfil`, so the parameter can never send to another site.
 */
export const VOLVER_PARAM = 'volver';

// Placeholder origin used only to resolve `.` / `..` segments of a path; never navigated to.
const RESOLVE_ORIGIN = 'https://x.invalid';

export function safeVolver(value) {
  // Only a same-origin absolute path: no scheme, no `//host`, no backslashes (browsers read them as slashes).
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return PATHS.appPerfil;
  }
  let url;
  try {
    url = new URL(value, RESOLVE_ORIGIN);
  } catch {
    return PATHS.appPerfil;
  }
  // The resolved path decides: `/app/../admin` is `/admin`.
  if (url.origin !== RESOLVE_ORIGIN || !url.pathname.startsWith(`${TENANT_SCOPE}/`)) return PATHS.appPerfil;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `?volver=...` for a return path, or `''` when it is the default destination (or not allowed). */
export function volverSearch(volver) {
  const path = safeVolver(volver);
  return path === PATHS.appPerfil ? '' : `?${VOLVER_PARAM}=${encodeURIComponent(path)}`;
}

/** `url` with the return path added, e.g. `withVolver('/app/login', '/app/vouchers')`. */
export const withVolver = (url, volver) => `${url}${volverSearch(volver)}`;
