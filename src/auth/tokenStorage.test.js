import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearToken, getToken, readTokenExpiry, setToken } from './tokenStorage';

const KEY = 'mayelewoo_admin_token';
const NOW = Date.parse('2026-03-15T15:00:00Z');

/** Unsigned JWT with the given payload (the signature is never checked on the client). */
function jwt(payload) {
  const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

const stubStandalone = (standalone) =>
  vi.stubGlobal('matchMedia', (query) => ({ matches: standalone && query === '(display-mode: standalone)' }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('tokenStorage in a browser tab', () => {
  beforeEach(() => stubStandalone(false));

  it('keeps the token in sessionStorage, as before', () => {
    setToken('abc');
    expect(sessionStorage.getItem(KEY)).toBe('abc');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(getToken(NOW)).toBe('abc');
    clearToken();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});

describe('tokenStorage inside the installed app', () => {
  beforeEach(() => stubStandalone(true));

  it('keeps the token in localStorage, so it survives closing the app', () => {
    setToken('abc');
    expect(localStorage.getItem(KEY)).toBe('abc');
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(getToken(NOW)).toBe('abc');
    clearToken();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps a JWT that has not expired', () => {
    const token = jwt({ sub: 'admin', exp: NOW / 1000 + 60 });
    setToken(token);
    expect(getToken(NOW)).toBe(token);
  });

  it('drops a JWT whose exp has passed', () => {
    setToken(jwt({ sub: 'admin', exp: NOW / 1000 - 1 }));
    expect(getToken(NOW)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('tokenStorage keeps the browser tab and the installed app apart', () => {
  it('a browser tab ignores the installed app token, and the other way round', () => {
    localStorage.setItem(KEY, 'app');
    sessionStorage.setItem(KEY, 'tab');
    stubStandalone(false);
    expect(getToken(NOW)).toBe('tab');
    clearToken();
    expect(localStorage.getItem(KEY)).toBe('app');

    stubStandalone(true);
    sessionStorage.setItem(KEY, 'tab');
    expect(getToken(NOW)).toBe('app');
  });

  it('dropping an expired app token leaves the browser tab token alone', () => {
    stubStandalone(true);
    localStorage.setItem(KEY, jwt({ exp: NOW / 1000 - 60 }));
    sessionStorage.setItem(KEY, 'tab');
    expect(getToken(NOW)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBe('tab');
  });

  it('drops a JWT that expires exactly now', () => {
    stubStandalone(true);
    setToken(jwt({ exp: NOW / 1000 }));
    expect(getToken(NOW)).toBeNull();
  });
});

describe('readTokenExpiry', () => {
  it('reads exp from a base64url JWT payload', () => {
    // «~~~» encodes to base64 with «+», which base64url turns into «-».
    expect(readTokenExpiry(jwt({ name: '~~~', exp: 1773586800 }))).toBe(1773586800);
  });

  it('returns null for tokens that are not readable JWTs', () => {
    expect(readTokenExpiry('fake-e2e-token')).toBeNull();
    expect(readTokenExpiry('a.not-base64!.c')).toBeNull();
    expect(readTokenExpiry(jwt({ sub: 'admin' }))).toBeNull();
  });
});
