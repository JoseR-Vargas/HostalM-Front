import { apiFetch } from './apiClient';

/**
 * Images of the admin panel (SPEC 08). The images served by the API (`/api/vouchers/:id/image/:filename`,
 * `/api/calculos-medidor/:id/foto-*`) are admin only: a plain `<img src>` cannot send the `Authorization` header, so
 * they are fetched with the token and shown through an object URL. Legacy upload URLs stay plain image URLs.
 */
export function needsAdminToken(url) {
  if (!url) return false;
  try {
    return new URL(url, window.location.origin).pathname.startsWith('/api/');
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
