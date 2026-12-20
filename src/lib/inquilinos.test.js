import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildReceiptOptions,
  createInquilino,
  inquilinoLabel,
  liberarInquilino,
  propiedadLabel,
  updateInquilino,
  validateInquilino,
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
