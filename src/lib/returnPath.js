import { PATHS, TENANT_SCOPE } from '../app/paths';

/**
 * Return path after the tenant login (SPEC 08): `/app/login?volver=/app/medidores`. Only paths of the tenant app
 * (`/app/...`) are accepted; anything else opens `/app/perfil`, so the parameter can never send to another site.
 */
export const VOLVER_PARAM = 'volver';

export function safeVolver(value) {
  return typeof value === 'string' && value.startsWith(`${TENANT_SCOPE}/`) ? value : PATHS.appPerfil;
}

/** `?volver=...` for a return path, or `''` when it is the default destination (or not allowed). */
export function volverSearch(volver) {
  const path = safeVolver(volver);
  return path === PATHS.appPerfil ? '' : `?${VOLVER_PARAM}=${encodeURIComponent(path)}`;
}

/** `url` with the return path added, e.g. `withVolver('/app/login', '/app/vouchers')`. */
export const withVolver = (url, volver) => `${url}${volverSearch(volver)}`;
