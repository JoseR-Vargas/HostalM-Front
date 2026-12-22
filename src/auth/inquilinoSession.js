import { INQUILINO_TOKEN_STORAGE_KEY } from '../lib/constants';
import { readTokenExpiry } from './tokenStorage';

/**
 * Tenant session (SPEC 05). The token always lives in localStorage under its own key, apart from the admin
 * session, so a tenant and an admin can use the same browser. A JWT whose `exp` has passed is removed and
 * reported as missing, as the admin token does.
 */
export function getInquilinoToken(now = Date.now()) {
  const token = localStorage.getItem(INQUILINO_TOKEN_STORAGE_KEY);
  if (!token) return null;

  const exp = readTokenExpiry(token);
  if (exp !== null && exp * 1000 <= now) {
    localStorage.removeItem(INQUILINO_TOKEN_STORAGE_KEY);
    return null;
  }
  return token;
}

export function setInquilinoToken(token) {
  localStorage.setItem(INQUILINO_TOKEN_STORAGE_KEY, token);
}

export function clearInquilinoToken() {
  localStorage.removeItem(INQUILINO_TOKEN_STORAGE_KEY);
}
