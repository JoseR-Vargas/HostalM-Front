import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMeterCalculation,
  fetchAnterior,
  getConsumptionPreview,
  loadSavedPersonalData,
  saveCalculationHistory,
  submitMeterCalculation,
  validateMeterForm,
} from './meterCalculations';

const values = {
  nombre: 'Ana',
  apellido: 'Pérez',
  dni: '30111222',
  habitacion: 'Hab 5',
  medicionAnterior: '3565.3',
  medicionActual: '3625,2',
};
const photos = { hasAnterior: true, hasActual: true };
const photoFile = (name) => new File(['x'], name, { type: 'image/png' });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('validateMeterForm', () => {
  it('accepts a complete form', () => {
    expect(validateMeterForm(values, photos)).toEqual({});
  });

  it('requires every field and both photos', () => {
    const empty = { nombre: '', apellido: '', dni: '', habitacion: '', medicionAnterior: '', medicionActual: '' };
    expect(validateMeterForm(empty, { hasAnterior: false, hasActual: false })).toEqual({
      nombre: 'Este campo es requerido',
      apellido: 'Este campo es requerido',
      dni: 'Este campo es requerido',
      habitacion: 'Este campo es requerido',
      medicionAnterior: 'Este campo es requerido',
      medicionActual: 'Este campo es requerido',
      fotoAnterior: 'Subí la foto de la medición inicial',
      fotoActual: 'Debe cargar la foto del medidor del mes actual',
    });
  });

  it('rejects readings without a decimal separator (normalization only applies to the preview)', () => {
    const errors = validateMeterForm({ ...values, medicionAnterior: '35659' }, photos);
    expect(errors.medicionAnterior).toBe(
      'Formato requerido: número con punto o coma decimal (Ej: 408.7 o 0035,3)',
    );
  });

  it('requires a DNI of 7-8 digits', () => {
    expect(validateMeterForm({ ...values, dni: '123456' }, photos).dni).toBe(
      'Ingrese un DNI válido (7-8 dígitos)',
    );
    expect(validateMeterForm({ ...values, dni: '123456789' }, photos).dni).toBe(
      'Ingrese un DNI válido (7-8 dígitos)',
    );
    expect(validateMeterForm({ ...values, dni: '1234567' }, photos).dni).toBeUndefined();
  });

  it('accepts a current reading equal to the previous one (consumption 0, SPEC 17)', () => {
    expect(validateMeterForm({ ...values, medicionActual: '3565,3' }, photos)).toEqual({});
  });

  it('rejects a current reading lower than the previous one, naming the previous one', () => {
    const errors = validateMeterForm({ ...values, medicionActual: '3565,2' }, photos);
    expect(errors.medicionActual).toBe('La medición actual no puede ser menor que la anterior (3565.3)');
  });

  describe('chained reading (SPEC 17): the anterior is the stored one', () => {
    const chained = { ...values, medicionAnterior: '' };

    it('needs neither the anterior field nor its photo', () => {
      expect(validateMeterForm(chained, { hasActual: true, anterior: 2.45 })).toEqual({});
      expect(validateMeterForm({ ...chained, medicionActual: '' }, { hasActual: false, anterior: 2.45 })).toEqual({
        medicionActual: 'Este campo es requerido',
        fotoActual: 'Debe cargar la foto del medidor del mes actual',
      });
    });

    it('compares against the stored anterior, shown as stored; equal is allowed', () => {
      expect(validateMeterForm({ ...chained, medicionActual: '2,44' }, { hasActual: true, anterior: 2.45 })).toEqual({
        medicionActual: 'La medición actual no puede ser menor que la anterior (2.45)',
      });
      expect(validateMeterForm({ ...chained, medicionActual: '2.45' }, { hasActual: true, anterior: 2.45 })).toEqual({});
      expect(validateMeterForm({ ...chained, medicionActual: '0.0' }, { hasActual: true, anterior: 0 })).toEqual({});
    });
  });
});

describe('getConsumptionPreview', () => {
  it('returns the consumption when current > previous, using normalized readings', () => {
    expect(getConsumptionPreview('3565.3', '3625,2')).toBeCloseTo(59.9, 5);
    expect(getConsumptionPreview('35653', '36252')).toBeCloseTo(59.9, 5);
  });

  it('returns null when the readings do not allow a calculation', () => {
    expect(getConsumptionPreview('', '10.5')).toBeNull();
    expect(getConsumptionPreview('20.5', '10.5')).toBeNull();
  });

  it('equal readings give a consumption of 0, also from an initial reading of 0 (SPEC 17)', () => {
    expect(getConsumptionPreview('10.5', '10.5')).toBe(0);
    expect(getConsumptionPreview('00.00', '02.45')).toBeCloseTo(2.45, 5);
  });

  it('takes the stored anterior as a number', () => {
    expect(getConsumptionPreview(2.45, '4.48')).toBeCloseTo(2.03, 5);
    expect(getConsumptionPreview(2.45, '')).toBeNull();
  });
});

describe('buildMeterCalculation', () => {
  it('initial reading: parses both readings and keeps both photos; consumption and amount are left to the backend', () => {
    const calc = buildMeterCalculation(
      { ...values, nombre: ' Ana ', habitacion: ' Hab 5 ', medicionAnterior: '100.0', medicionActual: '110,5' },
      { fotoAnterior: photoFile('a.png'), fotoActual: photoFile('b.png') },
    );
    expect(Object.keys(calc)).toEqual([
      'nombre', 'apellido', 'dni', 'habitacion', 'medicionActual', 'fotoActual', 'medicionAnterior', 'fotoAnterior',
    ]);
    expect(calc).toMatchObject({ nombre: 'Ana', habitacion: 'Hab 5', dni: '30111222', medicionAnterior: 100, medicionActual: 110.5 });
    expect(calc.fotoAnterior.name).toBe('a.png');
    expect(calc.fotoActual.name).toBe('b.png');
  });

  it('chained reading: only the current reading and its photo', () => {
    const calc = buildMeterCalculation({ ...values, medicionAnterior: '', medicionActual: '4,48' }, { fotoActual: photoFile('b.png') });
    expect(calc).not.toHaveProperty('medicionAnterior');
    expect(calc).not.toHaveProperty('fotoAnterior');
    expect(calc.medicionActual).toBe(4.48);
  });
});

describe('submitMeterCalculation', () => {
  const calc = () =>
    buildMeterCalculation(values, { fotoAnterior: photoFile('a.png'), fotoActual: photoFile('b.png') });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

  it('POSTs multipart data to the main backend without a token by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await submitMeterCalculation(calc());

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/calculos-medidor');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBeUndefined();
    expect([...init.body.keys()]).toEqual([
      'nombre', 'apellido', 'dni', 'habitacion', 'medicionAnterior', 'medicionActual', 'fotoAnterior', 'fotoActual',
    ]);
    expect(init.body.get('medicionActual')).toBe('3625.2');
  });

  it('a chained reading sends only the current reading and its photo (SPEC 17)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await submitMeterCalculation(
      buildMeterCalculation({ ...values, medicionAnterior: '' }, { fotoActual: photoFile('b.png') }),
      { token: 't' },
    );

    expect([...fetchMock.mock.calls[0][1].body.keys()]).toEqual(['nombre', 'apellido', 'dni', 'habitacion', 'medicionActual', 'fotoActual']);
  });

  it('resolves with the saved reading computed by the backend', async () => {
    const data = { medicionAnterior: 3565.3, medicionActual: 3625.2, consumoCalculado: 59.9, montoTotal: 26311.67 };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: true, data })));
    await expect(submitMeterCalculation(calc(), { token: 't' })).resolves.toMatchObject({ data });
  });

  it('sends the token it is given (SPEC 08), not the stored admin session', async () => {
    sessionStorage.setItem('mayelewoo_admin_token', 'admin-tok');
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await submitMeterCalculation(calc(), { token: 'tenant-tok' });

    const { headers, body } = fetchMock.mock.calls[0][1];
    expect(headers.Authorization).toBe('Bearer tenant-tok');
    expect(body.has('inquilinoId')).toBe(false);
  });

  it('adds `inquilinoId` when the admin loads for a tenant', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await submitMeterCalculation(calc(), { token: 'admin-tok', inquilinoId: 'i1' });

    const { headers, body } = fetchMock.mock.calls[0][1];
    expect(headers.Authorization).toBe('Bearer admin-tok');
    expect(body.get('inquilinoId')).toBe('i1');
  });

  it('the error carries the HTTP status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Necesitás una unidad asignada para cargar' }, 409)));
    await expect(submitMeterCalculation(calc(), { token: 't' })).rejects.toMatchObject({
      message: 'Necesitás una unidad asignada para cargar',
      status: 409,
    });
  });

  it('throws the server message on a non-2xx status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Datos inválidos' }, 400)));
    await expect(submitMeterCalculation(calc())).rejects.toThrow('Datos inválidos');
  });

  it('falls back to "Error desconocido" when the error body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 502 })));
    await expect(submitMeterCalculation(calc())).rejects.toThrow('Error desconocido');
  });

  it('throws when the body does not report success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: false, message: 'Nope' })));
    await expect(submitMeterCalculation(calc())).rejects.toThrow('Nope');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: false })));
    await expect(submitMeterCalculation(calc())).rejects.toThrow('Error al procesar los datos');
  });
});

describe('fetchAnterior (SPEC 17)', () => {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const DATA = { inicial: false, medicionAnterior: 2.45, origen: 'previa', fecha: '2026-12-20T14:03:00.000Z', yaCargoEsteMes: false };

  it('the tenant asks with its token and gets the state of its stay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true, data: DATA }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchAnterior('tenant-tok')).resolves.toEqual(DATA);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/calculos-medidor/anterior');
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer tenant-tok');
  });

  it('the admin adds the `inquilinoId` of the stay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true, data: DATA }));
    vi.stubGlobal('fetch', fetchMock);

    await fetchAnterior('admin-tok', 'i1');

    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/calculos-medidor/anterior?inquilinoId=i1');
  });

  it('rejects with the backend message and status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'La estadía ya terminó' }, 409)));
    await expect(fetchAnterior('t')).rejects.toMatchObject({ message: 'La estadía ya terminó', status: 409 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Unauthorized' }, 401)));
    await expect(fetchAnterior('t')).rejects.toMatchObject({ status: 401 });
  });
});

describe('local persistence', () => {
  const calc = (timestamp = 1) => ({
    ...buildMeterCalculation(values, { fotoAnterior: photoFile('a.png'), fotoActual: photoFile('b.png') }),
    timestamp,
  });

  it('saves history without photos and remembers the last calculation', () => {
    saveCalculationHistory(calc(7));
    const history = JSON.parse(localStorage.getItem('meterCalculations'));
    expect(history).toHaveLength(1);
    expect(history[0].fotoAnterior).toBeUndefined();
    expect(history[0].timestamp).toBe(7);
    expect(JSON.parse(localStorage.getItem('lastCalculation')).nombre).toBe('Ana');
  });

  it('keeps only the last 50 history entries', () => {
    for (let i = 1; i <= 52; i += 1) saveCalculationHistory(calc(i));
    const history = JSON.parse(localStorage.getItem('meterCalculations'));
    expect(history).toHaveLength(50);
    expect(history[0].timestamp).toBe(3);
    expect(history[49].timestamp).toBe(52);
  });

  it('loads only the personal fields from the last calculation', () => {
    expect(loadSavedPersonalData()).toEqual({});
    saveCalculationHistory(calc());
    expect(loadSavedPersonalData()).toEqual({
      nombre: 'Ana',
      apellido: 'Pérez',
      dni: '30111222',
      habitacion: 'Hab 5',
    });
  });

  it('ignores corrupted stored data', () => {
    localStorage.setItem('lastCalculation', '{not json');
    expect(loadSavedPersonalData()).toEqual({});
  });
});
