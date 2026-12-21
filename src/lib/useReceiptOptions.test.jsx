import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider } from '../auth/AuthContext';
import { RECEIPT_OPTIONS_ERROR, useReceiptOptions } from './useReceiptOptions';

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
    expect(result.current.propiedades.map((o) => o.label)).toEqual(['Humberto Primo 3070 Habitación 4']);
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
