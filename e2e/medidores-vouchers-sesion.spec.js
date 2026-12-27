import { PNG_BUFFER, fakePng } from './support/files.js';
import { installAdminApi } from './support/admin-api.js';
import { expect, FAKE_TOKEN, PERFIL_CONFIRMADO, TENANT_TOKEN, TENANT_TOKEN_KEY, dayOfMonth, test } from './support/fixtures.js';
import { textFields } from './support/multipart.js';
import { GOOGLE_ON_URL } from './support/servers.js';
import { selectPhotos } from './support/voucher-photos.js';

const PENDING_NOTICE =
  'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.';
const PERFIL_PENDIENTE = { ...PERFIL_CONFIRMADO, estado: 'pendiente', unidad: null };

/** Login with a password that answers with a session; the profile answers for that session only. */
function installTenantLogin(mock, perfil = PERFIL_CONFIRMADO) {
  mock.on('POST', '/api/auth/inquilinos/login', { json: { success: true, data: { access_token: TENANT_TOKEN, perfil } } });
  mock.on('GET', '/api/auth/inquilinos/me', (request) =>
    request.headers.authorization === `Bearer ${TENANT_TOKEN}`
      ? { json: { success: true, data: perfil } }
      : { status: 401, json: { message: 'Unauthorized', statusCode: 401 } },
  );
}

async function signInWithPassword(page) {
  await page.getByLabel('Correo electrónico').fill(PERFIL_CONFIRMADO.email);
  await page.getByLabel('Contraseña').fill('secreto123');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

test.describe('meters and vouchers with the tenant session (SPEC 08)', () => {
  for (const [oldLink, tenantPage, form] of [
    ['/vouchers', '/app/vouchers', '#voucherForm'],
    ['/calculator-medidor', '/app/medidores', '#calculatorForm'],
  ]) {
    test(`the old link ${oldLink} without a session goes through the login and comes back to the form`, async ({ page, mock }) => {
      installTenantLogin(mock);
      await page.goto(oldLink);
      await expect(page).toHaveURL(`/app/login?volver=${encodeURIComponent(tenantPage)}`);

      await signInWithPassword(page);

      await expect(page).toHaveURL(tenantPage);
      await expect(page.locator(form)).toBeVisible();
      await expect(page.getByTestId('carga-identity').locator('dd').last()).toHaveText('4');
    });
  }

  test('a return path to another site ends at /app/perfil', async ({ page, mock }) => {
    installTenantLogin(mock);
    await page.goto('/app/login?volver=https://otro.sitio');
    await signInWithPassword(page);
    await expect(page).toHaveURL('/app/perfil');
  });

  test.describe('on a server with VITE_GOOGLE_CLIENT_ID (e2e/support/servers.js)', () => {
    test.use({ baseURL: GOOGLE_ON_URL });

    test('the Google first login keeps the return path until «Completá tu perfil» ends', async ({ page, mock }) => {
      mock.on('GET', '/api/sedes/opciones', { json: { success: true, data: [{ _id: 's1', nombre: 'Hostal Mayelewoo' }] } });
      mock.on('POST', '/api/auth/google', {
        json: { success: true, data: { registroToken: 'reg-token', nombre: 'Ana', apellido: 'Paz', email: 'ana@gmail.com' } },
      });
      mock.on('POST', '/api/auth/inquilinos/registro/google', {
        status: 201,
        json: { success: true, data: { access_token: TENANT_TOKEN, perfil: PERFIL_PENDIENTE } },
      });
      mock.on('GET', '/api/auth/inquilinos/me', { json: { success: true, data: PERFIL_PENDIENTE } });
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

      await page.goto('/app/medidores');
      await expect(page).toHaveURL('/app/login?volver=%2Fapp%2Fmedidores');
      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await expect(page).toHaveURL('/app/registro/google?volver=%2Fapp%2Fmedidores');
      await page.getByLabel('DNI').fill('30111222');
      await page.getByRole('button', { name: 'Terminar registro' }).click();

      await expect(page).toHaveURL('/app/medidores');
      await expect(page.getByText(PENDING_NOTICE)).toBeVisible();
    });
  });

  test('a confirmed tenant loads a reading with its session and the identity of its stay', async ({ page, mock, tenantSignIn }) => {
    await tenantSignIn();
    await page.goto('/app/medidores');
    await page.locator('#medicionAnterior').fill('1000.0');
    await page.locator('#medicionActual').fill('1060.5');
    await page.locator('#fotoAnterior').setInputFiles(fakePng('antes.png'));
    await page.locator('#fotoActual').setInputFiles(fakePng('despues.png'));
    await page.locator('#submitBtn').click();

    await expect(page.locator('#modalAmount')).toHaveText('60.5 kWh');
    const [request] = mock.calls('POST', '/api/calculos-medidor');
    expect(request.headers.authorization).toBe(`Bearer ${TENANT_TOKEN}`);
    expect(textFields(request.multipart)).toMatchObject({ nombre: '[TEST] Ana', dni: '10000001', habitacion: '4' });
  });

  for (const path of ['/app/medidores', '/app/vouchers']) {
    test(`a pending tenant sees the notice instead of the form in ${path}`, async ({ page, tenantSignIn }) => {
      await tenantSignIn(PERFIL_PENDIENTE);
      await page.goto(path);
      await expect(page.getByText(PENDING_NOTICE)).toBeVisible();
      await expect(page.locator('#calculatorForm, #voucherForm')).toHaveCount(0);
    });
  }

  test('a tenant without a current stay sees «No tenés una estadía vigente.»', async ({ page, tenantSignIn }) => {
    await tenantSignIn({ ...PERFIL_PENDIENTE, estado: 'sin_estadia', sede: null });
    await page.goto('/app/vouchers');
    await expect(page.getByText('No tenés una estadía vigente.')).toBeVisible();
    await expect(page.locator('#voucherForm')).toHaveCount(0);
  });

  test('an expired tenant session opens the login and comes back after it', async ({ page, mock, context }) => {
    installTenantLogin(mock);
    await context.addInitScript((key) => {
      if (!sessionStorage.getItem('__e2e_expired')) {
        localStorage.setItem(key, 'expired-token');
        sessionStorage.setItem('__e2e_expired', '1');
      }
    }, TENANT_TOKEN_KEY);
    await page.goto('/app/vouchers');
    await expect(page).toHaveURL('/app/login?volver=%2Fapp%2Fvouchers');
    await signInWithPassword(page);
    await expect(page.locator('#voucherForm')).toBeVisible();
  });
});

test.describe('admin loads from /admin/inquilinos (SPEC 08)', () => {
  test.beforeEach(async ({ mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
  });

  test('a confirmed tenant has «Cargar medición» and «Cargar voucher»; a pending one does not', async ({ page }) => {
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await expect(page.getByRole('menuitem', { name: 'Cargar medición de Jennifer Martínez' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Cargar voucher de Jennifer Martínez' })).toBeVisible();
    // Close it first: the open menu could cover the next row's button.
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await expect(page.getByRole('menuitem', { name: 'Borrar Ana Paz' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Cargar/ })).toHaveCount(0);
  });

  test('the admin loads a reading for the tenant with its token and `inquilinoId`', async ({ page, mock }) => {
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Cargar medición de Jennifer Martínez' }).click();
    const modal = page.locator('#cargaModal');
    await expect(modal.locator('#cargaModalTitle')).toHaveText('Cargar medición');
    await expect(modal.getByText('Jennifer Martínez · Habitación 4')).toBeVisible();
    await expect(modal.getByTestId('carga-identity').locator('dd')).toHaveText([
      'Jennifer',
      'Martínez',
      '12.345.678',
      'jen@example.com',
      '4',
    ]);

    await modal.locator('#medicionAnterior').fill('1000.0');
    await modal.locator('#medicionActual').fill('1060.5');
    await modal.locator('#fotoAnterior').setInputFiles(fakePng('antes.png'));
    await modal.locator('#fotoActual').setInputFiles(fakePng('despues.png'));
    await modal.locator('#submitBtn').click();

    await expect(page.locator('#modalAmount')).toHaveText('60.5 kWh');
    const [request] = mock.calls('POST', '/api/calculos-medidor');
    expect(request.headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    expect(textFields(request.multipart)).toMatchObject({ inquilinoId: 'i1', habitacion: '4' });
  });

  test('the admin loads a voucher and sees why the backend rejects it', async ({ page, mock }) => {
    mock.on('POST', '/api/vouchers', { status: 409, json: { success: false, message: 'La estadía ya terminó' } });
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Cargar voucher de Jennifer Martínez' }).click();
    const modal = page.locator('#cargaModal');
    await expect(modal.locator('#cargaModalTitle')).toHaveText('Cargar voucher');

    await modal.locator('#ref4').fill('1234');
    await modal.locator('#monto').fill('50.000');
    await selectPhotos(page, [fakePng('comprobante.png')]);
    await modal.locator('#submitBtn').click();

    await expect(modal.locator('.voucher-banner')).toHaveText('La estadía ya terminó');
    const [request] = mock.calls('POST', '/api/vouchers');
    expect(request.headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    expect(textFields(request.multipart)).toMatchObject({ inquilinoId: 'i1', hab: '4', ref4: '1234' });
  });
});

test.describe('photos in the admin panel (SPEC 08)', () => {
  test.beforeEach(async ({ signIn }) => {
    await signIn();
  });

  test('voucher photos served by the API and old upload ones are loaded with the admin token', async ({ page, mock }) => {
    mock.on('GET', '/api/vouchers', {
      json: {
        success: true,
        data: [
          { _id: 'v1', nombre: 'Nueva', apellido: 'Carga', timestamp: dayOfMonth(10), files: [{ name: 'nueva.png', url: '/api/vouchers/v1/image/nueva.png' }] },
          { _id: 'v0', nombre: 'Vieja', apellido: 'Carga', timestamp: dayOfMonth(9), fotos: ['vieja.png'] },
        ],
      },
    });
    mock.on('GET', '/api/vouchers/:id/image/:filename', { body: PNG_BUFFER, contentType: 'image/png' });
    await page.goto('/admin/dashboard');

    const nueva = page.locator('tr', { hasText: 'Nueva Carga' }).locator('img');
    await expect(nueva).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => nueva.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    const vieja = page.locator('tr', { hasText: 'Vieja Carga' }).locator('img');
    await expect(vieja).toHaveAttribute('src', /^blob:/);
    expect(mock.calls('GET', '/uploads/vouchers/:name')[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);

    expect(mock.calls('GET', '/api/vouchers')[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    expect(mock.calls('GET', '/api/vouchers/:id/image/:filename')[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);

    await nueva.click();
    await expect(page.locator('#modalImage')).toHaveAttribute('src', /^blob:/);
  });

  test('meter photos are loaded with the admin token, and a failed one says so', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor', {
      json: {
        success: true,
        data: [
          {
            _id: 'c1',
            nombre: 'Ana',
            apellido: 'Prueba',
            dni: '10000001',
            habitacion: '4',
            medicionAnterior: 1000,
            medicionActual: 1060.5,
            consumoCalculado: 60.5,
            fechaRegistro: dayOfMonth(10),
            fotoAnteriorData: { filename: 'a.png' },
            fotoActualData: { filename: 'b.png' },
          },
        ],
      },
    });
    mock.on('GET', '/api/calculos-medidor/:id/foto-actual', { status: 403, json: { message: 'No tenés permiso para esta acción' } });
    await page.goto('/admin/dashboard-calculator');

    const row = page.locator('#calculatorTableBody tr');
    await expect(row.locator('img.foto-medidor-preview')).toHaveAttribute('src', /^blob:/);
    await expect(row.locator('.imagen-error')).toHaveText('No se pudo cargar la foto.');
    for (const kind of ['anterior', 'actual']) {
      expect(mock.calls('GET', `/api/calculos-medidor/:id/foto-${kind}`)[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    }
  });
});
