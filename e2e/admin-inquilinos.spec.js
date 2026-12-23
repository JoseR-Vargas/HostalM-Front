import { expect, FAKE_TOKEN, test } from './support/fixtures.js';

/** Stateful stand-in for the admin tenant API of SPEC 05: one sede, an occupied room, a free apartment. */
function installAdminApi(mock) {
  const sedes = [{ _id: 's1', nombre: 'Hostal Mayelewoo', direccion: 'Humberto Primo 3070', principal: true, activa: true }];
  const unidades = [
    { _id: 'u1', sede: 's1', tipo: 'habitacion', identificador: '4', activa: true },
    { _id: 'u2', sede: 's1', tipo: 'apartamento', identificador: '2A', activa: true },
  ];
  const inquilinos = [
    {
      _id: 'i1',
      nombre: 'Jennifer',
      apellido: 'Martínez',
      dni: '12.345.678',
      email: 'jen@example.com',
      sede: 's1',
      unidad: 'u1',
      fechaEntrada: '2025-03-01T00:00:00.000Z',
      fechaSalida: null,
      tieneCuenta: false,
    },
    {
      _id: 'i2',
      nombre: 'Ana',
      apellido: 'Paz',
      dni: '30111222',
      email: 'ana@example.com',
      sede: 's1',
      unidad: null,
      fechaEntrada: '2026-03-15T00:00:00.000Z',
      fechaSalida: null,
      tieneCuenta: true,
    },
  ];
  const vigentes = () => inquilinos.filter((i) => !i.fechaSalida);
  const estado = (i) => (i.unidad ? 'confirmado' : 'pendiente');
  const populate = (i) => {
    const sede = sedes.find((s) => s._id === i.sede);
    const unidad = unidades.find((u) => u._id === i.unidad);
    return {
      ...i,
      estado: estado(i),
      sede: sede ? { _id: sede._id, nombre: sede.nombre } : null,
      unidad: unidad ? { _id: unidad._id, tipo: unidad.tipo, identificador: unidad.identificador } : null,
    };
  };
  const idAt = (request, index) => request.path.split('/')[index];
  const ok = (data, status = 200) => ({ status, json: { success: true, message: 'ok', data } });

  mock.on('GET', '/api/inquilinos', (request) => {
    const filtro = new URLSearchParams(request.search).get('estado');
    return ok(vigentes().filter((i) => !filtro || estado(i) === filtro).map(populate));
  });
  mock.on('GET', '/api/sedes', () =>
    ok(
      sedes.map((s) => ({
        ...s,
        unidades: unidades
          .filter((u) => u.sede === s._id)
          .map((u) => ({ ...u, inquilino: vigentes().find((i) => i.unidad === u._id) ?? null })),
      })),
    ),
  );
  mock.on('POST', '/api/inquilinos', (request) => {
    const { sedeId, unidadId, ...rest } = request.json;
    const inquilino = {
      _id: `i${inquilinos.length + 1}`,
      ...rest,
      sede: sedeId,
      unidad: unidadId ?? null,
      fechaEntrada: `${rest.fechaEntrada}T00:00:00.000Z`,
      fechaSalida: null,
      tieneCuenta: false,
    };
    inquilinos.push(inquilino);
    return ok(populate(inquilino), 201);
  });
  mock.on('PATCH', '/api/inquilinos/:id', (request) => {
    const inquilino = inquilinos.find((i) => i._id === idAt(request, 3));
    const { sedeId, unidadId, ...rest } = request.json;
    Object.assign(inquilino, rest);
    if (rest.fechaEntrada) inquilino.fechaEntrada = `${rest.fechaEntrada}T00:00:00.000Z`;
    if (sedeId) inquilino.sede = sedeId;
    if (unidadId) inquilino.unidad = unidadId;
    return ok(populate(inquilino));
  });
  mock.on('POST', '/api/inquilinos/:id/liberar', (request) => {
    const inquilino = inquilinos.find((i) => i._id === idAt(request, 3));
    inquilino.fechaSalida = request.json.fechaSalida;
    return ok(inquilino);
  });
  mock.on('POST', '/api/inquilinos/:id/reset-password', () => ok({ passwordTemporal: 'Ab3dE5gH7j' }));
}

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
    await page.getByRole('button', { name: 'Editar Jennifer Martínez' }).click();
    await expect(page.locator('#inquilinoSede')).toBeDisabled();
    await page.locator('#inquilinoFechaEntrada').fill('2025-02-20');
    await modal(page).getByRole('button', { name: 'Guardar' }).click();
    await expect(row(page, 'Jennifer Martínez')).toContainText('20/02/2025');

    // Assign the only free unit to Ana: she is confirmed.
    await page.getByRole('button', { name: 'Asignar unidad a Ana Paz' }).click();
    await expect(page.locator('#asignarUnidad option')).toHaveText(['Elegí la unidad', 'Apartamento 2A']);
    await page.locator('#asignarUnidad').selectOption('u2');
    await modal(page).getByRole('button', { name: 'Asignar' }).click();
    await expect(row(page, 'Ana Paz')).toContainText('Apartamento 2A');
    await expect(row(page, 'Ana Paz')).toContainText('Confirmado');

    // Reset Ana's password: shown once.
    await page.getByRole('button', { name: 'Resetear contraseña de Ana Paz' }).click();
    await modal(page).getByRole('button', { name: 'Resetear' }).click();
    await expect(modal(page)).toContainText('Contraseña temporal: Ab3dE5gH7j. Copiala ahora; no se vuelve a mostrar.');
    await modal(page).getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByText('Ab3dE5gH7j')).toHaveCount(0);

    // Discard the pending Pedro.
    await page.getByRole('button', { name: 'Descartar Pedro Gómez' }).click();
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
        { nombre: 'Jennifer', apellido: 'Martínez', dni: '12.345.678', email: 'jen@example.com', email2: '', fechaEntrada: '2025-02-20' },
      ],
      ['PATCH', '/api/inquilinos/i2', { unidadId: 'u2' }],
      ['POST', '/api/inquilinos/i2/reset-password', undefined],
      ['POST', '/api/inquilinos/i3/liberar', { fechaSalida: '2026-03-15' }],
    ]);
    expect(writes.every((r) => r.headers.authorization === `Bearer ${FAKE_TOKEN}`)).toBe(true);
    expect(mock.calls('GET', '/api/inquilinos').map((r) => r.search)).toContain('?estado=pendiente');
  });
});
