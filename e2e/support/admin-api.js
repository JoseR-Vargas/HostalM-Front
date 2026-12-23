/**
 * Stateful stand-in for the admin tenant API of SPEC 05 and 06, shared by `/admin/inquilinos` and `/admin/sedes`:
 * one sede, an occupied room, a free apartment.
 */
export function installAdminApi(mock) {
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
  // SPEC 06: deletes every stay with the DNI of the current stay.
  mock.on('DELETE', '/api/inquilinos/:id', (request) => {
    const inquilino = vigentes().find((i) => i._id === idAt(request, 3));
    if (!inquilino) return { status: 404, json: { success: false, message: 'Inquilino no encontrado' } };
    const borradas = inquilinos.filter((i) => i.dni === inquilino.dni);
    for (const stay of borradas) inquilinos.splice(inquilinos.indexOf(stay), 1);
    const data = { estadiasBorradas: borradas.length, cuentaBorrada: inquilino.tieneCuenta };
    return { json: { success: true, message: 'Inquilino borrado', data } };
  });
}
