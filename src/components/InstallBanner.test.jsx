import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InstallBanner from './InstallBanner';
import { resetInstallPrompt } from '../pwa/useInstallPrompt';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TENANT_PROMPT = 'Instalá Hostal Mayelewoo en tu celular para cargar medidores y vouchers sin buscar el link.';
const TENANT_IOS = 'Para instalar Hostal Mayelewoo, tocá Compartir y después “Agregar a inicio”.';
const ADMIN_PROMPT = 'Instalá Mayelewoo Admin para entrar al panel desde el celular.';
const ADMIN_IOS = 'Para instalar Mayelewoo Admin, tocá Compartir y después “Agregar a inicio”.';

let standalone = false;

function stubUserAgent(userAgent) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

/** Fires `beforeinstallprompt` as if the browser were on `path`; its dialog answers `outcome`. */
function fireInstallPrompt(path, outcome = 'accepted') {
  window.history.replaceState(null, '', path);
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome, platform: 'web' });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <InstallBanner />
    </MemoryRouter>,
  );
}

const banner = () => document.getElementById('installBanner');

beforeEach(() => {
  localStorage.clear();
  standalone = false;
  vi.stubGlobal('matchMedia', (query) => ({ matches: standalone && query === '(display-mode: standalone)' }));
  resetInstallPrompt();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('InstallBanner on Android (beforeinstallprompt)', () => {
  beforeEach(() => stubUserAgent(ANDROID_UA));

  it.each(['/', '/app', '/app/vouchers', '/app/medidores'])('offers the tenant app on %s', (path) => {
    fireInstallPrompt(path);
    renderAt(path);
    expect(screen.getByText(TENANT_PROMPT)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Instalar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeTruthy();
    expect(banner().dataset.app).toBe('inquilinos');
  });

  it.each(['/admin/login', '/admin/dashboard', '/admin/sedes'])('offers the admin app on %s, never the tenant one', (path) => {
    fireInstallPrompt(path);
    renderAt(path);
    expect(screen.getByText(ADMIN_PROMPT)).toBeTruthy();
    expect(screen.queryByText(TENANT_PROMPT)).toBeNull();
  });

  it('shows nothing while the browser has not offered to install', () => {
    renderAt('/app/vouchers');
    expect(banner()).toBeNull();
  });

  it('«Instalar» opens the native dialog and hides the banner when accepted', async () => {
    const event = fireInstallPrompt('/app/vouchers', 'accepted');
    renderAt('/app/vouchers');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(banner()).toBeNull();
    expect(localStorage.getItem('mayelewoo_pwa_dismissed_inquilinos')).toBeNull();
  });

  it('a cancelled native dialog counts as «Ahora no»', async () => {
    fireInstallPrompt('/app/vouchers', 'dismissed');
    renderAt('/app/vouchers');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    });
    expect(banner()).toBeNull();
    expect(localStorage.getItem('mayelewoo_pwa_dismissed_inquilinos')).not.toBeNull();
  });

  it('hides after appinstalled', () => {
    fireInstallPrompt('/app/vouchers');
    renderAt('/app/vouchers');
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(banner()).toBeNull();
  });
});

describe('InstallBanner on iPhone', () => {
  it.each(['/', '/app', '/app/vouchers', '/app/medidores'])('explains Compartir → Agregar a inicio on %s', (path) => {
    stubUserAgent(IPHONE_UA);
    renderAt(path);
    expect(screen.getByText(TENANT_IOS)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Instalar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeTruthy();
  });

  it('explains the admin app on /login', () => {
    stubUserAgent(IPHONE_UA);
    renderAt('/admin/login');
    expect(screen.getByText(ADMIN_IOS)).toBeTruthy();
  });
});

describe('InstallBanner hiding rules', () => {
  it.each(['/admin/login', '/app'])('shows nothing in desktop Chrome even when it offers to install (%s)', (path) => {
    stubUserAgent(DESKTOP_UA);
    fireInstallPrompt(path);
    renderAt(path);
    expect(banner()).toBeNull();
  });

  it('installing the tenant app does not hide the admin banner', () => {
    stubUserAgent(ANDROID_UA);
    fireInstallPrompt('/app');
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    stubUserAgent(IPHONE_UA);
    renderAt('/admin/login');
    expect(screen.getByText(ADMIN_IOS)).toBeTruthy();
  });

  it('never shows inside an installed app', () => {
    stubUserAgent(IPHONE_UA);
    standalone = true;
    renderAt('/app/vouchers');
    expect(banner()).toBeNull();
  });

  it('shows nothing in browsers that cannot install (desktop, Firefox)', () => {
    renderAt('/');
    expect(banner()).toBeNull();
  });

  it('«Ahora no» hides it for 7 days and it shows again after them', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T15:00:00Z'));
    stubUserAgent(IPHONE_UA);
    renderAt('/app/vouchers');
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
    expect(banner()).toBeNull();
    cleanup();

    vi.setSystemTime(new Date('2026-03-22T14:59:59Z'));
    renderAt('/app/vouchers');
    expect(banner()).toBeNull();
    cleanup();

    vi.setSystemTime(new Date('2026-03-22T15:00:00Z'));
    renderAt('/app/vouchers');
    expect(screen.getByText(TENANT_IOS)).toBeTruthy();
  });

  it('dismissing the tenant app does not hide the admin one', () => {
    stubUserAgent(IPHONE_UA);
    renderAt('/app/vouchers');
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
    cleanup();
    renderAt('/admin/login');
    expect(screen.getByText(ADMIN_IOS)).toBeTruthy();
  });

  it('shows no banner on paths outside both apps', () => {
    stubUserAgent(IPHONE_UA);
    renderAt('/unknown');
    expect(banner()).toBeNull();
  });
});
