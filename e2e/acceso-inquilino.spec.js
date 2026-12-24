import { expect, PERFIL_CONFIRMADO, TENANT_TOKEN, TENANT_TOKEN_KEY, test } from './support/fixtures.js';

const PENDING_NOTICE =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';
const PERFIL_PENDIENTE = { ...PERFIL_CONFIRMADO, estado: 'pendiente', unidad: null };
const CARGAS_PATH = '/api/auth/inquilinos/me/cargas';

const sections = (page) => page.getByRole('navigation', { name: 'Secciones para inquilinos' });
const accountLinks = (page) => page.getByRole('navigation', { name: 'Cuenta del inquilino' }).getByRole('link');
const historyRows = (page, title) =>
  page.getByRole('heading', { name: title, level: 3 }).locator('xpath=..').locator('li');
const tenantToken = (page) => page.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);

test.describe('«Inquilino» access and the tenant history (SPEC 16)', () => {
  test('the public menu shows «Inicio» and «Inquilino», and «Inquilino» opens /app', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('header .nav-link')).toHaveText(['Inicio', 'Inquilino']);
    await page.locator('header').getByRole('link', { name: 'Inquilino' }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('/app without a session only offers to register and to sign in', async ({ page, mock }) => {
    await page.goto('/app');
    await expect(page.getByText('Iniciá sesión para cargar tus mediciones y vouchers.')).toBeVisible();
    await expect(accountLinks(page)).toHaveText(['Registrarme como inquilino', 'Iniciar sesión']);
    await expect(sections(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Medidores/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Vouchers/ })).toHaveCount(0);
    expect(mock.calls('GET', CARGAS_PATH)).toHaveLength(0);
  });

  test('a confirmed tenant sees the cards, «Mi perfil» and its latest readings and vouchers', async ({ page, mock, tenantSignIn }) => {
    await tenantSignIn();
    mock.on('GET', CARGAS_PATH, {
      json: {
        success: true,
        data: {
          // Each reading comes with only its id and date (SPEC 18).
          mediciones: [{ _id: 'm1', fechaRegistro: '2026-03-14T14:03:00.000Z' }],
          vouchers: [
            { _id: 'v2', timestamp: '2026-03-10T13:00:00.000Z', monto: 15000.5, ref4: '1234', estado: 'pendiente' },
            { _id: 'v1', timestamp: '2026-03-01T13:00:00.000Z', monto: 20000, ref4: '0042', estado: 'aprobado' },
          ],
        },
      },
    });
    await page.goto('/app');

    await expect(historyRows(page, 'Mis mediciones')).toHaveText(['14/03/2026']);
    await expect(historyRows(page, 'Mis vouchers')).toHaveText([
      '10/03/2026 · $ 15.000,50 · •••• 1234 · Pendiente',
      '01/03/2026 · $ 20.000 · •••• 0042 · Aprobado',
    ]);
    await expect(page.getByText('Elegí qué querés cargar.')).toBeVisible();
    await expect(sections(page).getByRole('link')).toHaveCount(2);
    await expect(accountLinks(page)).toHaveText(['Mi perfil']);
    await expect(page.locator('.app-home img')).toHaveCount(0);
    expect(mock.calls('GET', CARGAS_PATH).map((request) => request.headers.authorization)).toEqual([`Bearer ${TENANT_TOKEN}`]);

    await sections(page).getByRole('link', { name: /Medidores/ }).click();
    await expect(page).toHaveURL(/\/app\/medidores$/);
  });

  test('«Mis mediciones» shows only the load date, without readings, consumption or amount (SPEC 18)', async ({ page, mock, tenantSignIn }) => {
    await tenantSignIn();
    mock.on('GET', CARGAS_PATH, {
      json: {
        success: true,
        data: {
          mediciones: [
            { _id: 'm2', fechaRegistro: '2026-03-14T14:03:00.000Z' },
            { _id: 'm1', fechaRegistro: '2026-02-05T14:03:00.000Z' },
          ],
          vouchers: [],
        },
      },
    });
    await page.goto('/app');

    await expect(historyRows(page, 'Mis mediciones')).toHaveText(['14/03/2026', '05/02/2026']);
    for (const text of ['→', 'kWh', '$']) await expect(historyRows(page, 'Mis mediciones').filter({ hasText: text })).toHaveCount(0);
  });

  test('a confirmed tenant without loads sees the empty history', async ({ page, tenantSignIn }) => {
    await tenantSignIn();
    await page.goto('/app');
    await expect(page.getByText('Todavía no cargaste mediciones.')).toBeVisible();
    await expect(page.getByText('Todavía no cargaste vouchers.')).toBeVisible();
  });

  test('a pending tenant sees the SPEC 08 notice, without cards or history', async ({ page, mock, tenantSignIn }) => {
    await tenantSignIn(PERFIL_PENDIENTE);
    await page.goto('/app');
    await expect(page.getByTestId('carga-notice')).toHaveText(PENDING_NOTICE);
    await expect(accountLinks(page)).toHaveText(['Mi perfil']);
    await expect(sections(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Mis mediciones' })).toHaveCount(0);
    expect(mock.calls('GET', CARGAS_PATH)).toHaveLength(0);
  });

  test('an expired session (401) drops the token and shows the no-session view', async ({ page, mock, tenantSignIn }) => {
    await tenantSignIn();
    mock.on('GET', '/api/auth/inquilinos/me', { status: 401, json: { message: 'Unauthorized', statusCode: 401 } });
    await page.goto('/app');
    await expect(accountLinks(page)).toHaveText(['Registrarme como inquilino', 'Iniciar sesión']);
    await expect(page.getByText('Iniciá sesión para cargar tus mediciones y vouchers.')).toBeVisible();
    await expect(sections(page)).toHaveCount(0);
    expect(await tenantToken(page)).toBeNull();
  });
});
