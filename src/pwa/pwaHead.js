import { PWA_APPS } from './pwaApps';

/** Returns the `<head>` element matching `selector`, creating it with `attributes` when missing. */
function ensureHeadElement(tag, selector, attributes) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    document.head.appendChild(element);
  }
  return element;
}

/** Sets `attribute` only when it changes, so browsers do not re-check an unchanged manifest. */
function setIfChanged(element, attribute, value) {
  if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
}

/**
 * Points the `<head>` at one of the two apps: the manifest (Android, iOS 16.4+), and the
 * `apple-touch-icon` and `apple-mobile-web-app-title` that iOS uses for «Agregar a inicio».
 */
export function applyPwaHead(app) {
  const config = PWA_APPS[app];
  if (!config) return;

  setIfChanged(ensureHeadElement('link', 'link[rel="manifest"]', { rel: 'manifest' }), 'href', config.manifest);
  setIfChanged(
    ensureHeadElement('link', 'link[rel="apple-touch-icon"]', { rel: 'apple-touch-icon' }),
    'href',
    config.appleIcon,
  );
  setIfChanged(
    ensureHeadElement('meta', 'meta[name="apple-mobile-web-app-title"]', { name: 'apple-mobile-web-app-title' }),
    'content',
    config.appleTitle,
  );
}
