import { expect, FAKE_TOKEN, test } from './support/fixtures.js';
import { act, pickedUnit, pickUnit, unitToggle } from './support/unit-picker.js';

const JENNIFER = {
  _id: 'i1',
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jen@example.com',
  email2: 'jen.trabajo@example.com',
  fechaEntrada: '2025-03-01T00:00:00.000Z',
};

/** Stateful stand-in for the sedes + tenants API: one sede, an occupied room and a free apartment. */
function installApi(mock) {
  const sedes = [{ _id: 's1', nombre: 'Hostal Mayelewoo', direccion: 'Humberto Primo 3070', principal: true, activa: true }];
  const unidades = [
    { _id: 'u1', sede: 's1', tipo: 'habitacion', identificador: '4', activa: true },
    { _id: 'u2', sede: 's1', tipo: 'apartamento', identificador: '2A', activa: true },
  ];
  const inquilinos = [{ ...JENNIFER, unidad: 'u1', fechaSalida: null }];
  const vigente = (unidadId) => inquilinos.find((i) => i.unidad === unidadId && !i.fechaSalida) ?? null;
  const idAt = (request, index) => request.path.split('/')[index];

  mock.on('GET', '/api/sedes', () => ({
    json: {
      success: true,
      data: sedes.map((s) => ({
        ...s,
        unidades: unidades.filter((u) => u.sede === s._id).map((u) => ({ ...u, inquilino: vigente(u._id) })),
      })),
    },
  }));
  mock.on('POST', '/api/unidades/:id/inquilino', (request) => {
    const inquilino = {
      _id: `i${inquilinos.length + 1}`,
      unidad: idAt(request, 3),
      fechaSalida: null,
      ...request.json,
      fechaEntrada: `${request.json.fechaEntrada}T00:00:00.000Z`,
    };
    inquilinos.push(inquilino);
    return { status: 201, json: { success: true, message: 'Inquilino cargado', data: inquilino } };
  });
  mock.on('PATCH', '/api/inquilinos/:id', (request) => {
    const inquilino = inquilinos.find((i) => i._id === idAt(request, 3));
    Object.assign(inquilino, request.json, { fechaEntrada: `${request.json.fechaEntrada}T00:00:00.000Z` });
    return { json: { success: true, message: 'Inquilino actualizado', data: inquilino } };
  });
  mock.on('POST', '/api/inquilinos/:id/liberar', (request) => {
    const inquilino = inquilinos.find((i) => i._id === idAt(request, 3));
    inquilino.fechaSalida = `${request.json.fechaSalida}T00:00:00.000Z`;
    return { json: { success: true, message: 'Unidad liberada', data: inquilino } };
  });
}

test.describe('tenants in /sedes', () => {
  test('the admin loads, edits and releases a tenant', async ({ page, mock, signIn }) => {
    installApi(mock);
    await signIn();
    await page.goto('/admin/sedes');

    // Nothing is picked until the admin chooses a unit (SPEC 23).
    await expect(pickedUnit(page)).toHaveCount(0);
    await expect(page.getByText('Habitaciones · 1 (1 ocupada)')).toBeVisible();
    await expect(page.getByText('Apartamentos · 1 (0 ocupadas)')).toBeVisible();

    await pickUnit(page, 'u2', 'apartamento');
    await expect(pickedUnit(page)).toContainText('Apartamento 2A');
    await expect(pickedUnit(page)).toContainText('Disponible');
    await act(page, 'Acciones de Apartamento 2A', 'Cargar inquilino en Apartamento 2A');
    await expect(page.locator('#inquilinoFechaEntrada')).toHaveValue('2026-03-15');
    await page.locator('#inquilinoNombre').fill('Ana');
    await page.locator('#inquilinoApellido').fill('Paz');
    await page.locator('#inquilinoDni').fill('30.111.222');
    await page.locator('#inquilinoEmail').fill('ana@example.com');
    await page.locator('#inquilinoFechaEntrada').fill('2026-02-01');
    await page.getByRole('button', { name: 'Guardar' }).click();
    // The unit stays picked and the rebuilt select shows its new state.
    await expect(pickedUnit(page)).toContainText('Ana Paz · DNI 30.111.222');
    await expect(unitToggle(page, 's1', 'apartamento')).toHaveText('Apartamento 2A · Ana Paz');

    await pickUnit(page, 'u1');
    await expect(pickedUnit(page)).toContainText('Jennifer Martínez · DNI 12.345.678');
    await expect(unitToggle(page, 's1', 'apartamento')).toHaveText('Elegí un apartamento');
    await act(page, 'Acciones de Habitación 4', 'Editar inquilino de Habitación 4');
    await expect(page.locator('#inquilinoEmail2')).toHaveValue('jen.trabajo@example.com');
    await page.locator('#inquilinoApellido').fill('Martínez Paz');
    await page.locator('#inquilinoEmail2').fill('');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(pickedUnit(page)).toContainText('Jennifer Martínez Paz · DNI 12.345.678');

    await act(page, 'Acciones de Habitación 4', 'Liberar Habitación 4');
    await expect(page.locator('#fechaSalida')).toHaveValue('2026-03-15');
    await page.locator('#sedesModal').getByRole('button', { name: 'Liberar' }).click();
    await expect(pickedUnit(page)).toContainText('Disponible');
    await expect(unitToggle(page, 's1', 'habitacion')).toHaveText('Habitación 4 · Disponible');

    const writes = mock.requests.filter((r) => r.method !== 'GET' && /^\/api\/(unidades|inquilinos)/.test(r.path));
    expect(writes.map((r) => [r.method, r.path, r.json])).toEqual([
      [
        'POST',
        '/api/unidades/u2/inquilino',
        { nombre: 'Ana', apellido: 'Paz', dni: '30.111.222', email: 'ana@example.com', email2: '', fechaEntrada: '2026-02-01' },
      ],
      [
        'PATCH',
        '/api/inquilinos/i1',
        {
          nombre: 'Jennifer',
          apellido: 'Martínez Paz',
          dni: '12.345.678',
          email: 'jen@example.com',
          email2: '',
          fechaEntrada: '2025-03-01',
        },
      ],
      ['POST', '/api/inquilinos/i1/liberar', { fechaSalida: '2026-03-15' }],
    ]);
    expect(writes.every((r) => r.headers.authorization === `Bearer ${FAKE_TOKEN}`)).toBe(true);
  });
});

for (const { name, path } of [
  { name: 'Recibo alquiler', path: '/admin/comprobante-pago' },
  { name: 'Recibo servicios', path: '/admin/comprobante-servicios' },
]) {
  test.describe(`${name} receipt tenant comboboxes`, () => {
    const option = (page, label) => page.getByRole('option', { name: label, exact: true });

    test.beforeEach(async ({ mock, signIn }) => {
      installApi(mock);
      await signIn();
    });

    test('choosing a client fills client, property and both emails, on top of the form', async ({ page }) => {
      await page.goto(path);
      await page.locator('#cliente').fill('mart');

      await expect(page.getByRole('option')).toHaveText(['Jennifer Martínez · DNI 12.345.678']);
      // The list is not clipped by the form card: the option is the element on top at its centre.
      const onTop = await option(page, 'Jennifer Martínez · DNI 12.345.678').evaluate((element) => {
        const box = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      });
      expect(onTop).toBe(true);
      await option(page, 'Jennifer Martínez · DNI 12.345.678').click();

      await expect(page.locator('#cliente')).toHaveValue('Jennifer Martínez');
      await expect(page.locator('#propiedad')).toHaveValue('Humberto Primo 3070 Habitación 4');
      await expect(page.locator('#email1')).toHaveValue('jen@example.com');
      await expect(page.locator('#email2')).toHaveValue('jen.trabajo@example.com');
      await expect(page.locator('#pdf-propiedad')).toHaveText(/HUMBERTO PRIMO 3070 HABITACIÓN 4/i);
    });

    test('a DNI and the keyboard pick the client', async ({ page }) => {
      await page.goto(path);
      await page.locator('#cliente').fill('12345678');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      await expect(page.locator('#cliente')).toHaveValue('Jennifer Martínez');
      await expect(page.getByRole('listbox')).toHaveCount(0);
    });

    test('an occupied property fills the tenant; a free one only the property', async ({ page }) => {
      await page.goto(path);
      await page.locator('#propiedad').fill('habitacion 4');
      await option(page, 'Humberto Primo 3070 Habitación 4').click();
      await expect(page.locator('#cliente')).toHaveValue('Jennifer Martínez');
      await expect(page.locator('#email1')).toHaveValue('jen@example.com');

      await page.locator('#cliente').fill('Otra Persona');
      await page.locator('#propiedad').fill('2a');
      await option(page, 'Humberto Primo 3070 Apartamento 2A').click();
      await expect(page.locator('#propiedad')).toHaveValue('Humberto Primo 3070 Apartamento 2A');
      await expect(page.locator('#cliente')).toHaveValue('Otra Persona');
    });

    test('free text without choosing still works, and a failed load shows the notice', async ({ page, mock }) => {
      mock.on('GET', '/api/sedes', { status: 500, json: { success: false, message: 'boom' } });
      await page.goto(path);

      await expect(page.locator('#receiptOptionsError')).toHaveText(
        'No se pudieron cargar los inquilinos; podés completar los datos a mano',
      );
      await page.locator('#cliente').fill('Persona Nueva');
      await page.locator('#propiedad').fill('Calle Falsa 123');
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await expect(page.locator('#pdf-cliente')).toHaveText(/PERSONA NUEVA/i);
      await expect(page.locator('#pdf-propiedad')).toHaveText(/CALLE FALSA 123/i);
    });
  });
}
