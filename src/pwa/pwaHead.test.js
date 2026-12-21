import { beforeEach, describe, expect, it } from 'vitest';
import { applyPwaHead } from './pwaHead';

const href = (rel) => document.head.querySelector(`link[rel="${rel}"]`)?.getAttribute('href');
const appleTitle = () =>
  document.head.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content');

beforeEach(() => {
  document.head.innerHTML = '';
});

describe('applyPwaHead', () => {
  it('creates the manifest link and the iOS tags when the page has none', () => {
    applyPwaHead('admin');
    expect(href('manifest')).toBe('/manifest-admin.webmanifest');
    expect(href('apple-touch-icon')).toBe('/icons/admin-apple-180.png');
    expect(appleTitle()).toBe('MW Admin');
  });

  it('switches the existing tags between the two apps without duplicating them', () => {
    document.head.innerHTML =
      '<link rel="manifest" href="/manifest-inquilinos.webmanifest">' +
      '<link rel="apple-touch-icon" href="/icons/inquilinos-apple-180.png">' +
      '<meta name="apple-mobile-web-app-title" content="Mayelewoo">';

    applyPwaHead('admin');
    applyPwaHead('inquilinos');

    expect(document.head.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
    expect(href('manifest')).toBe('/manifest-inquilinos.webmanifest');
    expect(href('apple-touch-icon')).toBe('/icons/inquilinos-apple-180.png');
    expect(appleTitle()).toBe('Mayelewoo');
  });

  it('ignores an unknown app', () => {
    applyPwaHead('nope');
    expect(href('manifest')).toBeUndefined();
  });
});
