import { expect, FAKE_TOKEN, FIXED_NOW, TENANT_TOKEN, test } from './support/fixtures.js';
import { realPdf } from './support/files.js';
import { filePayload, textFields } from './support/multipart.js';
import { pickMonth } from './support/receipt-pickers.js';

// SPEC 19: a receipt the admin emails to a tenant picked from the search is also saved for the tenant app, where
// «Mis recibos de alquiler» and «Mis recibos de servicios» open it in the in-app viewer (pdf.js, no download).

// PDF generation (html2canvas + jsPDF) is slow on a busy machine, and this flow builds three of them.
test.describe.configure({ timeout: 180_000 });

const SEND_PATH = '/api/comprobantes/enviar';
const CARGAS_PATH = '/api/auth/inquilinos/me/cargas';
const ARCHIVO_PATH = '/api/auth/inquilinos/me/recibos/:id/archivo';
const STAY_ID = 'i-e2e-1';
const OPTION = '[TEST] Jennifer Martínez · DNI 12.345.678';
const SEDES = [
  {
    _id: 's1',
    nombre: 'Hostal Mayelewoo',
    direccion: 'Humberto Primo 3070',
    activa: true,
    unidades: [
      {
        _id: 'u1',
        tipo: 'habitacion',
        identificador: '4',
        activa: true,
        inquilino: {
          _id: STAY_ID,
          nombre: '[TEST] Jennifer',
          apellido: 'Martínez',
          dni: '12.345.678',
          email: 'jennifer.prueba@example.invalid',
        },
      },
    ],
  },
];

const RENT = { path: '/admin/comprobante-pago', tipo: 'pago', amounts: { monto: '200.000' } };
const SERVICES = { path: '/admin/comprobante-servicios', tipo: 'servicios', amounts: { montoAgua: '5.000', montoLuz: '8.000' } };

const card = (page, title) => page.getByRole('heading', { name: title, level: 3 }).locator('xpath=..');
const viewer = (page) => page.locator('#pdfViewer');

/**
 * A backend that keeps what it is sent: like the real one (SPEC 19), a receipt sent with `inquilinoId` is saved
 * for that stay, with its PDF; one sent without it is only emailed.
 */
function savingBackend(mock) {
  const saved = [];
  mock.on('GET', '/api/sedes', { json: { success: true, data: SEDES } });
  mock.on('POST', SEND_PATH, (request) => {
    const fields = textFields(request.multipart);
    const guardado = fields.inquilinoId === STAY_ID;
    if (guardado) {
      saved.unshift({
        _id: `r${saved.length + 1}`,
        tipo: fields.tipo,
        periodo: fields.periodo,
        // The send time is the test's fixed «now».
        enviadoEn: new Date(FIXED_NOW).toISOString(),
        pdf: filePayload(request.body, request.headers['content-type'], 'file'),
      });
    }
    return { status: 201, json: { success: true, message: 'Comprobante enviado', data: { id: 'email-1', guardado } } };
  });
  const list = (tipo) => saved.filter((r) => r.tipo === tipo).map(({ _id, periodo, enviadoEn }) => ({ _id, periodo, enviadoEn }));
  mock.on('GET', CARGAS_PATH, () => ({
    json: {
      success: true,
      data: { mediciones: [], vouchers: [], recibosAlquiler: list('pago'), recibosServicios: list('servicios') },
    },
  }));
  mock.on('GET', ARCHIVO_PATH, (request) => {
    const recibo = saved.find((r) => request.path.endsWith(`/${r._id}/archivo`));
    if (!recibo) return { status: 404, json: { success: false, message: 'Recibo no encontrado' } };
    return { body: recibo.pdf, contentType: 'application/pdf', headers: { 'content-disposition': 'inline', 'cache-control': 'no-store' } };
  });
  return saved;
}

/** Fills and sends a receipt; `pick` chooses the tenant from the «Cliente» search, otherwise it is typed by hand. */
async function sendReceipt(page, receipt, { pick }) {
  await page.goto(receipt.path);
  if (pick) {
    await page.locator('#cliente').fill('jenn');
    await page.getByRole('option', { name: OPTION, exact: true }).click();
    await expect(page.locator('#email1')).toHaveValue('jennifer.prueba@example.invalid');
  } else {
    await page.locator('#cliente').fill('[TEST] Cliente a mano');
    await page.locator('#propiedad').fill('Humberto Primo 3070 Habitación 9');
    await page.locator('#email1').fill('a.mano@example.invalid');
  }
  await pickMonth(page, 'Marzo');
  for (const [field, value] of Object.entries(receipt.amounts)) await page.locator(`#${field}`).fill(value);

  await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), page.locator('#btnGenerar').click()]);
  await expect(page.locator('#receiptEmailStatus')).toHaveText(/^Comprobante enviado a /, { timeout: 30_000 });
}

test.describe('Sent receipts in the tenant app (SPEC 19)', () => {
  test('receipts sent to a tenant picked from the search show up in their own card and open in the viewer', async ({
    page,
    mock,
    signIn,
    tenantSignIn,
  }) => {
    await signIn();
    await tenantSignIn();
    const saved = savingBackend(mock);

    await sendReceipt(page, RENT, { pick: true });
    await sendReceipt(page, SERVICES, { pick: true });
    await sendReceipt(page, RENT, { pick: false });

    const sends = mock.calls('POST', SEND_PATH);
    expect(sends.map((request) => request.headers.authorization)).toEqual(Array(3).fill(`Bearer ${FAKE_TOKEN}`));
    expect(sends.map((request) => textFields(request.multipart))).toEqual([
      expect.objectContaining({ tipo: 'pago', cliente: '[TEST] Jennifer Martínez', periodo: 'Marzo', inquilinoId: STAY_ID }),
      expect.objectContaining({ tipo: 'servicios', cliente: '[TEST] Jennifer Martínez', periodo: 'Marzo', inquilinoId: STAY_ID }),
      expect.not.objectContaining({ inquilinoId: expect.anything() }),
    ]);
    expect(sends[2].multipart.some((part) => part.name === 'inquilinoId')).toBe(false);
    expect(saved).toHaveLength(2);

    // The tenant: each receipt in its own card, below «Mis vouchers»; the hand-typed one is nowhere.
    await page.goto('/app');
    await expect(page.getByRole('heading', { level: 3 })).toHaveText([
      'Mis mediciones',
      'Mis vouchers',
      'Mis recibos de alquiler',
      'Mis recibos de servicios',
    ]);
    await expect(card(page, 'Mis recibos de alquiler').locator('li')).toHaveText(['Marzo · 15/03/2026']);
    await expect(card(page, 'Mis recibos de servicios').locator('li')).toHaveText(['Marzo · 15/03/2026']);

    let popups = 0;
    let downloads = 0;
    page.context().on('page', () => (popups += 1));
    page.on('download', () => (downloads += 1));

    for (const [title, id] of [
      ['Mis recibos de alquiler', saved.find((r) => r.tipo === 'pago')._id],
      ['Mis recibos de servicios', saved.find((r) => r.tipo === 'servicios')._id],
    ]) {
      await card(page, title).getByRole('button', { name: 'Marzo · 15/03/2026' }).click();
      await expect(viewer(page)).toBeVisible();
      // The PDF the admin emailed, drawn by pdf.js: one canvas per page, nothing to download or open elsewhere.
      await expect(viewer(page).locator('canvas')).toHaveCount(1, { timeout: 30_000 });
      await expect(viewer(page).getByText('Cargando recibo…')).toHaveCount(0);
      await expect(viewer(page).locator('a, iframe, embed, object')).toHaveCount(0);
      await expect(viewer(page).getByText(/descargar/i)).toHaveCount(0);
      expect(mock.calls('GET', ARCHIVO_PATH).at(-1)).toMatchObject({
        path: `/api/auth/inquilinos/me/recibos/${id}/archivo`,
        headers: expect.objectContaining({ authorization: `Bearer ${TENANT_TOKEN}` }),
      });

      await viewer(page).getByRole('button', { name: 'Cerrar' }).click();
      await expect(viewer(page)).toHaveCount(0);
    }
    expect(popups).toBe(0);
    expect(downloads).toBe(0);
  });

  test('the viewer draws every page of the receipt, and shows the error when it cannot be opened', async ({
    page,
    mock,
    tenantSignIn,
  }) => {
    await tenantSignIn();
    mock.on('GET', CARGAS_PATH, {
      json: {
        success: true,
        data: {
          mediciones: [],
          vouchers: [],
          recibosAlquiler: [{ _id: 'r2', periodo: 'Marzo', enviadoEn: '2026-03-14T18:00:00.000Z' }],
          recibosServicios: [{ _id: 'gone', periodo: 'Febrero', enviadoEn: '2026-02-10T18:00:00.000Z' }],
        },
      },
    });
    mock.on('GET', '/api/auth/inquilinos/me/recibos/r2/archivo', { body: realPdf(2), contentType: 'application/pdf' });
    mock.on('GET', '/api/auth/inquilinos/me/recibos/gone/archivo', {
      status: 404,
      json: { success: false, message: 'Recibo no encontrado' },
    });
    await page.goto('/app');

    await card(page, 'Mis recibos de alquiler').getByRole('button', { name: 'Marzo · 14/03/2026' }).click();
    await expect(viewer(page).locator('canvas')).toHaveCount(2, { timeout: 30_000 });
    for (const canvas of await viewer(page).locator('canvas').all()) await expect(canvas).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(viewer(page)).toHaveCount(0);

    await card(page, 'Mis recibos de servicios').getByRole('button', { name: 'Febrero · 10/02/2026' }).click();
    await expect(viewer(page).getByRole('alert')).toHaveText('No se pudo abrir el recibo.');
    await expect(viewer(page).locator('canvas')).toHaveCount(0);
    await viewer(page).getByRole('button', { name: 'Cerrar' }).click();
    await expect(viewer(page)).toHaveCount(0);
  });
});
