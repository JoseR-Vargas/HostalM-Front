import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './registerServiceWorker';

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.serviceWorker;
});

function stubServiceWorker(register = vi.fn().mockResolvedValue({})) {
  Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
  return register;
}

describe('registerServiceWorker', () => {
  it('does nothing outside the production build', () => {
    const register = stubServiceWorker();
    expect(registerServiceWorker({ enabled: false })).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });

  it('registers /sw.js with scope / in production', () => {
    const register = stubServiceWorker();
    expect(registerServiceWorker({ enabled: true })).toBe(true);
    // jsdom has already finished loading, so it registers right away.
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('logs and ignores a failed registration', async () => {
    const error = new Error('blocked');
    stubServiceWorker(vi.fn().mockRejectedValue(error));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    registerServiceWorker({ enabled: true });
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith('No se pudo registrar el service worker:', error));
  });

  it('does nothing when the browser has no service workers', () => {
    expect(registerServiceWorker({ enabled: true })).toBe(false);
  });
});
