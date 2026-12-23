import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { calculateMontoTotal } from '../lib/measurement';
import MedicionForm from './MedicionForm';

const IDENTITY = { nombre: 'Ana', apellido: 'Pérez', dni: '30111222', email: 'ana@example.com', habitacion: '4' };
const readings = { medicionAnterior: '100.0', medicionActual: '110,5' };

const png = (name = 'a.png', size = 10) => {
  const file = new File(['x'], name, { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

const renderForm = (props = {}) => render(<MedicionForm identity={IDENTITY} token="tenant-tok" {...props} />);

const fillReadings = (container, overrides = {}) => {
  for (const [id, value] of Object.entries({ ...readings, ...overrides })) {
    fireEvent.change(container.querySelector(`#${id}`), { target: { value } });
  }
};
const pickPhotos = (container) => {
  fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png('ant.png')] } });
  fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [png('act.png')] } });
};
const submit = (container) => fireEvent.submit(container.querySelector('#calculatorForm'));
const errorOf = (container, id) =>
  container.querySelector(`#${id}`).closest('.form-group').querySelector('.error-message')?.textContent;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.alert = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('MedicionForm (SPEC 08)', () => {
  it('shows the identity as text, not as fields', () => {
    const { container, getByTestId } = renderForm();
    const identity = getByTestId('carga-identity');
    const rows = [...identity.querySelectorAll('div')].map((row) => [row.querySelector('dt').textContent, row.querySelector('dd').textContent]);
    expect(rows).toEqual([
      ['Nombre', 'Ana'],
      ['Apellido', 'Pérez'],
      ['DNI', '30111222'],
      ['Correo electrónico', 'ana@example.com'],
      ['Habitación', '4'],
    ]);
    expect(within(identity).queryAllByRole('textbox')).toEqual([]);
    for (const id of ['nombre', 'apellido', 'dni', 'habitacion', 'email']) expect(container.querySelector(`#${id}`)).toBeNull();
    expect(container.querySelector('#medicionAnterior')).toBeTruthy();
  });

  it('does not prefill anything from the last calculation saved on the device', () => {
    localStorage.setItem('lastCalculation', JSON.stringify({ nombre: 'Otra', habitacion: 'Hab 9', medicionAnterior: 1 }));
    const { getByTestId } = renderForm();
    expect(getByTestId('carga-identity').textContent).not.toContain('Otra');
  });

  it('sanitizes the reading inputs and shows the consumption preview with one decimal', () => {
    const { container } = renderForm();
    fireEvent.change(container.querySelector('#medicionAnterior'), { target: { value: '1a0,0.5' } });
    expect(container.querySelector('#medicionAnterior').value).toBe('10,05');

    fillReadings(container);
    const preview = container.querySelector('#calculationPreview');
    expect(preview.classList.contains('show')).toBe(true);
    expect(container.querySelector('#consumoCalculado').textContent).toBe('10.5 kWh');

    fillReadings(container, { medicionActual: '90.0' });
    expect(preview.classList.contains('show')).toBe(false);
  });

  it('normalizes the reading on blur and flags a bad format', () => {
    const { container } = renderForm();
    const anterior = container.querySelector('#medicionAnterior');
    fireEvent.change(anterior, { target: { value: '3565,9' } });
    fireEvent.blur(anterior);
    expect(anterior.value).toBe('3565.9');

    fireEvent.change(anterior, { target: { value: '35659' } });
    fireEvent.blur(anterior);
    expect(errorOf(container, 'medicionAnterior')).toBe('Formato requerido: número con punto o coma decimal (Ej: 408.7 o 0035,3)');
    fireEvent.change(anterior, { target: { value: '3565,9' } });
    fireEvent.blur(anterior);
    expect(anterior.closest('.form-group').classList.contains('error')).toBe(false);
  });

  it('toggles capture=environment between camera and gallery', () => {
    const { container } = renderForm();
    const input = container.querySelector('#fotoAnterior');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    const [camera, gallery] = container.querySelectorAll('#fotoAnteriorGroup .upload-btn');
    fireEvent.click(camera);
    expect(input.getAttribute('capture')).toBe('environment');
    fireEvent.click(gallery);
    expect(input.hasAttribute('capture')).toBe(false);
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('previews a valid photo and rejects invalid ones with an alert', async () => {
    const { container } = renderForm();
    fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png()] } });
    await waitFor(() => expect(container.querySelector('#fotoAnteriorGroup').classList.contains('has-photo')).toBe(true));
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [pdf] } });
    expect(window.alert).toHaveBeenCalledWith('Por favor seleccione un archivo de imagen válido');
    fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [png('big.png', 6 * 1024 * 1024)] } });
    expect(window.alert).toHaveBeenCalledWith('La imagen es muy grande. Por favor seleccione una imagen menor a 5MB');
  });

  it('shows the reading and photo errors on submit and does not call the API', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    submit(container);
    expect(errorOf(container, 'medicionAnterior')).toBe('Este campo es requerido');
    expect(errorOf(container, 'medicionActual')).toBe('Este campo es requerido');
    expect(container.querySelector('#fotoAnteriorGroup .error-message').textContent).toBe('Debe cargar la foto del medidor del mes anterior');
    expect(container.querySelector('#fotoActualGroup .error-message').textContent).toBe('Debe cargar la foto del medidor del mes actual');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('flags a current reading that is not greater than the previous one', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    fillReadings(container, { medicionActual: '100.0' });
    pickPhotos(container);
    submit(container);
    expect(errorOf(container, 'medicionActual')).toBe('La medición actual debe ser mayor a la anterior');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the calculation with the tenant token and the fixed identity, shows the result and resets the readings', async () => {
    sessionStorage.setItem('mayelewoo_admin_token', 'admin-tok');
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { container, getByTestId } = renderForm();
    fillReadings(container);
    pickPhotos(container);
    submit(container);

    expect(container.querySelector('#submitBtn').textContent).toBe('Procesando...');
    await waitFor(() => expect(container.querySelector('#resultModal').classList.contains('show')).toBe(true));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/calculos-medidor');
    expect(init.headers.Authorization).toBe('Bearer tenant-tok');
    expect(init.body.get('nombre')).toBe('Ana');
    expect(init.body.get('dni')).toBe('30111222');
    expect(init.body.get('habitacion')).toBe('4');
    expect(init.body.get('medicionAnterior')).toBe('100');
    expect(init.body.get('consumoCalculado')).toBe('10.5');
    expect(init.body.get('montoTotal')).toBe(String(calculateMontoTotal(10.5)));
    expect(init.body.get('fotoActual').name).toBe('act.png');
    expect(init.body.has('inquilinoId')).toBe(false);

    expect(container.querySelector('#modalAmount').textContent).toBe('10.5 kWh');
    expect(JSON.parse(localStorage.getItem('meterCalculations'))).toHaveLength(1);
    expect(container.querySelector('#medicionAnterior').value).toBe('');
    expect(container.querySelector('#fotoAnteriorGroup').classList.contains('has-photo')).toBe(false);
    expect(getByTestId('carga-identity').textContent).toContain('Ana');
    expect(container.querySelector('#submitBtn').textContent).toBe('Enviar');
  });

  it('a DNI the backend stores with dots does not block the load', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm({ identity: { ...IDENTITY, dni: '12.345.678' } });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('the admin load sends its token and the `inquilinoId` of the stay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const { headers, body } = fetchMock.mock.calls[0][1];
    expect(headers.Authorization).toBe('Bearer admin-tok');
    expect(body.get('inquilinoId')).toBe('i1');
  });

  it('tells the truth when the server fails: not registered, can retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Necesitás una unidad asignada para cargar' }, 409)));
    const { container } = renderForm();
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    const message = window.alert.mock.calls[0][0];
    expect(message).toContain('La lectura NO fue registrada.');
    expect(message).toContain('Detalle: Necesitás una unidad asignada para cargar');
    expect(localStorage.getItem('meterCalculations')).toBeNull();
    expect(container.querySelector('#medicionAnterior').value).toBe('100.0');
    expect(container.querySelector('#submitBtn').disabled).toBe(false);
  });

  it('an expired session (401) calls `onUnauthorized` instead of the alert', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Unauthorized' }, 401)));
    const onUnauthorized = vi.fn();
    const { container } = renderForm({ onUnauthorized });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
    expect(window.alert).not.toHaveBeenCalled();
  });
});
