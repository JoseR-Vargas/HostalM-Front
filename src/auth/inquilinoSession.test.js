import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearInquilinoToken, getInquilinoToken, setInquilinoToken } from './inquilinoSession';

const KEY = 'mayelewoo_inquilino_token';
const ADMIN_KEY = 'mayelewoo_admin_token';
const NOW = Date.parse('2026-03-15T15:00:00Z');

/** Unsigned JWT with the given payload (the signature is never checked on the client). */
function jwt(payload) {
  const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('inquilinoSession', () => {
  it('keeps the tenant token in localStorage under its own key', () => {
    const token = jwt({ sub: 'u1', role: 'inquilino', exp: NOW / 1000 + 60 });
    setInquilinoToken(token);
    expect(localStorage.getItem(KEY)).toBe(token);
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(getInquilinoToken(NOW)).toBe(token);
  });

  it('returns null without a token', () => {
    expect(getInquilinoToken(NOW)).toBeNull();
  });

  it('drops a token whose exp has passed', () => {
    setInquilinoToken(jwt({ sub: 'u1', exp: NOW / 1000 - 1 }));
    expect(getInquilinoToken(NOW)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('drops a token that expires exactly now', () => {
    setInquilinoToken(jwt({ sub: 'u1', exp: NOW / 1000 }));
    expect(getInquilinoToken(NOW)).toBeNull();
  });

  it('keeps a token without a readable exp', () => {
    setInquilinoToken('fake-e2e-token');
    expect(getInquilinoToken(NOW)).toBe('fake-e2e-token');
  });

  it('clearInquilinoToken removes only the tenant token, never the admin session', () => {
    setInquilinoToken('tenant');
    localStorage.setItem(ADMIN_KEY, 'admin-app');
    sessionStorage.setItem(ADMIN_KEY, 'admin-tab');
    clearInquilinoToken();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem(ADMIN_KEY)).toBe('admin-app');
    expect(sessionStorage.getItem(ADMIN_KEY)).toBe('admin-tab');
  });

  it('is the same in a browser tab and in the installed app', () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(display-mode: standalone)' }));
    setInquilinoToken('tenant');
    expect(localStorage.getItem(KEY)).toBe('tenant');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(getInquilinoToken(NOW)).toBe('tenant');
  });

  it('ignores the admin token', () => {
    localStorage.setItem(ADMIN_KEY, 'admin');
    expect(getInquilinoToken(NOW)).toBeNull();
  });
});
