import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { resetInstallPrompt, useInstallPrompt } from './useInstallPrompt';

/** A fake `beforeinstallprompt` event whose dialog answers `outcome`. */
function fireInstallPrompt(outcome = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome, platform: 'web' });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/app/vouchers');
  resetInstallPrompt();
});
afterEach(cleanup);

describe('useInstallPrompt', () => {
  it('cannot install until the browser fires beforeinstallprompt', () => {
    const { result } = renderHook(() => useInstallPrompt('inquilinos'));
    expect(result.current.canInstall).toBe(false);

    const event = fireInstallPrompt();
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.canInstall).toBe(true);
  });

  it('keeps the prompt for the app of the page where it was fired', () => {
    const { result } = renderHook(() => useInstallPrompt('admin'));
    fireInstallPrompt();
    expect(result.current.canInstall).toBe(false);
  });

  it('install() opens the native dialog once and reports an accepted install', async () => {
    const { result } = renderHook(() => useInstallPrompt('inquilinos'));
    const event = fireInstallPrompt('accepted');

    let outcome;
    await act(async () => {
      outcome = await result.current.install();
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(result.current.canInstall).toBe(false);
    expect(result.current.installed).toBe(true);

    await act(async () => {
      outcome = await result.current.install();
    });
    expect(outcome).toBe('unavailable');
  });

  it('reports a cancelled dialog as dismissed', async () => {
    const { result } = renderHook(() => useInstallPrompt('inquilinos'));
    fireInstallPrompt('dismissed');
    let outcome;
    await act(async () => {
      outcome = await result.current.install();
    });
    expect(outcome).toBe('dismissed');
    expect(result.current.installed).toBe(false);
  });

  it('marks the app installed on appinstalled', () => {
    const { result } = renderHook(() => useInstallPrompt('inquilinos'));
    fireInstallPrompt();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.canInstall).toBe(false);
    expect(result.current.installed).toBe(true);
  });
});
