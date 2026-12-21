import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_EXPIRED_MESSAGE,
  TIPOS_UNIDAD,
  createSede,
  createUnidad,
  fetchSedes,
  unidadLabel,
  updateSede,
  updateUnidad,
  validateSede,
  validateUnidad,
  visibleSedes,
} from './sedes';

const BASE = 'http://localhost:3000';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mockFetch = (response) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);

afterEach(() => vi.restoreAllMocks());

describe('unidadLabel', () => {
  it('shows the type and the identifier', () => {
    expect(unidadLabel({ tipo: 'habitacion', identificador: '3' })).toBe('Habitación 3');
    expect(unidadLabel({ tipo: 'apartamento', identificador: '2A' })).toBe('Apartamento 2A');
    expect(unidadLabel({ tipo: 'apartamento', identificador: ' 2B ' })).toBe('Apartamento 2B');
  });

  it('offers exactly the two unit types', () => {
    expect(TIPOS_UNIDAD).toEqual([
      { value: 'habitacion', label: 'Habitación' },
      { value: 'apartamento', label: 'Apartamento' },
    ]);
  });
});

describe('validateSede', () => {
  it('accepts a name and an address', () => {
    expect(validateSede({ nombre: 'Apart Centro', direccion: 'Calle 1' })).toEqual({});
  });

  it('requires both fields after trimming', () => {
    expect(validateSede({ nombre: '  ', direccion: '' })).toEqual({
      nombre: 'Ingresá el nombre de la sede',
      direccion: 'Ingresá la dirección',
    });
  });

  it('limits the name to 100 and the address to 200 characters', () => {
    expect(validateSede({ nombre: 'x'.repeat(101), direccion: 'y'.repeat(201) })).toEqual({
      nombre: 'Máximo 100 caracteres',
      direccion: 'Máximo 200 caracteres',
    });
    expect(validateSede({ nombre: 'x'.repeat(100), direccion: 'y'.repeat(200) })).toEqual({});
  });
});

describe('validateUnidad', () => {
  it('accepts a known type and an identifier', () => {
    expect(validateUnidad({ tipo: 'apartamento', identificador: '2A' })).toEqual({});
  });

  it('rejects an unknown type and an empty or long identifier', () => {
    expect(validateUnidad({ tipo: '', identificador: ' ' })).toEqual({
      tipo: 'Elegí habitación o apartamento',
      identificador: 'Ingresá el identificador (por ejemplo 3 o 2A)',
    });
    expect(validateUnidad({ tipo: 'habitacion', identificador: 'x'.repeat(101) })).toEqual({
      identificador: 'Máximo 100 caracteres',
    });
  });
});

describe('visibleSedes', () => {
  const sedes = [
    {
      _id: 's1',
      activa: true,
      unidades: [
        { _id: 'u1', activa: true },
        { _id: 'u2', activa: false },
      ],
    },
    { _id: 's2', activa: false, unidades: [{ _id: 'u3', activa: true }] },
  ];

  it('hides inactive sedes and units by default', () => {
    expect(visibleSedes(sedes, false)).toEqual([{ ...sedes[0], unidades: [sedes[0].unidades[0]] }]);
  });

  it('shows everything when inactive items are requested', () => {
    expect(visibleSedes(sedes, true)).toEqual(sedes);
  });
});

describe('API calls', () => {
  it('fetchSedes GETs /api/sedes with the token and resolves with data', async () => {
    const fetch = mockFetch(json({ success: true, data: [{ _id: 's1' }] }));

    await expect(fetchSedes('abc')).resolves.toEqual([{ _id: 's1' }]);

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${BASE}/api/sedes`);
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer abc');
  });

  it.each([
    ['createSede', () => createSede('abc', { nombre: 'A', direccion: 'B' }), 'POST', '/api/sedes', { nombre: 'A', direccion: 'B' }],
    ['updateSede', () => updateSede('abc', 's1', { activa: false }), 'PATCH', '/api/sedes/s1', { activa: false }],
    [
      'createUnidad',
      () => createUnidad('abc', 's1', { tipo: 'habitacion', identificador: '3' }),
      'POST',
      '/api/sedes/s1/unidades',
      { tipo: 'habitacion', identificador: '3' },
    ],
    ['updateUnidad', () => updateUnidad('abc', 'u1', { activa: true }), 'PATCH', '/api/unidades/u1', { activa: true }],
  ])('%s sends %s %s as JSON', async (_name, call, method, path, payload) => {
    const fetch = mockFetch(json({ success: true, data: { _id: 'x' } }, method === 'POST' ? 201 : 200));

    await expect(call()).resolves.toEqual({ _id: 'x' });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${BASE}${path}`);
    expect(init.method).toBe(method);
    expect(init.headers.Authorization).toBe('Bearer abc');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual(payload);
  });

  it('rejects with the backend message on 409', async () => {
    mockFetch(json({ success: false, message: 'Ya existe Apartamento 2A en esta sede' }, 409));

    await expect(createUnidad('abc', 's1', { tipo: 'apartamento', identificador: '2a' })).rejects.toMatchObject({
      message: 'Ya existe Apartamento 2A en esta sede',
      status: 409,
    });
  });

  it('joins validation messages sent as a list', async () => {
    mockFetch(json({ success: false, message: ['a', 'b'] }, 400));

    await expect(createSede('abc', {})).rejects.toThrow('a. b');
  });

  it('rejects with a session message on 401', async () => {
    mockFetch(json({ success: false, message: 'Authentication token required' }, 401));

    await expect(fetchSedes(null)).rejects.toMatchObject({ message: SESSION_EXPIRED_MESSAGE, status: 401 });
  });

  it('rejects with the status when the body is not JSON', async () => {
    mockFetch(new Response('oops', { status: 500 }));

    await expect(fetchSedes('abc')).rejects.toThrow('Error del servidor: 500');
  });
});
