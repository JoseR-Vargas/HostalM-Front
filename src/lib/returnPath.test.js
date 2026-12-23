import { describe, expect, it } from 'vitest';
import { safeVolver, volverSearch, withVolver } from './returnPath';

describe('safeVolver (SPEC 08)', () => {
  it('keeps a path of the tenant app', () => {
    expect(safeVolver('/app/medidores')).toBe('/app/medidores');
    expect(safeVolver('/app/vouchers')).toBe('/app/vouchers');
  });

  it('rejects other origins, malformed paths and paths that resolve outside /app/', () => {
    for (const value of [
      '//evil.com',
      '/app%2F..',
      '/app\\evil.com',
      '\\\\evil.com',
      '/appx',
      '/app',
      '/APP/medidores',
      ' /app/medidores',
      'javascript:alert(1)',
      'https://otro.sitio',
      null,
      '',
      '/app/../admin',
      '/app/./../../admin',
    ]) {
      expect(safeVolver(value)).toBe('/app/perfil');
    }
  });

  it('keeps the query and the hash of an allowed path', () => {
    expect(safeVolver('/app/vouchers?x=1#top')).toBe('/app/vouchers?x=1#top');
    expect(safeVolver('/app/./medidores')).toBe('/app/medidores');
  });

  it('sends anything else to /app/perfil', () => {
    for (const value of [
      'https://otro.sitio',
      '//otro.sitio/app/',
      '/admin/dashboard',
      '/app',
      '/apparel',
      'app/medidores',
      '',
      null,
      undefined,
    ]) {
      expect(safeVolver(value)).toBe('/app/perfil');
    }
  });
});

describe('withVolver / volverSearch', () => {
  it('adds the encoded return path to a URL', () => {
    expect(withVolver('/app/login', '/app/medidores')).toBe('/app/login?volver=%2Fapp%2Fmedidores');
  });

  it('adds nothing for the default destination or an unsafe value', () => {
    expect(withVolver('/app/login', '/app/perfil')).toBe('/app/login');
    expect(withVolver('/app/login', 'https://otro.sitio')).toBe('/app/login');
    expect(volverSearch('/app/perfil')).toBe('');
    expect(volverSearch('/app/vouchers')).toBe('?volver=%2Fapp%2Fvouchers');
  });
});
