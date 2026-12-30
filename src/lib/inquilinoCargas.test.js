import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MIS_CARGAS_PATH,
  fetchMisCargas,
  fetchReciboPdf,
  formatFecha,
  medicionRow,
  reciboArchivoPath,
  reciboRow,
  voucherRow,
} from './inquilinoCargas';
import { API, fail, mockApi, ok, pdf } from '../pages/tenantTestUtils';

afterEach(() => vi.restoreAllMocks());

// Older backends also sent the readings and consumption (SPEC 16); SPEC 18 sends only `_id` and the date.
const MEDICION = {
  _id: 'm1',
  fechaRegistro: '2026-12-20T14:03:00.000Z',
  medicionAnterior: 100,
  medicionActual: 150,
  consumoCalculado: 50,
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
  it('shows only the load date (SPEC 18)', () => {
    expect(medicionRow({ _id: 'm1', fechaRegistro: '2026-12-24T14:03:00.000Z' })).toBe('24/12/2026');
  });

  it('shows no readings, consumption or amount even if an older backend still sends them', () => {
    const row = medicionRow(MEDICION);
    expect(row).toBe('20/12/2026');
    expect(row).not.toMatch(/→|kWh|\$/);
  });
});

describe('voucherRow', () => {
  it('shows date · amount · last 4 digits · status with a capital letter', () => {
    expect(voucherRow(VOUCHER)).toBe('21/12/2026 · $ 15.000,50 · •••• 1234 · Pendiente');
  });

  it('SPEC 26: leaves the last 4 digits out when the voucher has none', () => {
    const { ref4: _ref4, ...sinRef4 } = VOUCHER;
    expect(voucherRow(sinRef4)).toBe('21/12/2026 · $ 15.000,50 · Pendiente');
    expect(voucherRow({ ...VOUCHER, ref4: '' })).toBe('21/12/2026 · $ 15.000,50 · Pendiente');
  });

  it('capitalizes any status', () => {
    expect(voucherRow({ ...VOUCHER, estado: 'aprobado', monto: 20000 })).toBe('21/12/2026 · $ 20.000 · •••• 1234 · Aprobado');
  });
});

describe('reciboRow', () => {
  it('shows period · dd/mm/aaaa of the send date (SPEC 19)', () => {
    expect(reciboRow({ _id: 'r1', periodo: 'Diciembre 2026', enviadoEn: '2026-12-24T18:00:00.000Z' })).toBe(
      'Diciembre 2026 · 24/12/2026',
    );
  });

  it('keeps the period as it was sent and uses the hostal day (Córdoba, UTC-3)', () => {
    expect(reciboRow({ _id: 'r2', periodo: 'Marzo', enviadoEn: '2026-03-01T02:00:00.000Z' })).toBe('Marzo · 28/02/2026');
  });
});

describe('fetchReciboPdf', () => {
  it('reads GET /api/auth/inquilinos/me/recibos/:id/archivo with the tenant token and resolves with an ArrayBuffer', async () => {
    const requests = mockApi({ 'GET /api/auth/inquilinos/me/recibos/r1/archivo': pdf() });

    const buffer = await fetchReciboPdf('tok', 'r1');

    expect(buffer).toBeInstanceOf(ArrayBuffer);
    expect(new TextDecoder().decode(buffer)).toBe('%PDF-1.4');
    expect(reciboArchivoPath('r1')).toBe('/api/auth/inquilinos/me/recibos/r1/archivo');
    expect(requests).toEqual([
      { method: 'GET', path: '/api/auth/inquilinos/me/recibos/r1/archivo', body: undefined, auth: 'Bearer tok' },
    ]);
    expect(String(fetch.mock.calls[0][0])).toBe(`${API}/api/auth/inquilinos/me/recibos/r1/archivo`);
  });

  it.each([
    ['404', 'Recibo no encontrado', 404],
    ['401 (keeps the backend message)', 'Unauthorized', 401],
  ])('rejects with the status and the backend message on a %s', async (_name, message, status) => {
    mockApi({ 'GET /api/auth/inquilinos/me/recibos/r1/archivo': fail(message, status) });
    await expect(fetchReciboPdf('tok', 'r1')).rejects.toMatchObject({ status, message });
  });
});
