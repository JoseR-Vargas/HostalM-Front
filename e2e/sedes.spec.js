import { expect, FAKE_TOKEN, test } from './support/fixtures.js';

const PAGE = '/admin/sedes';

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

    await page.getByRole('button', { name: 'Editar Hostal Mayelewoo' }).click();
    await page.locator('#sedeDireccion').fill('Humberto Primo 3070');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(principal.getByText('Humberto Primo 3070')).toBeVisible();

    await page.getByRole('button', { name: 'Nueva sede' }).click();
    await page.locator('#sedeNombre').fill('Apart Centro');
    await page.locator('#sedeDireccion').fill('Calle 5');
    await page.getByRole('button', { name: 'Guardar' }).click();
    const centro = page.getByTestId('sede-card').filter({ hasText: 'Apart Centro' });
    await expect(centro).toBeVisible();

    await page.getByRole('button', { name: 'Nueva unidad en Apart Centro' }).click();
    await page.locator('#unidadTipo').selectOption('apartamento');
    await page.locator('#unidadIdentificador').fill('2A');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(centro.getByText('Apartamento 2A')).toBeVisible();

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
});
