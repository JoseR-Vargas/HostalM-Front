import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider } from '../auth/AuthContext';
import { RECEIPT_OPTIONS_ERROR, buildReceiptOptionsWithStay, useReceiptOptions } from './useReceiptOptions';

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

const SEDES = [
  {
    _id: 's1',
    direccion: 'Humberto Primo 3070',
    activa: true,
    unidades: [
      {
        _id: 'u1',
        tipo: 'habitacion',
        identificador: '4',
        activa: true,
        inquilino: { _id: 'i1', nombre: 'Jennifer', apellido: 'Martínez', dni: '123', email: 'j@example.com' },
      },
      { _id: 'u2', tipo: 'apartamento', identificador: '2A', activa: true, inquilino: null },
    ],
  },
];

beforeEach(() => sessionStorage.setItem('mayelewoo_admin_token', 'abc'));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('useReceiptOptions', () => {
  it('loads GET /api/sedes with the token and builds the combobox options', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: true, data: SEDES }));

    const { result } = renderHook(() => useReceiptOptions(), { wrapper });

    expect(result.current).toEqual({ clientes: [], propiedades: [], error: '' });
    await waitFor(() => expect(result.current.clientes).toHaveLength(1));
    expect(result.current.propiedades.map((o) => o.label)).toEqual([
      'Humberto Primo 3070 Habitación 4',
      'Humberto Primo 3070 Apartamento 2A',
    ]);
    expect(result.current.clientes[0].fill.inquilinoId).toBe('i1');
    expect(result.current.error).toBe('');
    expect(fetch.mock.calls[0][0]).toBe('http://localhost:3000/api/sedes');
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer abc');
  });

  it.each([
    ['an HTTP error', () => Promise.resolve(json({ message: 'x' }, 500))],
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('leaves the options empty with a notice on %s', async (_name, response) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(response);

    const { result } = renderHook(() => useReceiptOptions(), { wrapper });

    await waitFor(() => expect(result.current.error).toBe(RECEIPT_OPTIONS_ERROR));
    expect(RECEIPT_OPTIONS_ERROR).toBe('No se pudieron cargar los inquilinos; podés completar los datos a mano');
    expect(result.current.clientes).toEqual([]);
    expect(result.current.propiedades).toEqual([]);
  });
});

describe('buildReceiptOptionsWithStay', () => {
  it('adds the stay id (`inquilinoId`) to what a tenant option fills (SPEC 19)', () => {
    const { clientes, propiedades } = buildReceiptOptionsWithStay(SEDES);
    expect(clientes.map((o) => o.fill)).toEqual([
      {
        cliente: 'Jennifer Martínez',
        propiedad: 'Humberto Primo 3070 Habitación 4',
        email1: 'j@example.com',
        email2: '',
        inquilinoId: 'i1',
      },
    ]);
    expect(propiedades.map((o) => o.fill)).toEqual([
      {
        cliente: 'Jennifer Martínez',
        propiedad: 'Humberto Primo 3070 Habitación 4',
        email1: 'j@example.com',
        email2: '',
        inquilinoId: 'i1',
      },
      { propiedad: 'Humberto Primo 3070 Apartamento 2A' },
    ]);
  });

  it('keeps labels, values and search texts of the SPEC 03 options', () => {
    const { clientes, propiedades } = buildReceiptOptionsWithStay(SEDES);
    expect(clientes.map(({ value, label }) => [value, label])).toEqual([['i1', 'Jennifer Martínez · DNI 123']]);
    expect(propiedades.map(({ value, label }) => [value, label])).toEqual([
      ['u1', 'Humberto Primo 3070 Habitación 4'],
      ['u2', 'Humberto Primo 3070 Apartamento 2A'],
    ]);
  });
});
