import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIS_CARGAS_PATH, fetchMisCargas, formatFecha, medicionRow, voucherRow } from './inquilinoCargas';
import { API, fail, mockApi, ok } from '../pages/tenantTestUtils';

afterEach(() => vi.restoreAllMocks());

const MEDICION = {
  _id: 'm1',
  fechaRegistro: '2026-12-20T14:03:00.000Z',
  medicionAnterior: 100,
  medicionActual: 150,
  consumoCalculado: 50,
  montoTotal: 12500,
};
const VOUCHER = { _id: 'v1', timestamp: '2026-12-21T10:00:00.000Z', monto: 15000.5, ref4: '1234', estado: 'pendiente' };

describe('fetchMisCargas', () => {
  it('reads GET /api/auth/inquilinos/me/cargas with the tenant token and resolves with both lists', async () => {
    const data = { mediciones: [MEDICION], vouchers: [VOUCHER] };
    const requests = mockApi({ [`GET ${MIS_CARGAS_PATH}`]: ok(data) });

    await expect(fetchMisCargas('tok')).resolves.toEqual(data);
    expect(MIS_CARGAS_PATH).toBe('/api/auth/inquilinos/me/cargas');
    expect(requests).toEqual([{ method: 'GET', path: '/api/auth/inquilinos/me/cargas', body: undefined, auth: 'Bearer tok' }]);
    expect(String(fetch.mock.calls[0][0])).toBe(`${API}/api/auth/inquilinos/me/cargas`);
  });

  it('rejects with status 401 and the backend message when the token is no longer valid', async () => {
    mockApi({ [`GET ${MIS_CARGAS_PATH}`]: fail('Unauthorized', 401) });
    await expect(fetchMisCargas('old')).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
  });
});

describe('formatFecha', () => {
  it('shows dd/mm/aaaa', () => {
    expect(formatFecha('2026-12-20T14:03:00.000Z')).toBe('20/12/2026');
  });

  it('pads day and month with a zero', () => {
    expect(formatFecha('2026-03-05T15:00:00.000Z')).toBe('05/03/2026');
  });

  it('uses the hostal day (Córdoba, UTC-3), not the UTC one', () => {
    expect(formatFecha('2026-03-01T02:00:00.000Z')).toBe('28/02/2026');
  });
});

describe('medicionRow', () => {
  it('shows date · previous → current · kWh · amount', () => {
    expect(medicionRow(MEDICION)).toBe('20/12/2026 · 100 → 150 · 50 kWh · $ 12.500');
  });

  it('keeps the decimals of readings, consumption and amount with a comma', () => {
    expect(
      medicionRow({ ...MEDICION, medicionAnterior: 100.5, medicionActual: 1150.25, consumoCalculado: 1049.75, montoTotal: 1234.5 }),
    ).toBe('20/12/2026 · 100,5 → 1150,25 · 1049,75 kWh · $ 1.234,50');
  });
});

describe('voucherRow', () => {
  it('shows date · amount · last 4 digits · status with a capital letter', () => {
    expect(voucherRow(VOUCHER)).toBe('21/12/2026 · $ 15.000,50 · •••• 1234 · Pendiente');
  });

  it('capitalizes any status', () => {
    expect(voucherRow({ ...VOUCHER, estado: 'aprobado', monto: 20000 })).toBe('21/12/2026 · $ 20.000 · •••• 1234 · Aprobado');
  });
});
