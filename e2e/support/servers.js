// Dev servers of the e2e run (see playwright.config.js). Every backend is mocked at API_ORIGIN.
import { API_ORIGIN } from './mock-api.js';

/** Main app server. Playwright reuses one already running here (e.g. `npm run dev`), whatever its `.env` says. */
export const APP_URL = 'http://localhost:5173';

/**
 * `VITE_GOOGLE_CLIENT_ID` is baked into the bundle by the dev server, so a test cannot change it, and the main
 * server may have been started with or without it (local `.env`). The Google tests therefore run against two
 * servers Playwright always starts itself with a fixed value: one with a fake client id, one without any. Values
 * in the process environment win over `.env` files in Vite, an empty one included.
 */
export const E2E_GOOGLE_CLIENT_ID = 'e2e-google-client-id';
export const GOOGLE_ON_URL = 'http://localhost:5183';
export const GOOGLE_OFF_URL = 'http://localhost:5184';

function ownedServer(url, googleClientId) {
  return {
    command: `npm run dev -- --port ${new URL(url).port} --strictPort`,
    url,
    // Never reused: a server found on this port could have been started with another value.
    reuseExistingServer: false,
    env: { VITE_GOOGLE_CLIENT_ID: googleClientId, VITE_API_URL: API_ORIGIN },
  };
}

export const WEB_SERVERS = [
  {
    command: `npm run dev -- --port ${new URL(APP_URL).port} --strictPort`,
    url: APP_URL,
    reuseExistingServer: true,
  },
  ownedServer(GOOGLE_ON_URL, E2E_GOOGLE_CLIENT_ID),
  ownedServer(GOOGLE_OFF_URL, ''),
];
