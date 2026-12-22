import { TOKEN_STORAGE_KEY } from '../lib/constants';
import { isStandalone } from '../pwa/installState';

/**
 * Where the admin token lives (SPEC 04):
 * - installed app: localStorage, so the session survives closing the app (iOS clears sessionStorage then);
 * - browser tab: sessionStorage, cleared when the tab closes, as before.
 */
function tokenStore() {
  return isStandalone() ? localStorage : sessionStorage;
}

/** `exp` (seconds since the epoch) of a JWT, or `null` when the token is not a readable JWT. */
export function readTokenExpiry(token) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const { exp } = JSON.parse(json);
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

/**
 * The stored admin token, or `null`. A JWT whose `exp` has passed is removed and reported as missing,
 * so an expired session asks for the login again. Tokens without a readable `exp` are kept as they are.
 */
export function getToken(now = Date.now()) {
  const store = tokenStore();
  const token = store.getItem(TOKEN_STORAGE_KEY);
  if (!token) return null;

  const exp = readTokenExpiry(token);
  if (exp !== null && exp * 1000 <= now) {
    store.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
  return token;
}

export function setToken(token) {
  tokenStore().setItem(TOKEN_STORAGE_KEY, token);
}

export function clearToken() {
  tokenStore().removeItem(TOKEN_STORAGE_KEY);
}
