import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cargaIdentity,
  correccionPayload,
  corregirLecturaAnterior,
  ESTADO_LABELS,
  borrarInquilino,
  buildReceiptOptions,
  createInquilino,
  createInquilinoAdmin,
  fetchInquilinos,
  formatFecha,
  inquilinoLabel,
  resetInquilinoPassword,
  unidadesLibres,
  liberarInquilino,
  propiedadLabel,
  updateInquilino,
  validateInquilino,
  validateCorreccion,
  validateLiberar,
} from './inquilinos';

const BASE = 'http://localhost:3000';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mockFetch = (response) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);

afterEach(() => vi.restoreAllMocks());

const JENNIFER = {
  _id: 'i1',
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jennifer@example.com',
  email2: 'otro@example.com',
  fechaEntrada: '2025-03-01T00:00:00.000Z',
};

const VALID = {
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jennifer@example.com',
  email2: '',
  fechaEntrada: '2025-03-01',
};

describe('labels', () => {
  it('inquilinoLabel joins name and surname', () => {
    expect(inquilinoLabel({ nombre: ' Jennifer ', apellido: 'Martínez' })).toBe('Jennifer Martínez');
  });

  it('propiedadLabel is the sede address followed by the unit', () => {
    expect(propiedadLabel({ direccion: 'Humberto Primo 3070' }, { tipo: 'habitacion', identificador: '4' })).toBe(
      'Humberto Primo 3070 Habitación 4',
    );
  });
});

describe('validateInquilino', () => {
  it('accepts a complete tenant, with or without a second email', () => {
    expect(validateInquilino(VALID)).toEqual({});
    expect(validateInquilino({ ...VALID, email2: 'otro@example.com' })).toEqual({});
  });

  it('reports every missing or invalid field', () => {
    expect(validateInquilino({ nombre: ' ', apellido: '', dni: '', email: 'mal', email2: 'mal', fechaEntrada: '' })).toEqual({
      nombre: 'Ingresá el nombre',
      apellido: 'Ingresá el apellido',
      dni: 'Ingresá el DNI',
      email: 'Ingresá un correo válido',
      email2: 'Ingresá un correo válido',
      fechaEntrada: 'Ingresá la fecha de entrada',
    });
  });

  it('rejects a DNI with no digits or letters, and over-long values', () => {
    expect(validateInquilino({ ...VALID, dni: '. -' }).dni).toBe('El DNI no es válido');
    expect(validateInquilino({ ...VALID, dni: '1'.repeat(21) }).dni).toBe('Máximo 20 caracteres');
    expect(validateInquilino({ ...VALID, nombre: 'x'.repeat(101) }).nombre).toBe('Máximo 100 caracteres');
  });

  it('rejects a second email equal to the first, ignoring case', () => {
    expect(validateInquilino({ ...VALID, email2: 'JENNIFER@example.com' }).email2).toBe(
      'El segundo correo debe ser distinto del primero',
    );
  });
});

describe('validateLiberar', () => {
  it('needs a move-out date not before the move-in date', () => {
    expect(validateLiberar({ fechaSalida: '2025-03-01' }, JENNIFER)).toEqual({});
    expect(validateLiberar({ fechaSalida: '' }, JENNIFER)).toEqual({ fechaSalida: 'Ingresá la fecha de salida' });
    expect(validateLiberar({ fechaSalida: '2025-02-28' }, JENNIFER)).toEqual({
      fechaSalida: 'La fecha de salida no puede ser anterior a la de entrada',
    });
  });
});

describe('API calls', () => {
  it.each([
    ['createInquilino', () => createInquilino('abc', 'u1', VALID), 'POST', '/api/unidades/u1/inquilino', VALID],
    ['updateInquilino', () => updateInquilino('abc', 'i1', { email2: '' }), 'PATCH', '/api/inquilinos/i1', { email2: '' }],
    [
      'liberarInquilino',
      () => liberarInquilino('abc', 'i1', { fechaSalida: '2026-12-20' }),
      'POST',
      '/api/inquilinos/i1/liberar',
      { fechaSalida: '2026-12-20' },
    ],
  ])('%s sends %s %s as JSON', async (_name, call, method, path, payload) => {
    const fetch = mockFetch(json({ success: true, data: { _id: 'x' } }));

    await expect(call()).resolves.toEqual({ _id: 'x' });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${BASE}${path}`);
    expect(init.method).toBe(method);
    expect(init.headers.Authorization).toBe('Bearer abc');
    expect(JSON.parse(init.body)).toEqual(payload);
  });

  it('borrarInquilino sends DELETE /api/inquilinos/:id with the token and no body (SPEC 06)', async () => {
    const data = { estadiasBorradas: 2, cuentaBorrada: true };
    const fetch = mockFetch(json({ success: true, message: 'Inquilino borrado', data }));

    await expect(borrarInquilino('abc', 'i1')).resolves.toEqual(data);

    const [url, init] = fetch.mock.calls[0];
    expect([url, init.method, init.headers.Authorization, init.body]).toEqual([
      `${BASE}/api/inquilinos/i1`,
      'DELETE',
      'Bearer abc',
      undefined,
    ]);
  });

  it.each([
    [404, 'Inquilino no encontrado'],
    [409, 'La estadía ya terminó'],
  ])('borrarInquilino rejects with the backend message on %s', async (status, message) => {
    mockFetch(json({ success: false, message }, status));

    await expect(borrarInquilino('abc', 'i1')).rejects.toMatchObject({ message, status });
  });

  it('rejects with the backend message on 409', async () => {
    mockFetch(json({ success: false, message: 'Ya hay un inquilino vigente con ese DNI' }, 409));

    await expect(createInquilino('abc', 'u1', VALID)).rejects.toMatchObject({
      message: 'Ya hay un inquilino vigente con ese DNI',
      status: 409,
    });
  });
});

describe('buildReceiptOptions', () => {
  const sedes = [
    {
      _id: 's1',
      direccion: 'Humberto Primo 3070',
      activa: true,
      unidades: [
        { _id: 'u1', tipo: 'habitacion', identificador: '4', activa: true, inquilino: JENNIFER },
        { _id: 'u2', tipo: 'apartamento', identificador: '2A', activa: true, inquilino: null },
        { _id: 'u3', tipo: 'habitacion', identificador: '9', activa: false, inquilino: null },
      ],
    },
    {
      _id: 's2',
      direccion: 'Calle Cerrada 1',
      activa: false,
      unidades: [{ _id: 'u4', tipo: 'habitacion', identificador: '1', activa: true, inquilino: null }],
    },
  ];

  const ocupada = {
    cliente: 'Jennifer Martínez',
    propiedad: 'Humberto Primo 3070 Habitación 4',
    email1: 'jennifer@example.com',
    email2: 'otro@example.com',
  };

  it('lists current tenants as clients, filling client, property and both emails', () => {
    const { clientes } = buildReceiptOptions(sedes);

    expect(clientes).toEqual([
      {
        value: 'i1',
        label: 'Jennifer Martínez · DNI 12.345.678',
        search: expect.stringContaining('12345678'),
        fill: ocupada,
      },
    ]);
  });

  it('lists active units of active sedes; an occupied one fills like the client, a free one only the property', () => {
    const { propiedades } = buildReceiptOptions(sedes);

    expect(propiedades.map(({ value, label, fill }) => ({ value, label, fill }))).toEqual([
      { value: 'u1', label: 'Humberto Primo 3070 Habitación 4', fill: ocupada },
      { value: 'u2', label: 'Humberto Primo 3070 Apartamento 2A', fill: { propiedad: 'Humberto Primo 3070 Apartamento 2A' } },
    ]);
  });

  it('empties the second email when the tenant has none', () => {
    const sinEmail2 = [{ ...sedes[0], unidades: [{ ...sedes[0].unidades[0], inquilino: { ...JENNIFER, email2: undefined } }] }];

    expect(buildReceiptOptions(sinEmail2).clientes[0].fill.email2).toBe('');
  });

  it('copes with no sedes', () => {
    expect(buildReceiptOptions(undefined)).toEqual({ clientes: [], propiedades: [] });
  });
});

describe('admin tenant list (SPEC 05)', () => {
  it('fetchInquilinos lists every current stay, or only one state', async () => {
    const spy = mockFetch(json({ success: true, data: [JENNIFER] }));
    await expect(fetchInquilinos('abc')).resolves.toEqual([JENNIFER]);
    expect(spy.mock.calls[0][0]).toBe(`${BASE}/api/inquilinos`);
    expect(spy.mock.calls[0][1].headers.Authorization).toBe('Bearer abc');

    spy.mockResolvedValue(json({ success: true, data: [] }));
    await fetchInquilinos('abc', 'pendiente');
    expect(spy.mock.calls[1][0]).toBe(`${BASE}/api/inquilinos?estado=pendiente`);
  });

  it('createInquilinoAdmin posts to /api/inquilinos', async () => {
    const spy = mockFetch(json({ success: true, data: JENNIFER }, 201));
    const body = { ...VALID, sedeId: 's1' };
    await expect(createInquilinoAdmin('abc', body)).resolves.toEqual(JENNIFER);
    const [url, init] = spy.mock.calls[0];
    expect([url, init.method, JSON.parse(init.body)]).toEqual([`${BASE}/api/inquilinos`, 'POST', body]);
  });

  it('resetInquilinoPassword resolves with the temporary password', async () => {
    const spy = mockFetch(json({ success: true, data: { passwordTemporal: 'Ab3dE5gH7j' } }));
    await expect(resetInquilinoPassword('abc', 'i1')).resolves.toEqual({ passwordTemporal: 'Ab3dE5gH7j' });
    const [url, init] = spy.mock.calls[0];
    expect([url, init.method, init.headers.Authorization]).toEqual([`${BASE}/api/inquilinos/i1/reset-password`, 'POST', 'Bearer abc']);
  });

  it('resetInquilinoPassword shows the 404 message', async () => {
    mockFetch(json({ success: false, message: 'El inquilino no tiene cuenta' }, 404));
    await expect(resetInquilinoPassword('abc', 'i1')).rejects.toMatchObject({ message: 'El inquilino no tiene cuenta', status: 404 });
  });

  it('labels the three states', () => {
    expect(ESTADO_LABELS).toEqual({ pendiente: 'Pendiente', confirmado: 'Confirmado', sin_estadia: 'Sin estadía' });
  });

  it('formatFecha writes a stored date as day/month/year', () => {
    expect(formatFecha('2026-03-05')).toBe('05/03/2026');
    expect(formatFecha('2025-03-01T00:00:00.000Z')).toBe('01/03/2025');
    expect(formatFecha(null)).toBe('');
  });

  it('unidadesLibres lists the free, active units of one sede', () => {
    const sedes = [
      {
        _id: 's1',
        unidades: [
          { _id: 'u1', activa: true, inquilino: null },
          { _id: 'u2', activa: false, inquilino: null },
          { _id: 'u3', activa: true, inquilino: { _id: 'i1' } },
          { _id: 'u4', activa: true },
        ],
      },
      { _id: 's2', unidades: [{ _id: 'u9', activa: true, inquilino: null }] },
    ];
    expect(unidadesLibres(sedes, 's1').map((u) => u._id)).toEqual(['u1', 'u4']);
    expect(unidadesLibres(sedes, 'missing')).toEqual([]);
    expect(unidadesLibres(undefined, 's1')).toEqual([]);
  });
});

describe('cargaIdentity (SPEC 08)', () => {
  it('takes the fixed identity of a load from a stay: the room is the unit identifier', () => {
    expect(
      cargaIdentity({
        _id: 'i1',
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        email: 'jen@example.com',
        unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' },
      }),
    ).toEqual({ nombre: 'Jennifer', apellido: 'Martínez', dni: '12.345.678', email: 'jen@example.com', habitacion: '4' });
  });

  it('leaves the room empty without a unit', () => {
    expect(cargaIdentity({ nombre: 'A', apellido: 'B', dni: 1, email: 'a@b.c', unidad: null }).habitacion).toBe('');
  });
});

describe('correction of the previous reading (SPEC 17)', () => {
  it('validateCorreccion accepts a reading >= 0 and a reason of 3 to 200 characters', () => {
    expect(validateCorreccion({ valor: '2.45', motivo: 'Lectura mal cargada' })).toEqual({});
    expect(validateCorreccion({ valor: '0', motivo: 'abc' })).toEqual({});
    expect(validateCorreccion({ valor: '2,45', motivo: ` ${'a'.repeat(200)} ` })).toEqual({});
  });

  it('validateCorreccion flags an invalid reading and a missing reason with the backend messages', () => {
    const errors = { valor: 'Ingresá una lectura válida', motivo: 'Escribí el motivo de la corrección' };
    expect(validateCorreccion({ valor: '', motivo: '' })).toEqual(errors);
    expect(validateCorreccion({ valor: '-1', motivo: '  ab ' })).toEqual(errors);
    expect(validateCorreccion({ valor: 'abc', motivo: 'a'.repeat(201) })).toEqual(errors);
  });

  it('correccionPayload sends the reading as a number and the trimmed reason', () => {
    expect(correccionPayload({ valor: ' 2,45 ', motivo: '  Lectura mal cargada ' })).toEqual({ valor: 2.45, motivo: 'Lectura mal cargada' });
  });

  it('corregirLecturaAnterior sends PATCH /api/inquilinos/:id/lectura-anterior and resolves with the correction', async () => {
    const lecturaCorregida = { valor: 2.45, motivo: 'Lectura mal cargada', fecha: '2026-12-20T14:03:00.000Z' };
    const spy = mockFetch(json({ success: true, data: { lecturaCorregida } }));
    await expect(corregirLecturaAnterior('abc', 'i1', { valor: 2.45, motivo: 'Lectura mal cargada' })).resolves.toEqual({ lecturaCorregida });
    const [url, init] = spy.mock.calls[0];
    expect([url, init.method, init.headers.Authorization, JSON.parse(init.body)]).toEqual([
      `${BASE}/api/inquilinos/i1/lectura-anterior`,
      'PATCH',
      'Bearer abc',
      { valor: 2.45, motivo: 'Lectura mal cargada' },
    ]);
  });

  it('corregirLecturaAnterior rejects with the backend message', async () => {
    mockFetch(json({ success: false, message: 'La estadía ya terminó' }, 409));
    await expect(corregirLecturaAnterior('abc', 'i1', { valor: 1, motivo: 'abc' })).rejects.toMatchObject({ message: 'La estadía ya terminó', status: 409 });
  });
});
