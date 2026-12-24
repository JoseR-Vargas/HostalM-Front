import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeCalculoMetrics,
  deleteCalculo,
  fetchCalculos,
  filterCalculosByMonth,
  formatCalculoFecha,
  formatDecimal1,
  getCalculoFotoUrl,
  hasFoto,
} from './meterRecords';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe('fetchCalculos', () => {
  it('GETs /api/calculos-medidor on the main backend with the Bearer token and unwraps data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true, data: [{ _id: '1' }] }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchCalculos({ token: 'abc' })).resolves.toEqual([{ _id: '1' }]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/calculos-medidor$/);
    expect(init.headers.Authorization).toBe('Bearer abc');
  });

  it('sends no auth header when there is no token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchCalculos({});
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('returns an empty list when the body has no data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: true })));
    await expect(fetchCalculos({ token: 'abc' })).resolves.toEqual([]);
  });

  it('throws with the status on a non-2xx answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 500)));
    await expect(fetchCalculos({ token: 'abc' })).rejects.toThrow('Error del servidor: 500');
  });
});

describe('deleteCalculo (SPEC 18)', () => {
  it('DELETEs /api/calculos-medidor/:id on the main backend with the admin token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true, message: 'Medición borrada' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(deleteCalculo('abc', 'c42')).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/calculos-medidor/c42');
    expect([init.method, init.headers.Authorization]).toEqual(['DELETE', 'Bearer abc']);
  });

  it.each([
    [400, 'Id inválido'],
    [404, 'Medición no encontrada'],
    [403, 'Forbidden resource'],
  ])('rejects with the backend message and status %i', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: false, message }, status)));
    await expect(deleteCalculo('abc', 'c42')).rejects.toMatchObject({ status, message });
  });

  it('rejects a 401 as an expired admin session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Unauthorized' }, 401)));
    await expect(deleteCalculo('old', 'c42')).rejects.toMatchObject({
      status: 401,
      message: 'Tu sesión expiró. Iniciá sesión nuevamente.',
    });
  });
});

describe('getCalculoFotoUrl', () => {
  it('points to the photo endpoints on the main backend', () => {
    expect(getCalculoFotoUrl('42', 'anterior')).toMatch(/\/api\/calculos-medidor\/42\/foto-anterior$/);
    expect(getCalculoFotoUrl('42', 'actual')).toMatch(/\/api\/calculos-medidor\/42\/foto-actual$/);
  });
});

describe('hasFoto', () => {
  it('a chained reading shows the previous reading photo as its anterior (SPEC 17)', () => {
    expect(hasFoto({ medicionPrevia: 'm1', fotoAnteriorData: null }, 'anterior')).toBe(true);
    expect(hasFoto({ medicionPrevia: 'm1', fotoActualData: null }, 'actual')).toBe(false);
  });

  it('requires a stored filename', () => {
    expect(hasFoto({ fotoAnteriorData: { filename: 'a.jpg' } }, 'anterior')).toBe(true);
    expect(hasFoto({ fotoAnteriorData: {} }, 'anterior')).toBe(false);
    expect(hasFoto({}, 'anterior')).toBe(false);
    expect(hasFoto({ fotoActualData: { filename: 'b.jpg' } }, 'actual')).toBe(true);
    expect(hasFoto({ fotoActualData: { filename: 'b.jpg' } }, 'anterior')).toBe(false);
  });
});

describe('filterCalculosByMonth', () => {
  const march = { month: 2, year: 2026 };
  const records = [
    { id: 1, fechaRegistro: '2026-03-10T12:00:00Z' },
    { id: 2, createdAt: '2026-03-11T12:00:00Z' },
    { id: 3, fechaRegistro: '2026-02-10T12:00:00Z', createdAt: '2026-03-11T12:00:00Z' },
    { id: 4, fechaRegistro: '2025-03-10T12:00:00Z' },
    { id: 5 },
    { id: 6, fechaRegistro: 'garbage' },
  ];

  it('prefers fechaRegistro over createdAt and compares month and year', () => {
    expect(filterCalculosByMonth(records, march).map((r) => r.id)).toEqual([1, 2, 5, 6]);
  });

  it('keeps records with a missing or invalid date in every month', () => {
    expect(filterCalculosByMonth(records, { month: 0, year: 2000 }).map((r) => r.id)).toEqual([5, 6]);
  });
});

describe('formatCalculoFecha', () => {
  it('shows dd/mm/aaaa on the hostal day, from fechaRegistro or createdAt, and falls back to a dash', () => {
    expect(formatCalculoFecha({ fechaRegistro: '2026-03-05T15:00:00.000Z', createdAt: '2026-04-01T15:00:00.000Z' })).toBe('05/03/2026');
    expect(formatCalculoFecha({ createdAt: '2026-03-01T02:00:00.000Z' })).toBe('28/02/2026');
    expect(formatCalculoFecha({})).toBe('—');
    expect(formatCalculoFecha({ fechaRegistro: 'garbage' })).toBe('—');
  });
});

describe('formatDecimal1', () => {
  it('shows one decimal', () => {
    expect(formatDecimal1(10.55)).toBe('10.6');
    expect(formatDecimal1(3)).toBe('3.0');
  });
});

describe('computeCalculoMetrics', () => {
  it('sums the consumption and averages it with one decimal', () => {
    const metrics = computeCalculoMetrics([
      { consumoCalculado: 10 },
      { consumoCalculado: 20.5 },
      { consumoCalculado: 0.1 },
    ]);
    expect(metrics).toEqual({ totalRegistros: 3, consumoTotal: '30.6', promedioConsumo: '10.2' });
  });

  it('shows a plain 0 average when there are no records', () => {
    expect(computeCalculoMetrics([])).toEqual({
      totalRegistros: 0,
      consumoTotal: '0.0',
      promedioConsumo: '0',
    });
  });
});
