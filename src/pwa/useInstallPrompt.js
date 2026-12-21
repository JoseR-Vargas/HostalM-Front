import { useCallback, useSyncExternalStore } from 'react';
import { appForPath } from './pwaApps';

/**
 * Android/Chrome install prompt (SPEC 04). The browser fires `beforeinstallprompt` only while the app of the
 * linked manifest is not installed, often before React renders, so the event is captured at module load.
 * Each saved event remembers which app it belongs to: the manifest changes with the route.
 */
let state = { prompt: null, app: null, installed: false };
const listeners = new Set();

function setState(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function handleBeforeInstallPrompt(event) {
  // Keep Chrome's own mini-infobar away; the banner offers the install instead.
  event.preventDefault();
  setState({ prompt: event, app: appForPath(window.location.pathname), installed: false });
}

function handleAppInstalled() {
  setState({ prompt: null, app: null, installed: true });
}

/** Attaches the window listeners once. Called at module load; exported for tests. */
export function listenForInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.removeEventListener('appinstalled', handleAppInstalled);
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
}

/** Forgets any saved prompt. Tests only. */
export function resetInstallPrompt() {
  state = { prompt: null, app: null, installed: false };
  listeners.forEach((listener) => listener());
}

listenForInstallPrompt();

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;

/**
 * `{ canInstall, installed, install }` for `app`.
 * - `canInstall`: the browser offered to install this app and the offer has not been used yet.
 * - `installed`: the browser reported `appinstalled` during this visit.
 * - `install()`: opens the native dialog and resolves to `'accepted'`, `'dismissed'` or `'unavailable'`.
 */
export function useInstallPrompt(app) {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const canInstall = Boolean(current.prompt) && current.app === app;

  const install = useCallback(async () => {
    const { prompt } = state;
    if (!prompt || state.app !== app) return 'unavailable';
    // A saved prompt can only be shown once.
    setState({ prompt: null, app: null });
    await prompt.prompt();
    const choice = await prompt.userChoice;
    const outcome = choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
    if (outcome === 'accepted') setState({ installed: true });
    return outcome;
  }, [app]);

  return { canInstall, installed: current.installed, install };
}
