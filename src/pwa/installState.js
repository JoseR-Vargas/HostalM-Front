import { PWA_DISMISSED_KEYS, PWA_DISMISS_DAYS } from '../lib/constants';

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when the page runs inside an installed app (Android/desktop `display-mode`, or iOS `navigator.standalone`). */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  const displayMode = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  return displayMode || window.navigator.standalone === true;
}

/**
 * True on iPhone, iPod and iPad. Every iOS browser runs on Safari's engine and installs through
 * Compartir → «Agregar a inicio». iPadOS reports a Mac user agent, so it is told apart by its touch screen.
 */
export function isIos(navigatorLike = typeof navigator === 'undefined' ? undefined : navigator) {
  if (!navigatorLike) return false;
  const { userAgent = '', platform = '', maxTouchPoints = 0 } = navigatorLike;
  return /iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/**
 * True on Android phones and tablets. Chrome also fires `beforeinstallprompt` on desktop, but the
 * install banner is only for phones (SPEC 04), so the native prompt is offered on Android only.
 */
export function isAndroid(navigatorLike = typeof navigator === 'undefined' ? undefined : navigator) {
  return /Android/i.test(navigatorLike?.userAgent ?? '');
}

function readDismissedAt(app) {
  try {
    const value = localStorage.getItem(PWA_DISMISSED_KEYS[app]);
    const time = value ? Date.parse(value) : NaN;
    return Number.isNaN(time) ? null : time;
  } catch {
    return null;
  }
}

/** True while fewer than 7 days have passed since the last «Ahora no» for `app`. */
export function isDismissed(app, now = new Date()) {
  const dismissedAt = readDismissedAt(app);
  if (dismissedAt === null) return false;
  return now.getTime() - dismissedAt < PWA_DISMISS_DAYS * DAY_MS;
}

/** Remembers «Ahora no» (or a cancelled native dialog) for `app`. Storage errors only lose the reminder. */
export function dismiss(app, now = new Date()) {
  try {
    localStorage.setItem(PWA_DISMISSED_KEYS[app], now.toISOString());
  } catch {
    // Private mode or full storage: the banner simply shows again next time.
  }
}
