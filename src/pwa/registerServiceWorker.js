/**
 * Registers `/sw.js` (scope `/`) after the page loads. Only in the production build: in development the
 * service worker would get in the way of Vite's hot reload. A failed registration only loses the
 * «Sin conexión» page, so it is logged and ignored.
 */
export function registerServiceWorker({ enabled = import.meta.env.PROD } = {}) {
  if (!enabled || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;

  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      console.error('No se pudo registrar el service worker:', error);
    });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
  return true;
}
