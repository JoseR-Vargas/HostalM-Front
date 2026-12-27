import { installAdminApi } from './support/admin-api.js';
import { expect, FAKE_TOKEN, test } from './support/fixtures.js';
import { act, pickedUnit, pickUnit, unitToggle } from './support/unit-picker.js';

const PAGE = '/admin/sedes';
// «Habitación 4» of `installAdminApi`, occupied by Jennifer Martínez.
const UNIT_HAB_4 = 'u1';

/** Small stateful stand-in for the sedes API, so the list reflects every write. */
function installSedesApi(mock) {
  const sedes = [{ _id: 's1', nombre: 'Hostal Mayelewoo', direccion: 'Dirección pendiente', principal: true, activa: true }];
  const unidades = [];
  const list = () => ({
    json: { success: true, data: sedes.map((s) => ({ ...s, unidades: unidades.filter((u) => u.sede === s._id) })) },
  });

  mock.on('GET', '/api/sedes', list);
  mock.on('POST', '/api/sedes', (request) => {
    const sede = { _id: `s${sedes.length + 1}`, principal: false, activa: true, ...request.json };
    sedes.push(sede);
    return { status: 201, json: { success: true, data: sede } };
  });
  mock.on('POST', '/api/sedes/:id/unidades', (request) => {
    const sede = request.path.split('/')[3];
    const unidad = { _id: `u${unidades.length + 1}`, sede, activa: true, ...request.json };
    unidades.push(unidad);
    return { status: 201, json: { success: true, data: unidad } };
  });
  mock.on('PATCH', '/api/sedes/:id', (request) => {
    const sede = sedes.find((s) => s._id === request.path.split('/')[3]);
    Object.assign(sede, request.json);
    return { json: { success: true, data: sede } };
  });
}

test.describe('sedes', () => {
  test('the admin edits the principal sede and adds a sede with a unit', async ({ page, mock, signIn }) => {
    installSedesApi(mock);
    await signIn();
    await page.goto(PAGE);

    await expect(page.locator('.nav-link[aria-current="page"]')).toHaveText('Sedes');
    const principal = page.getByTestId('sede-card').filter({ hasText: 'Hostal Mayelewoo' });
    await expect(principal.getByText('Principal')).toBeVisible();

    await act(page, 'Acciones de Hostal Mayelewoo', 'Editar Hostal Mayelewoo');
    await page.locator('#sedeDireccion').fill('Humberto Primo 3070');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(principal.getByText('Humberto Primo 3070')).toBeVisible();

    await page.getByRole('button', { name: 'Nueva sede' }).click();
    await page.locator('#sedeNombre').fill('Apart Centro');
    await page.locator('#sedeDireccion').fill('Calle 5');
    await page.getByRole('button', { name: 'Guardar' }).click();
    const centro = page.getByTestId('sede-card').filter({ hasText: 'Apart Centro' });
    await expect(centro).toBeVisible();
    // A sede without units keeps both selects, disabled (SPEC 23).
    await expect(unitToggle(page, 's2', 'habitacion')).toHaveText('Sin habitaciones');
    await expect(unitToggle(page, 's2', 'habitacion')).toBeDisabled();
    await expect(unitToggle(page, 's2', 'apartamento')).toBeDisabled();

    await page.getByRole('button', { name: 'Nueva unidad en Apart Centro' }).click();
    await page.locator('#unidadTipo').selectOption('apartamento');
    await page.locator('#unidadIdentificador').fill('2A');
    await page.getByRole('button', { name: 'Guardar' }).click();
    // The new unit is left picked.
    await expect(centro.getByTestId('unidad-elegida')).toContainText('Apartamento 2A');
    await expect(unitToggle(page, 's2', 'apartamento')).toHaveText('Apartamento 2A · Disponible');
    await expect(unitToggle(page, 's2', 'apartamento')).toBeEnabled();

    const writes = mock.requests.filter((r) => r.method !== 'GET' && r.path.startsWith('/api/sedes'));
    expect(writes.map((r) => [r.method, r.path, r.json])).toEqual([
      ['PATCH', '/api/sedes/s1', { nombre: 'Hostal Mayelewoo', direccion: 'Humberto Primo 3070' }],
      ['POST', '/api/sedes', { nombre: 'Apart Centro', direccion: 'Calle 5' }],
      ['POST', '/api/sedes/s2/unidades', { tipo: 'apartamento', identificador: '2A' }],
    ]);
    expect(writes.every((r) => r.headers.authorization === `Bearer ${FAKE_TOKEN}`)).toBe(true);
  });

  test('a duplicated unit shows the backend message', async ({ page, mock, signIn }) => {
    installSedesApi(mock);
    mock.on('POST', '/api/sedes/:id/unidades', {
      status: 409,
      json: { success: false, message: 'Ya existe Apartamento 2A en esta sede' },
    });
    await signIn();
    await page.goto(PAGE);

    await page.getByRole('button', { name: 'Nueva unidad en Hostal Mayelewoo' }).click();
    await page.locator('#unidadTipo').selectOption('apartamento');
    await page.locator('#unidadIdentificador').fill('2a');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator('#sedesModal').getByRole('alert')).toHaveText('Ya existe Apartamento 2A en esta sede');
  });

  test('«Borrar» deletes a confirmed tenant and frees the unit; «Cancelar» deletes nothing (SPEC 06)', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    await signIn();
    await page.goto(PAGE);
    const unidad = pickedUnit(page);
    const borrar = page.locator('#borrarInquilinoModal');
    await pickUnit(page, UNIT_HAB_4);
    await expect(unidad).toContainText('Jennifer Martínez · DNI 12.345.678');

    await act(page, 'Acciones de Habitación 4', 'Borrar inquilino de Habitación 4');
    await expect(borrar).toContainText('Jennifer Martínez (DNI 12.345.678)');
    await borrar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(borrar).toBeHidden();
    await expect(unidad).toContainText('Jennifer Martínez');
    expect(mock.calls('DELETE', '/api/inquilinos/:id')).toHaveLength(0);

    await act(page, 'Acciones de Habitación 4', 'Borrar inquilino de Habitación 4');
    await borrar.getByRole('button', { name: 'Borrar definitivamente' }).click();
    await expect(page.getByText('Inquilino borrado')).toBeVisible();
    await expect(unidad).toContainText('Disponible');
    await page.getByRole('button', { name: 'Acciones de Habitación 4' }).click();
    await expect(page.getByRole('menuitem', { name: 'Cargar inquilino en Habitación 4' })).toBeVisible();

    const deletes = mock.calls('DELETE', '/api/inquilinos/:id');
    expect(deletes.map((r) => r.path)).toEqual(['/api/inquilinos/i1']);
    expect(deletes[0].headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
  });

  test('a failed «Borrar» shows the backend message in the modal and keeps the tenant (SPEC 06)', async ({ page, mock, signIn }) => {
    installAdminApi(mock);
    mock.on('DELETE', '/api/inquilinos/:id', {
      status: 409,
      json: { success: false, message: 'La estadía ya terminó' },
    });
    await signIn();
    await page.goto(PAGE);
    const unidad = pickedUnit(page);
    const borrar = page.locator('#borrarInquilinoModal');

    await pickUnit(page, UNIT_HAB_4);
    await act(page, 'Acciones de Habitación 4', 'Borrar inquilino de Habitación 4');
    await borrar.getByRole('button', { name: 'Borrar definitivamente' }).click();

    await expect(borrar.getByRole('alert')).toHaveText('La estadía ya terminó');
    await expect(unidad).toContainText('Jennifer Martínez');
  });
});
