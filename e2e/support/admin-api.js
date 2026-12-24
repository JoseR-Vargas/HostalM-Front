export const VENCIMIENTO_ERROR = 'El vencimiento del contrato debe ser posterior a la fecha de registro';
export const CONTRATO_SUBIDO_EN = '2026-03-15T15:00:00.000Z';
const MAX_CONTRATO_BYTES = 10 * 1024 * 1024;

/** `contrato` as the API returns it: never the GridFS `fileId` (nor, here, the stored bytes). */
export const contratoPublico = (contrato) => (contrato ? { tamano: contrato.tamano, subidoEn: contrato.subidoEn } : null);

/** The PDF answer of GET .../contrato (SPEC 17), or its 404. */
export function contratoResponse(inquilino) {
  if (!inquilino?.contrato) return { status: 404, json: { success: false, message: 'Todavía no hay contrato cargado' } };
  const filename = `contrato-${inquilino.dni.replace(/[\s.-]/g, '').toUpperCase()}.pdf`;
  return {
    body: inquilino.contrato.bytes,
    contentType: 'application/pdf',
    headers: { 'content-disposition': `inline; filename="${filename}"`, 'cache-control': 'no-store' },
  };
}

/**
 * Stateful stand-in for the admin tenant API of SPEC 05, 06 and 17, shared by `/admin/inquilinos` and `/admin/sedes`:
 * one sede, an occupied room, a free apartment. Returns the stays, so a test can answer the tenant API from them.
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
      fechaVencimientoContrato: null,
      contrato: null,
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
      fechaVencimientoContrato: null,
      contrato: null,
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
      contrato: contratoPublico(i.contrato),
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
    const entrada = rest.fechaEntrada ?? inquilino.fechaEntrada.slice(0, 10);
    if (rest.fechaVencimientoContrato && rest.fechaVencimientoContrato <= entrada) {
      return { status: 400, json: { success: false, message: VENCIMIENTO_ERROR } };
    }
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
  // SPEC 17: one PDF per current stay; a new upload replaces it.
  const vigente = (request) => vigentes().find((i) => i._id === idAt(request, 3));
  const notFound = { status: 404, json: { success: false, message: 'Inquilino no encontrado' } };
  mock.on('PUT', '/api/inquilinos/:id/contrato', (request) => {
    const inquilino = vigente(request);
    if (!inquilino) return notFound;
    const file = request.multipart?.find((part) => part.name === 'contrato' && part.filename !== undefined);
    if (!file) return { status: 400, json: { success: false, message: 'Falta el archivo del contrato' } };
    if (file.size > MAX_CONTRATO_BYTES) return { status: 413, json: { success: false, message: 'El contrato no puede superar los 10 MB' } };
    if (file.contentType !== 'application/pdf' || !request.body.includes('%PDF-')) {
      return { status: 400, json: { success: false, message: 'El contrato debe ser un PDF' } };
    }
    const start = request.body.indexOf('%PDF-');
    inquilino.contrato = { tamano: file.size, subidoEn: CONTRATO_SUBIDO_EN, bytes: request.body.subarray(start, start + file.size) };
    return ok({ contrato: contratoPublico(inquilino.contrato) });
  });
  mock.on('GET', '/api/inquilinos/:id/contrato', (request) => (vigente(request) ? contratoResponse(vigente(request)) : notFound));
  mock.on('DELETE', '/api/inquilinos/:id/contrato', (request) => {
    const inquilino = vigente(request);
    if (!inquilino) return notFound;
    if (!inquilino.contrato) return contratoResponse(inquilino);
    inquilino.contrato = null;
    return { json: { success: true } };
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
  return inquilinos;
}
