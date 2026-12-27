import { fakePng } from './support/files.js';
import { installAdminApi } from './support/admin-api.js';
import { expect, FAKE_TOKEN, TENANT_TOKEN, test } from './support/fixtures.js';
import { savedReading } from './support/mock-api.js';
import { fileParts, textFields } from './support/multipart.js';

// SPEC 17: the previous reading comes from the stay's chain (GET /api/calculos-medidor/anterior).
const PAGE = '/app/medidores';
const PREVIA = { inicial: false, medicionAnterior: 2.45, origen: 'previa', fecha: '2026-03-10T14:03:00.000Z', yaCargoEsteMes: false };

const anteriorAnswer = (data) => ({ json: { success: true, data } });

/** Collects (and accepts) every alert the page opens. */
function collectDialogs(page) {
  const messages = [];
  page.on('dialog', (dialog) => {
    messages.push(dialog.message());
    dialog.accept();
  });
  return messages;
}

test.describe('chained previous reading in /app/medidores (SPEC 17)', () => {
  test.beforeEach(async ({ tenantSignIn }) => {
    await tenantSignIn();
  });

  test('the first reading asks for the initial reading and both photos', async ({ page, mock }) => {
    await page.goto(PAGE);

    await expect(page.getByLabel('Medición inicial *')).toBeVisible();
    await expect(page.getByText('Es la lectura del medidor al empezar tu estadía. Se carga una sola vez.')).toBeVisible();
    await expect(page.locator('#fotoAnteriorGroup h4')).toHaveText('Foto de la medición inicial *');
    await expect(page.getByLabel('Medición del mes actual *')).toBeVisible();

    await page.getByLabel('Medición inicial *').fill('00.00');
    await page.getByLabel('Medición del mes actual *').fill('02.45');
    await expect(page.locator('#consumoCalculado')).toHaveText('2.5 kWh');
    await page.locator('#fotoAnterior').setInputFiles(fakePng('inicial.png'));
    await page.locator('#fotoActual').setInputFiles(fakePng('actual.png'));
    await page.locator('#submitBtn').click();

    await expect(page.locator('#modalAmount')).toHaveText('2.5 kWh');
    const [anterior] = mock.calls('GET', '/api/calculos-medidor/anterior');
    expect([anterior.search, anterior.headers.authorization]).toEqual(['', `Bearer ${TENANT_TOKEN}`]);
    const [request] = mock.calls('POST', '/api/calculos-medidor');
    expect(textFields(request.multipart)).toMatchObject({ medicionAnterior: '0', medicionActual: '2.45' });
    expect(fileParts(request.multipart).map((file) => [file.name, file.filename])).toEqual([
      ['fotoAnterior', 'inicial.png'],
      ['fotoActual', 'actual.png'],
    ]);

    await page.locator('.close-modal').click();
    await expect(page.getByText('Ya cargaste la medición de este mes.')).toBeVisible();
  });

  test('the next reading shows the previous one fixed and asks only for the current reading and its photo', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor/anterior', anteriorAnswer(PREVIA));
    mock.on('POST', '/api/calculos-medidor', (request) => ({ status: 201, json: { success: true, data: savedReading(request, 2.45) } }));
    await page.goto(PAGE);

    await expect(page.getByTestId('medicion-anterior')).toHaveText('Medición anterior: 2.45 (del 10/03/2026)');
    await expect(page.locator('#medicionAnterior')).toHaveCount(0);
    await expect(page.locator('#fotoAnterior')).toHaveCount(0);
    await expect(page.locator('.photo-upload-group')).toHaveCount(1);

    // Lower than the previous reading: flagged, nothing sent.
    await page.getByLabel('Medición del mes actual *').fill('2.44');
    await page.locator('#fotoActual').setInputFiles(fakePng('actual.png'));
    await page.locator('#submitBtn').click();
    await expect(page.getByText('La medición actual no puede ser menor que la anterior (2.45)')).toBeVisible();
    expect(mock.calls('POST', '/api/calculos-medidor')).toHaveLength(0);

    await page.getByLabel('Medición del mes actual *').fill('4.48');
    await expect(page.locator('#consumoCalculado')).toHaveText('2.0 kWh');
    await page.locator('#submitBtn').click();

    await expect(page.locator('#modalAmount')).toHaveText('2.0 kWh');
    const [request] = mock.calls('POST', '/api/calculos-medidor');
    expect(request.multipart.map((part) => part.name)).toEqual(['nombre', 'apellido', 'dni', 'habitacion', 'medicionActual', 'fotoActual']);
    expect(textFields(request.multipart).medicionActual).toBe('4.48');
  });

  test('a second reading in the same month is blocked', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor/anterior', anteriorAnswer({ ...PREVIA, yaCargoEsteMes: true }));
    await page.goto(PAGE);

    await expect(page.getByText('Ya cargaste la medición de este mes.')).toBeVisible();
    await expect(page.locator('#calculatorForm')).toHaveCount(0);
    expect(mock.calls('POST', '/api/calculos-medidor')).toHaveLength(0);
  });

  test('a load the backend rejects as the second of the month shows its message', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor/anterior', anteriorAnswer(PREVIA));
    mock.on('POST', '/api/calculos-medidor', { status: 409, json: { success: false, message: 'Ya cargaste la medición de este mes' } });
    const dialogs = collectDialogs(page);
    await page.goto(PAGE);
    await page.getByLabel('Medición del mes actual *').fill('4.48');
    await page.locator('#fotoActual').setInputFiles(fakePng('actual.png'));
    await page.locator('#submitBtn').click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toContain('Detalle: Ya cargaste la medición de este mes');
    await expect(page.locator('#resultModal')).not.toHaveClass(/show/);
  });

  test('when the previous reading does not load, says so instead of showing the form', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor/anterior', { status: 500, json: { message: 'boom' } });
    await page.goto(PAGE);

    await expect(page.getByRole('alert')).toHaveText('No se pudo cargar la medición anterior.');
    await expect(page.locator('#calculatorForm')).toHaveCount(0);
  });
});

test.describe('«Corregir lectura anterior» in /admin/inquilinos (SPEC 17)', () => {
  test.beforeEach(async ({ mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
  });

  test('a confirmed tenant has it; a pending one does not', async ({ page }) => {
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await expect(page.getByRole('menuitem', { name: 'Corregir lectura anterior de Jennifer Martínez' })).toBeVisible();
    // Close it first: the open menu could cover the next row's button.
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await expect(page.getByRole('menuitem', { name: 'Borrar Ana Paz' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Corregir lectura anterior/ })).toHaveCount(0);
  });

  test('the correction shows up in the tenant\'s next load', async ({ page, mock, tenantSignIn }) => {
    // The stay keeps the correction until its next reading.
    let lecturaCorregida = null;
    mock.on('PATCH', '/api/inquilinos/:id/lectura-anterior', (request) => {
      lecturaCorregida = { ...request.json, fecha: '2026-03-15T15:00:00.000Z' };
      return { json: { success: true, data: { lecturaCorregida } } };
    });
    mock.on('GET', '/api/calculos-medidor/anterior', () =>
      anteriorAnswer(
        lecturaCorregida
          ? { ...PREVIA, medicionAnterior: lecturaCorregida.valor, origen: 'correccion', fecha: lecturaCorregida.fecha }
          : PREVIA,
      ),
    );

    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Corregir lectura anterior de Jennifer Martínez' }).click();
    const modal = page.locator('#inquilinosModal');
    await expect(modal.locator('#inquilinosModalTitle')).toHaveText('Corregir lectura anterior');
    await expect(modal.getByText('Jennifer Martínez · Habitación 4')).toBeVisible();

    // Both fields are required.
    await modal.getByRole('button', { name: 'Guardar' }).click();
    await expect(modal.getByText('Ingresá una lectura válida')).toBeVisible();
    await expect(modal.getByText('Escribí el motivo de la corrección')).toBeVisible();
    expect(mock.calls('PATCH', '/api/inquilinos/:id/lectura-anterior')).toHaveLength(0);

    await modal.getByLabel('Lectura anterior *').fill('2,40');
    await modal.getByLabel('Motivo *').fill('La lectura de marzo estaba mal');
    await modal.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByText('La próxima medición va a usar 2.4 como anterior.')).toBeVisible();
    await expect(modal).not.toHaveClass(/show/);
    const [request] = mock.calls('PATCH', '/api/inquilinos/:id/lectura-anterior');
    expect([request.path, request.headers.authorization, request.json]).toEqual([
      '/api/inquilinos/i1/lectura-anterior',
      `Bearer ${FAKE_TOKEN}`,
      { valor: 2.4, motivo: 'La lectura de marzo estaba mal' },
    ]);

    // The tenant's next load uses it.
    await tenantSignIn();
    await page.goto(PAGE);
    await expect(page.getByTestId('medicion-anterior')).toHaveText('Medición anterior: 2.4 (corregida por el hostal el 15/03/2026)');
  });

  test('the admin load for a tenant that already has this month\'s reading shows the notice', async ({ page, mock }) => {
    mock.on('GET', '/api/calculos-medidor/anterior', anteriorAnswer({ ...PREVIA, yaCargoEsteMes: true }));
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Cargar medición de Jennifer Martínez' }).click();

    const modal = page.locator('#cargaModal');
    await expect(modal.getByText('Este inquilino ya tiene la medición de este mes.')).toBeVisible();
    await expect(modal.locator('#calculatorForm')).toHaveCount(0);
    const [anterior] = mock.calls('GET', '/api/calculos-medidor/anterior');
    expect([anterior.search, anterior.headers.authorization]).toEqual(['?inquilinoId=i1', `Bearer ${FAKE_TOKEN}`]);
  });
});
