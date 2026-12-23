import { expect, test } from './support/fixtures.js';
import { E2E_GOOGLE_CLIENT_ID, GOOGLE_OFF_URL, GOOGLE_ON_URL } from './support/servers.js';

const TENANT_TOKEN_KEY = 'mayelewoo_inquilino_token';
const PENDING_TEXT = 'Tu registro está pendiente de confirmación por el hostal.';
const GOOGLE_REGISTRO_KEY = 'mayelewoo_registro_google';

/** Stateful stand-in for the tenant account API of SPEC 05 (one sede, accounts kept in memory). */
function installTenantApi(mock) {
  const sede = { _id: 's1', nombre: 'Hostal Mayelewoo' };
  const accounts = [];
  const perfilOf = (account) => ({
    nombre: account.nombre,
    apellido: account.apellido,
    dni: account.dni,
    email: account.email,
    estado: 'pendiente',
    sede,
    unidad: null,
    fechaEntrada: '2026-03-15',
  });
  const session = (account, status = 200) => ({
    status,
    json: { success: true, message: 'ok', data: { access_token: `token-${account.email}`, perfil: perfilOf(account) } },
  });

  mock.on('GET', '/api/sedes/opciones', { json: { success: true, data: [sede] } });
  mock.on('POST', '/api/auth/inquilinos/registro', (request) => {
    if (accounts.some((a) => a.email === request.json.email)) {
      return { status: 409, json: { success: false, message: 'Ya hay una cuenta con ese correo' } };
    }
    const account = { ...request.json };
    accounts.push(account);
    return session(account, 201);
  });
  mock.on('POST', '/api/auth/inquilinos/login', (request) => {
    const account = accounts.find((a) => a.email === request.json.email && a.password === request.json.password);
    return account ? session(account) : { status: 401, json: { success: false, message: 'Credenciales incorrectas' } };
  });
  mock.on('POST', '/api/auth/google', {
    json: { success: true, data: { registroToken: 'reg-token', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' } },
  });
  mock.on('POST', '/api/auth/inquilinos/registro/google', (request) => {
    const account = { ...request.json, email: 'ana@gmail.com' };
    accounts.push(account);
    return session(account, 201);
  });
  mock.on('GET', '/api/auth/inquilinos/me', (request) => {
    const account = accounts.find((a) => request.headers.authorization === `Bearer token-${a.email}`);
    return account
      ? { json: { success: true, data: perfilOf(account) } }
      : { status: 401, json: { message: 'Unauthorized', statusCode: 401 } };
  });
  return accounts;
}

const tenantToken = (page) => page.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);
const perfilRow = (page, label) => page.locator('[data-testid="perfil"] div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');

test.describe('tenant registration and login (SPEC 05)', () => {
  test('a tenant registers with a password, sees the pending profile, signs out and signs in again', async ({ page, mock }) => {
    installTenantApi(mock);
    await page.goto('/app');
    await expect(page.getByRole('navigation', { name: 'Cuenta del inquilino' }).getByRole('link')).toHaveText([
      'Registrarme como inquilino',
      'Iniciar sesión',
    ]);
    await page.getByRole('link', { name: 'Registrarme como inquilino' }).click();

    await expect(page).toHaveURL(/\/app\/registro$/);
    await expect(page.getByRole('heading', { name: 'Registrarme como inquilino' })).toBeVisible();
    await expect(page.getByLabel('Sede')).toHaveValue('s1');
    await expect(page.getByLabel('Sede').locator('option:checked')).toHaveText('Hostal Mayelewoo');

    await page.getByLabel('Nombre').fill('Ana');
    await page.getByLabel('Apellido').fill('Paz');
    await page.getByLabel('DNI').fill('30111222');
    await page.getByLabel('Correo electrónico').fill('ana@example.com');
    await page.getByLabel('Contraseña').fill('1234567');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('La contraseña debe tener entre 8 y 72 caracteres')).toBeVisible();
    expect(mock.calls('POST', '/api/auth/inquilinos/registro')).toHaveLength(0);

    await page.getByLabel('Contraseña').fill('12345678');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page).toHaveURL(/\/app\/perfil$/);
    await expect(page.getByText(PENDING_TEXT)).toBeVisible();
    await expect(perfilRow(page, 'Fecha de registro')).toHaveText('15/03/2026');
    await expect(perfilRow(page, 'Unidad')).toHaveText('Sin unidad');
    await expect(perfilRow(page, 'Estado')).toHaveText('Pendiente');
    expect(mock.calls('POST', '/api/auth/inquilinos/registro').map((r) => r.json)).toEqual([
      { nombre: 'Ana', apellido: 'Paz', dni: '30111222', email: 'ana@example.com', password: '12345678', sedeId: 's1' },
    ]);
    expect(await tenantToken(page)).toBe('token-ana@example.com');

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/app$/);
    expect(await tenantToken(page)).toBeNull();

    await page.getByRole('link', { name: 'Iniciar sesión' }).click();
    await page.getByLabel('Correo electrónico').fill('ana@example.com');
    await page.getByLabel('Contraseña').fill('equivocada');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('alert')).toHaveText('Credenciales incorrectas');

    await page.getByLabel('Contraseña').fill('12345678');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/app\/perfil$/);
    await expect(page.getByText(PENDING_TEXT)).toBeVisible();

    await page.goto('/app');
    await expect(page.getByRole('navigation', { name: 'Cuenta del inquilino' }).getByRole('link')).toHaveText(['Mi perfil']);
  });

  test('registering an email that already has an account shows the 409 message', async ({ page, mock }) => {
    const accounts = installTenantApi(mock);
    accounts.push({ nombre: 'Otra', apellido: 'Persona', dni: '1', email: 'ana@example.com', password: 'xxxxxxxx' });
    await page.goto('/app/registro');
    await page.getByLabel('Nombre').fill('Ana');
    await page.getByLabel('Apellido').fill('Paz');
    await page.getByLabel('DNI').fill('30111222');
    await page.getByLabel('Correo electrónico').fill('ana@example.com');
    await page.getByLabel('Contraseña').fill('12345678');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page.getByRole('alert')).toHaveText('Ya hay una cuenta con ese correo');
    await expect(page).toHaveURL(/\/app\/registro$/);
    expect(await tenantToken(page)).toBeNull();
  });

  test('without a session the profile opens the login', async ({ page }) => {
    await page.goto('/app/perfil');
    await expect(page).toHaveURL(/\/app\/login$/);
  });

  test('«Completá tu perfil» keeps the Google data after a reload and finishes as pending', async ({ page, mock, context }) => {
    installTenantApi(mock);
    await context.addInitScript(
      ({ key, data }) => {
        if (!sessionStorage.getItem('__e2e_google_seeded')) {
          sessionStorage.setItem(key, JSON.stringify(data));
          sessionStorage.setItem('__e2e_google_seeded', '1');
        }
      },
      { key: GOOGLE_REGISTRO_KEY, data: { registroToken: 'reg-token', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' } },
    );
    await page.goto('/app/registro/google');
    await page.reload();

    await expect(page.getByRole('heading', { name: 'Completá tu perfil' })).toBeVisible();
    await expect(page.getByLabel('Nombre')).toHaveValue('Ana');
    await expect(page.getByLabel('Apellido')).toHaveValue('Paz');
    await expect(page.getByText('ana@gmail.com')).toBeVisible();
    await page.getByLabel('DNI').fill('30111222');
    await page.getByRole('button', { name: 'Terminar registro' }).click();

    await expect(page).toHaveURL(/\/app\/perfil$/);
    await expect(page.getByText(PENDING_TEXT)).toBeVisible();
    expect(mock.calls('POST', '/api/auth/inquilinos/registro/google').map((r) => r.json)).toEqual([
      { registroToken: 'reg-token', nombre: 'Ana', apellido: 'Paz', dni: '30111222', sedeId: 's1' },
    ]);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), GOOGLE_REGISTRO_KEY)).toBeNull();
  });

  // The Google client id is baked into the bundle: each case runs on a server started with a known value
  // (e2e/support/servers.js), so the result does not depend on the local `.env`.
  test.describe('on a server without VITE_GOOGLE_CLIENT_ID', () => {
    test.use({ baseURL: GOOGLE_OFF_URL });

    test('without VITE_GOOGLE_CLIENT_ID there is no Google button and nothing is loaded from Google', async ({ page, mock }) => {
      installTenantApi(mock);
      await page.goto('/app/registro');
      await expect(page.getByRole('button', { name: 'Crear cuenta' })).toBeVisible();
      await expect(page.getByTestId('google-signin')).toHaveCount(0);
      await page.goto('/app/login');
      await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
      await expect(page.getByTestId('google-signin')).toHaveCount(0);
      expect(mock.requests.filter((r) => r.origin === 'https://accounts.google.com')).toEqual([]);
    });
  });

  test.describe('on a server with VITE_GOOGLE_CLIENT_ID', () => {
    test.use({ baseURL: GOOGLE_ON_URL });

    test('«Continuar con Google» the first time leads to «Completá tu perfil» with the Google name', async ({ page, mock }) => {
      installTenantApi(mock);
      // Stand-in for Google Identity Services: its button returns a fake ID token.
      await page.route('https://accounts.google.com/gsi/client', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `window.google = { accounts: { id: {
            initialize(config) { window.__gsiConfig = config; },
            renderButton(element) {
              const button = document.createElement('button');
              button.type = 'button';
              button.textContent = 'Continuar con Google';
              button.onclick = () => window.__gsiConfig.callback({ credential: 'fake-google-id-token' });
              element.appendChild(button);
            },
          } } };`,
        }),
      );
      await page.goto('/app/registro');
      await page.getByRole('button', { name: 'Continuar con Google' }).click();

      await expect(page).toHaveURL(/\/app\/registro\/google$/);
      await expect(page.getByRole('heading', { name: 'Completá tu perfil' })).toBeVisible();
      await expect(page.getByLabel('Nombre')).toHaveValue('Ana');
      await expect(page.getByLabel('Apellido')).toHaveValue('Paz');
      expect(mock.calls('POST', '/api/auth/google').map((r) => r.json)).toEqual([{ credential: 'fake-google-id-token' }]);
      expect(await page.evaluate(() => window.__gsiConfig.client_id)).toBe(E2E_GOOGLE_CLIENT_ID);
    });
  });
});
