import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismiss, isAndroid, isDismissed, isIos, isStandalone } from './installState';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

const DAY = 24 * 60 * 60 * 1000;

function stubDisplayMode(standalone) {
  vi.stubGlobal('matchMedia', (query) => ({ matches: standalone && query === '(display-mode: standalone)' }));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  delete window.navigator.standalone;
});

describe('isStandalone', () => {
  it('is true inside an installed app (display-mode: standalone)', () => {
    stubDisplayMode(true);
    expect(isStandalone()).toBe(true);
  });

  it('is true inside an app added to the iOS home screen (navigator.standalone)', () => {
    stubDisplayMode(false);
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    expect(isStandalone()).toBe(true);
  });

  it('is false in a browser tab', () => {
    stubDisplayMode(false);
    expect(isStandalone()).toBe(false);
  });
});

describe('isIos', () => {
  it('detects an iPhone', () => {
    expect(isIos({ userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true);
  });

  it('detects an iPad that reports a Mac user agent', () => {
    expect(isIos({ userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
  });

  it('is false on Android and on a desktop Mac', () => {
    expect(isIos({ userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false);
    expect(isIos({ userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
  });
});

describe('isAndroid', () => {
  it('detects Android and nothing else', () => {
    expect(isAndroid({ userAgent: ANDROID_UA })).toBe(true);
    expect(isAndroid({ userAgent: IPHONE_UA })).toBe(false);
    expect(isAndroid({ userAgent: MAC_UA })).toBe(false);
    expect(isAndroid(undefined)).toBe(false);
  });
});

describe('dismiss / isDismissed', () => {
  const now = new Date('2026-03-15T15:00:00Z');

  it('is not dismissed before «Ahora no»', () => {
    expect(isDismissed('inquilinos', now)).toBe(false);
  });

  it('stays dismissed for 7 days and shows again after them', () => {
    dismiss('inquilinos', now);
    expect(localStorage.getItem('mayelewoo_pwa_dismissed_inquilinos')).toBe('2026-03-15T15:00:00.000Z');
    expect(isDismissed('inquilinos', now)).toBe(true);
    expect(isDismissed('inquilinos', new Date(now.getTime() + 7 * DAY - 1))).toBe(true);
    expect(isDismissed('inquilinos', new Date(now.getTime() + 7 * DAY))).toBe(false);
  });

  it('keeps each app separate', () => {
    dismiss('admin', now);
    expect(isDismissed('admin', now)).toBe(true);
    expect(isDismissed('inquilinos', now)).toBe(false);
  });

  it('ignores a stored value that is not a date', () => {
    localStorage.setItem('mayelewoo_pwa_dismissed_admin', 'garbage');
    expect(isDismissed('admin', now)).toBe(false);
  });
});
