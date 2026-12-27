import { readFile } from 'node:fs/promises';
import { contratoPublico, contratoResponse, installAdminApi } from './support/admin-api.js';
import { fakePdf, fakeTextFile } from './support/files.js';
import { expect, FAKE_TOKEN, PERFIL_CONFIRMADO, TENANT_TOKEN, test } from './support/fixtures.js';

// SPEC 17. The fixed clock is 2026-03-15 (see fixtures.js): 2026-04-10 is 26 days away.
const row = (page, name) => page.locator('#inquilinosTable tbody tr').filter({ hasText: name });
const contratoModal = (page) => page.locator('#contratoModal');
const perfilRow = (page, label) => page.getByTestId('perfil').locator('div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');
const contratoSection = (page) => page.getByTestId('contrato');
const ME_PATH = '/api/auth/inquilinos/me';
const MI_CONTRATO_PATH = '/api/auth/inquilinos/me/contrato';

/** Answers the tenant API from Jennifer's current stay of the admin API: the tenant sees what the admin loaded. */
async function signInAsJennifer(tenantSignIn, mock, inquilinos) {
  await tenantSignIn();
  const jennifer = () => inquilinos.find((i) => i._id === 'i1');
  mock.on('GET', ME_PATH, () => {
    const stay = jennifer();
    return {
      json: {
        success: true,
        data: {
          ...PERFIL_CONFIRMADO,
          nombre: stay.nombre,
          apellido: stay.apellido,
          dni: stay.dni,
          fechaEntrada: stay.fechaEntrada.slice(0, 10),
          fechaVencimientoContrato: stay.fechaVencimientoContrato ?? null,
          contrato: contratoPublico(stay.contrato),
        },
      },
    };
  });
  mock.on('GET', MI_CONTRATO_PATH, () => contratoResponse(jennifer()));
}

const savedFile = async (download) => {
  const bytes = await readFile(await download.path());
  return { name: download.suggestedFilename(), size: bytes.length, signature: bytes.subarray(0, 5).toString() };
};

/**
 * Clicks `trigger` and resolves with the PDF the new tab received. Headless Chromium has no PDF viewer: the tab
 * hands the Blob URL to a download (named after the Blob), which proves the tab got the PDF.
 */
async function openedTab(page, trigger) {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), trigger.click()]);
  const { size, signature } = await savedFile(await tab.waitForEvent('download'));
  await tab.close();
  return { size, signature };
}

/** Clicks `trigger` and resolves with the saved file name and size. */
async function downloaded(page, trigger) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  return savedFile(download);
}

const PDF_15 = { size: 1.5 * 1024 * 1024, signature: '%PDF-' };

test.describe('contract of the tenant (SPEC 17)', () => {
  test('the admin loads the expiry and the PDF, the tenant views and downloads it, and the admin replaces and deletes it', async ({
    page,
    mock,
    signIn,
    tenantSignIn,
  }) => {
    const inquilinos = installAdminApi(mock);
    await signIn();
    await signInAsJennifer(tenantSignIn, mock, inquilinos);
    await page.goto('/admin/inquilinos');

    // The expiry, from «Editar inquilino».
    await expect(page.locator('#inquilinosTable th')).toContainText(['Fecha de registro', 'Vencimiento del contrato']);
    await expect(row(page, 'Jennifer Martínez').locator('td').nth(6)).toHaveText('—');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Editar Jennifer Martínez' }).click();
    await expect(page.getByLabel('Fecha de registro')).toHaveValue('2025-03-01');
    await page.getByLabel('Vencimiento del contrato (opcional)').fill('2026-04-10');
    await page.locator('#inquilinosModal').getByRole('button', { name: 'Guardar' }).click();
    await expect(row(page, 'Jennifer Martínez').locator('td').nth(6)).toHaveText('10/04/2026 · Vence en 26 días');

    // The PDF, from «Contrato».
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Contrato de Jennifer Martínez' }).click();
    await expect(contratoModal(page).locator('#contratoModalTitle')).toHaveText('Contrato de Jennifer Martínez');
    await expect(contratoModal(page)).toContainText('Todavía no cargaste el contrato.');
    await contratoModal(page).locator('input[type="file"]').setInputFiles(fakePdf('contrato-firmado.pdf', 1.5));
    await expect(contratoModal(page)).toContainText('Subido el 15/03/2026 · 1,5 MB');

    expect(await openedTab(page, contratoModal(page).getByRole('button', { name: 'Ver', exact: true }))).toEqual(PDF_15);
    expect(await downloaded(page, contratoModal(page).getByRole('button', { name: 'Descargar' }))).toEqual({
      name: 'contrato-12345678.pdf',
      size: 1.5 * 1024 * 1024,
      signature: '%PDF-',
    });

    const puts = mock.calls('PUT', '/api/inquilinos/:id/contrato');
    expect(puts.map((r) => [r.path, r.headers.authorization])).toEqual([['/api/inquilinos/i1/contrato', `Bearer ${FAKE_TOKEN}`]]);
    expect(puts[0].multipart.map(({ name, filename, contentType }) => [name, filename, contentType])).toEqual([
      ['contrato', 'contrato-firmado.pdf', 'application/pdf'],
    ]);
    expect(mock.calls('GET', '/api/inquilinos/:id/contrato').every((r) => r.headers.authorization === `Bearer ${FAKE_TOKEN}`)).toBe(true);

    // The tenant, in «Mi perfil».
    await page.goto('/app/perfil');
    await expect(perfilRow(page, 'Vencimiento del contrato')).toHaveText('10/04/2026 · Vence en 26 días');
    await expect(contratoSection(page).getByRole('heading', { name: 'Contrato' })).toBeVisible();
    expect(await openedTab(page, contratoSection(page).getByRole('button', { name: 'Ver contrato' }))).toEqual(PDF_15);
    expect(await downloaded(page, contratoSection(page).getByRole('button', { name: 'Descargar' }))).toEqual({
      name: 'contrato-12345678.pdf',
      size: 1.5 * 1024 * 1024,
      signature: '%PDF-',
    });
    const tenantCalls = mock.calls('GET', MI_CONTRATO_PATH);
    expect(tenantCalls).toHaveLength(2);
    expect(tenantCalls.every((r) => r.headers.authorization === `Bearer ${TENANT_TOKEN}`)).toBe(true);

    // The admin replaces the PDF and then deletes it.
    await page.goto('/admin/inquilinos');
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Contrato de Jennifer Martínez' }).click();
    await expect(contratoModal(page)).toContainText('Subido el 15/03/2026 · 1,5 MB');
    await contratoModal(page).locator('input[type="file"]').setInputFiles(fakePdf('renovado.pdf', 2));
    await expect(contratoModal(page)).toContainText('Subido el 15/03/2026 · 2,0 MB');
    await contratoModal(page).getByRole('button', { name: 'Borrar' }).click();
    await expect(contratoModal(page)).toContainText('¿Borrar el contrato? El inquilino ya no lo va a poder ver.');
    await contratoModal(page).getByRole('button', { name: 'Borrar' }).click();
    await expect(contratoModal(page)).toContainText('Todavía no cargaste el contrato.');
    await expect(contratoModal(page).getByRole('button', { name: 'Subir PDF' })).toBeVisible();
    await expect(contratoModal(page).getByRole('button', { name: 'Ver', exact: true })).toHaveCount(0);
    const deletes = mock.calls('DELETE', '/api/inquilinos/:id/contrato');
    expect(deletes.map((r) => [r.path, r.headers.authorization])).toEqual([['/api/inquilinos/i1/contrato', `Bearer ${FAKE_TOKEN}`]]);

    // The tenant no longer has it.
    await page.goto('/app/perfil');
    await expect(contratoSection(page)).toContainText('El hostal todavía no cargó tu contrato.');
    await expect(contratoSection(page).getByRole('button')).toHaveCount(0);
  });

  test('a file that is not a PDF shows the backend error and keeps the modal without a contract', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto('/admin/inquilinos');

    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Contrato de Ana Paz' }).click();
    await expect(contratoModal(page).locator('input[type="file"]')).toHaveAttribute('accept', 'application/pdf');
    await contratoModal(page).locator('input[type="file"]').setInputFiles(fakeTextFile('contrato.txt'));
    await expect(contratoModal(page).getByRole('alert')).toHaveText('El contrato debe ser un PDF');
    await expect(contratoModal(page)).toContainText('Todavía no cargaste el contrato.');
    expect(mock.calls('PUT', '/api/inquilinos/:id/contrato')).toHaveLength(1);
  });

  test('a PDF over 10 MB is rejected before sending', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto('/admin/inquilinos');

    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Contrato de Ana Paz' }).click();
    await contratoModal(page).locator('input[type="file"]').setInputFiles(fakePdf('grande.pdf', 10.5));
    await expect(contratoModal(page).getByRole('alert')).toHaveText('El contrato no puede superar los 10 MB.');
    expect(mock.calls('PUT', '/api/inquilinos/:id/contrato')).toHaveLength(0);
  });
});
