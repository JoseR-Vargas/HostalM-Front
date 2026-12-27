import { installAdminApi } from './support/admin-api.js';
import { expect, FAKE_TOKEN, test } from './support/fixtures.js';

const row = (page, name) => page.locator('#inquilinosTable tbody tr').filter({ hasText: name });
const modal = (page) => page.locator('#inquilinosModal');

test.describe('/admin/inquilinos (SPEC 05)', () => {
  test('the admin filters, adds, edits the date, assigns a unit, discards and resets a password', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto('/admin/inquilinos');

    await expect(page.locator('.nav-link[aria-current="page"]')).toHaveText('Inquilinos');
    await expect(row(page, 'Ana Paz')).toContainText('Sin unidad');
    await expect(row(page, 'Ana Paz')).toContainText('Tiene cuenta');

    await page.getByRole('button', { name: 'Pendientes' }).click();
    await expect(page.locator('#inquilinosTable tbody tr')).toHaveCount(1);
    await expect(row(page, 'Ana Paz')).toContainText('Pendiente');
    await page.getByRole('button', { name: 'Todos' }).click();
    await expect(page.locator('#inquilinosTable tbody tr')).toHaveCount(2);

    // Add a tenant without a unit: pending, registered today.
    await page.getByRole('button', { name: 'Agregar inquilino' }).click();
    await expect(page.locator('#inquilinoFechaEntrada')).toHaveValue('2026-03-15');
    await expect(page.locator('#inquilinoSede')).toHaveValue('s1');
    await page.locator('#inquilinoNombre').fill('Pedro');
    await page.locator('#inquilinoApellido').fill('Gómez');
    await page.locator('#inquilinoDni').fill('35.000.111');
    await page.locator('#inquilinoEmail').fill('pedro@example.com');
    await modal(page).getByRole('button', { name: 'Guardar' }).click();
    await expect(row(page, 'Pedro Gómez')).toContainText('Pendiente');
    await expect(row(page, 'Pedro Gómez')).toContainText('15/03/2026');

    // Edit the registration date of a confirmed tenant.
    await page.getByRole('button', { name: 'Acciones de Jennifer Martínez' }).click();
    await page.getByRole('menuitem', { name: 'Editar Jennifer Martínez' }).click();
    await expect(page.locator('#inquilinoSede')).toBeDisabled();
    await page.locator('#inquilinoFechaEntrada').fill('2025-02-20');
    await modal(page).getByRole('button', { name: 'Guardar' }).click();
    await expect(row(page, 'Jennifer Martínez')).toContainText('20/02/2025');

    // Assign the only free unit to Ana: she is confirmed.
    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Asignar unidad a Ana Paz' }).click();
    await expect(page.locator('#asignarUnidad option')).toHaveText(['Elegí la unidad', 'Apartamento 2A']);
    await page.locator('#asignarUnidad').selectOption('u2');
    await modal(page).getByRole('button', { name: 'Asignar' }).click();
    await expect(row(page, 'Ana Paz')).toContainText('Apartamento 2A');
    await expect(row(page, 'Ana Paz')).toContainText('Confirmado');

    // Reset Ana's password: shown once.
    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Resetear contraseña de Ana Paz' }).click();
    await modal(page).getByRole('button', { name: 'Resetear' }).click();
    await expect(modal(page)).toContainText('Contraseña temporal: Ab3dE5gH7j. Copiala ahora; no se vuelve a mostrar.');
    await modal(page).getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByText('Ab3dE5gH7j')).toHaveCount(0);

    // Discard the pending Pedro.
    await page.getByRole('button', { name: 'Acciones de Pedro Gómez' }).click();
    await page.getByRole('menuitem', { name: 'Descartar Pedro Gómez' }).click();
    await modal(page).getByRole('button', { name: 'Descartar' }).click();
    await expect(row(page, 'Pedro Gómez')).toHaveCount(0);

    const writes = mock.requests.filter((r) => r.method !== 'GET' && r.path.startsWith('/api/inquilinos'));
    expect(writes.map((r) => [r.method, r.path, r.json])).toEqual([
      [
        'POST',
        '/api/inquilinos',
        {
          nombre: 'Pedro',
          apellido: 'Gómez',
          dni: '35.000.111',
          email: 'pedro@example.com',
          email2: '',
          fechaEntrada: '2026-03-15',
          sedeId: 's1',
        },
      ],
      [
        'PATCH',
        '/api/inquilinos/i1',
        {
          nombre: 'Jennifer',
          apellido: 'Martínez',
          dni: '12.345.678',
          email: 'jen@example.com',
          email2: '',
          fechaEntrada: '2025-02-20',
          fechaVencimientoContrato: null,
        },
      ],
      ['PATCH', '/api/inquilinos/i2', { unidadId: 'u2' }],
      ['POST', '/api/inquilinos/i2/reset-password', undefined],
      ['POST', '/api/inquilinos/i3/liberar', { fechaSalida: '2026-03-15' }],
    ]);
    expect(writes.every((r) => r.headers.authorization === `Bearer ${FAKE_TOKEN}`)).toBe(true);
    expect(mock.calls('GET', '/api/inquilinos').map((r) => r.search)).toContain('?estado=pendiente');
  });

  test('the actions menu of the last row is shown in full, outside the table scroll box (SPEC 21)', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto('/admin/inquilinos');

    const triggers = page.getByRole('button', { name: /^Acciones de / });
    await expect(triggers.first()).toBeVisible();
    await triggers.last().click();

    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    // Portaled to <body>: the `overflow-x-auto` box of DataTable cannot clip it.
    expect(await menu.evaluate((element) => element.parentElement === document.body)).toBe(true);
    for (const item of await menu.getByRole('menuitem').all()) {
      await expect(item).toBeInViewport({ ratio: 1 });
    }
    // «Borrar» is drawn in the `ink` danger colour, not the regular item colour.
    await expect(menu.getByRole('menuitem', { name: /^Borrar / })).toHaveCSS('color', 'rgb(246, 32, 57)');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(triggers.last()).toBeFocused();
  });

  test('«Borrar» deletes a pending tenant after the confirmation; «Cancelar» deletes nothing (SPEC 06)', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto('/admin/inquilinos');
    const borrar = page.locator('#borrarInquilinoModal');

    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Borrar Ana Paz' }).click();
    await expect(borrar.locator('#borrarInquilinoModalTitle')).toHaveText('Borrar inquilino');
    await expect(borrar).toContainText('Ana Paz (DNI 30111222)');
    await expect(borrar).toContainText('Se borran sus estadías y su cuenta. No se puede deshacer.');
    await borrar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(borrar).toBeHidden();
    await expect(row(page, 'Ana Paz')).toHaveCount(1);
    expect(mock.calls('DELETE', '/api/inquilinos/:id')).toHaveLength(0);

    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Borrar Ana Paz' }).click();
    await borrar.getByRole('button', { name: 'Borrar definitivamente' }).click();
    await expect(page.getByText('Inquilino borrado')).toBeVisible();
    await expect(borrar).toBeHidden();
    await expect(row(page, 'Ana Paz')).toHaveCount(0);
    await expect(row(page, 'Jennifer Martínez')).toHaveCount(1);

    const deletes = mock.calls('DELETE', '/api/inquilinos/:id');
    expect(deletes.map((r) => r.path)).toEqual(['/api/inquilinos/i2']);
    expect(deletes[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
  });

  test('a failed deletion shows the API message in the modal and keeps the tenant (SPEC 06)', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    mock.on('DELETE', '/api/inquilinos/:id', { status: 409, json: { success: false, message: 'La estadía ya terminó' } });
    await signIn();
    await page.goto('/admin/inquilinos');

    await page.getByRole('button', { name: 'Acciones de Ana Paz' }).click();
    await page.getByRole('menuitem', { name: 'Borrar Ana Paz' }).click();
    await page.locator('#borrarInquilinoModal').getByRole('button', { name: 'Borrar definitivamente' }).click();
    await expect(page.locator('#borrarInquilinoModal').getByRole('alert')).toHaveText('La estadía ya terminó');
    await expect(row(page, 'Ana Paz')).toHaveCount(1);
  });
});
