import { apiFetch } from './apiClient';

const PROTECTED_PATH_PREFIXES = ['/api/', '/uploads/'];

/**
 * Images of the admin panel (SPEC 08). The files served by the API (`/api/vouchers/:id/image/:filename`,
 * `/api/calculos-medidor/:id/foto-*`) and the legacy upload files (`/uploads/vouchers/*`, `/uploads/contadores/*`)
 * are admin only: a plain `<img src>` or `<a href>` cannot send the `Authorization` header, so they are fetched with
 * the token and shown through an object URL.
 */
export function needsAdminToken(url) {
  if (!url) return false;
  try {
    const { pathname } = new URL(url, window.location.origin);
    return PROTECTED_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  } catch {
    return false;
  }
}

/** Fetches an image with the admin token; resolves with an object URL the caller must revoke. */
export async function fetchImageObjectUrl(url, token, { signal } = {}) {
  const response = await apiFetch(url, { token, signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return URL.createObjectURL(await response.blob());
}
