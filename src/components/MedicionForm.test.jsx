import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import MedicionForm from './MedicionForm';

const IDENTITY = { nombre: 'Ana', apellido: 'Pérez', dni: '30111222', email: 'ana@example.com', habitacion: '4' };
const readings = { medicionAnterior: '100.0', medicionActual: '110,5' };

const png = (name = 'a.png', size = 10) => {
  const file = new File(['x'], name, { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

const ANTERIOR_URL = 'http://localhost:3000/api/calculos-medidor/anterior';
const INICIAL = { inicial: true, medicionAnterior: null, origen: 'inicial', fecha: null, yaCargoEsteMes: false };
const PREVIA = { inicial: false, medicionAnterior: 2.45, origen: 'previa', fecha: '2026-12-20T14:03:00.000Z', yaCargoEsteMes: false };
const SAVED = { _id: 'm1', medicionAnterior: 100, medicionActual: 110.5, consumoCalculado: 10.5, montoTotal: 4612.23 };

/**
 * Stubs fetch: GET /api/calculos-medidor/anterior answers `anterior` (the chain state, or `{ status, body }`) and
 * POST /api/calculos-medidor answers `post` (`{ status, body }`). Returns the fetch mock.
 */
function stubApi({ anterior = INICIAL, post = { body: { success: true, data: SAVED } } } = {}) {
  const fetchMock = vi.fn((url) => {
    if (url.startsWith(ANTERIOR_URL)) {
      const answer = anterior.body ? anterior : { body: { success: true, data: anterior } };
      return Promise.resolve(json(answer.body, answer.status));
    }
    return Promise.resolve(json(post.body, post.status));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const postCalls = (fetchMock) => fetchMock.mock.calls.filter(([url]) => !url.startsWith(ANTERIOR_URL));

/** Renders the form and waits until the chain state is loaded (the form, a notice or an error is shown). */
async function renderForm(props = {}) {
  const view = render(<MedicionForm identity={IDENTITY} token="tenant-tok" {...props} />);
  await waitFor(() => expect(view.container.querySelector('#calculatorForm, [data-testid="medicion-notice"], [role="alert"]')).toBeTruthy());
  return view;
}

const fillReadings = (container, overrides = {}, base = readings) => {
  for (const [id, value] of Object.entries({ ...base, ...overrides })) {
    fireEvent.change(container.querySelector(`#${id}`), { target: { value } });
  }
};
const pickPhotos = (container) => {
  if (container.querySelector('#fotoAnterior')) {
    fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png('ant.png')] } });
  }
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
  it('shows the identity as text, not as fields', async () => {
    stubApi();
    const { container, getByTestId } = await renderForm();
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

  it('does not prefill anything from the last calculation saved on the device', async () => {
    stubApi();
    localStorage.setItem('lastCalculation', JSON.stringify({ nombre: 'Otra', habitacion: 'Hab 9', medicionAnterior: 1 }));
    const { getByTestId } = await renderForm();
    expect(getByTestId('carga-identity').textContent).not.toContain('Otra');
  });

  it('sanitizes the reading inputs and shows the consumption preview with one decimal', async () => {
    stubApi();
    const { container } = await renderForm();
    fireEvent.change(container.querySelector('#medicionAnterior'), { target: { value: '1a0,0.5' } });
    expect(container.querySelector('#medicionAnterior').value).toBe('10,05');

    fillReadings(container);
    const preview = container.querySelector('#calculationPreview');
    expect(preview.classList.contains('show')).toBe(true);
    expect(container.querySelector('#consumoCalculado').textContent).toBe('10.5 kWh');

    fillReadings(container, { medicionActual: '90.0' });
    expect(preview.classList.contains('show')).toBe(false);
  });

  it('normalizes the reading on blur and flags a bad format', async () => {
    stubApi();
    const { container } = await renderForm();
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

  it('toggles capture=environment between camera and gallery', async () => {
    stubApi();
    const { container } = await renderForm();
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
    stubApi();
    const { container } = await renderForm();
    fireEvent.change(container.querySelector('#fotoAnterior'), { target: { files: [png()] } });
    await waitFor(() => expect(container.querySelector('#fotoAnteriorGroup').classList.contains('has-photo')).toBe(true));
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [pdf] } });
    expect(window.alert).toHaveBeenCalledWith('Por favor seleccione un archivo de imagen válido');
    fireEvent.change(container.querySelector('#fotoActual'), { target: { files: [png('big.png', 6 * 1024 * 1024)] } });
    expect(window.alert).toHaveBeenCalledWith('La imagen es muy grande. Por favor seleccione una imagen menor a 5MB');
  });

  it('shows the reading and photo errors on submit and does not call the API', async () => {
    const fetchMock = stubApi();
    const { container } = await renderForm();
    submit(container);
    expect(errorOf(container, 'medicionAnterior')).toBe('Este campo es requerido');
    expect(errorOf(container, 'medicionActual')).toBe('Este campo es requerido');
    expect(container.querySelector('#fotoAnteriorGroup .error-message').textContent).toBe('Subí la foto de la medición inicial');
    expect(container.querySelector('#fotoActualGroup .error-message').textContent).toBe('Debe cargar la foto del medidor del mes actual');
    expect(postCalls(fetchMock)).toEqual([]);
  });

  it('sends the initial load with the tenant token and the fixed identity, shows the saved result and then the notice', async () => {
    sessionStorage.setItem('mayelewoo_admin_token', 'admin-tok');
    const fetchMock = stubApi();
    const { container, getByTestId } = await renderForm();
    fillReadings(container);
    pickPhotos(container);
    submit(container);

    expect(container.querySelector('#submitBtn').textContent).toBe('Procesando...');
    await waitFor(() => expect(container.querySelector('#resultModal').classList.contains('show')).toBe(true));

    const [url, init] = postCalls(fetchMock)[0];
    expect(url).toBe('http://localhost:3000/api/calculos-medidor');
    expect(init.headers.Authorization).toBe('Bearer tenant-tok');
    expect([...init.body.keys()]).toEqual([
      'nombre', 'apellido', 'dni', 'habitacion', 'medicionAnterior', 'medicionActual', 'fotoAnterior', 'fotoActual',
    ]);
    expect(init.body.get('nombre')).toBe('Ana');
    expect(init.body.get('dni')).toBe('30111222');
    expect(init.body.get('habitacion')).toBe('4');
    expect(init.body.get('medicionAnterior')).toBe('100');
    expect(init.body.get('medicionActual')).toBe('110.5');
    expect(init.body.get('fotoAnterior').name).toBe('ant.png');
    expect(init.body.get('fotoActual').name).toBe('act.png');

    expect(container.querySelector('#modalAmount').textContent).toBe('10.5 kWh');
    expect(JSON.parse(localStorage.getItem('meterCalculations'))).toHaveLength(1);
    // This month is loaded: the notice replaces the form.
    expect(container.querySelector('#calculatorForm')).toBeNull();
    expect(getByTestId('medicion-notice').textContent).toBe('Ya cargaste la medición de este mes.');
    fireEvent.click(container.querySelector('.close-modal'));
    expect(container.querySelector('#resultModal').classList.contains('show')).toBe(false);
  });

  it('a DNI the backend stores with dots does not block the load', async () => {
    const fetchMock = stubApi();
    const { container } = await renderForm({ identity: { ...IDENTITY, dni: '12.345.678' } });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(postCalls(fetchMock)).toHaveLength(1));
  });

  it('the admin load sends its token and the `inquilinoId` of the stay', async () => {
    const fetchMock = stubApi();
    const { container } = await renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(postCalls(fetchMock)).toHaveLength(1));
    const { headers, body } = postCalls(fetchMock)[0][1];
    expect(headers.Authorization).toBe('Bearer admin-tok');
    expect(body.get('inquilinoId')).toBe('i1');
  });

  it('tells the truth when the server fails: not registered, can retry', async () => {
    stubApi({ post: { status: 409, body: { message: 'Necesitás una unidad asignada para cargar' } } });
    const { container } = await renderForm();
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
    stubApi({ post: { status: 401, body: { message: 'Unauthorized' } } });
    const onUnauthorized = vi.fn();
    const { container } = await renderForm({ onUnauthorized });
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
    expect(window.alert).not.toHaveBeenCalled();
  });
});

describe('MedicionForm: chained previous reading (SPEC 17)', () => {
  const anteriorText = (container) => container.querySelector('[data-testid="medicion-anterior"]')?.textContent;

  it('asks for the chain state with the tenant token, and the admin with its token and `inquilinoId`', async () => {
    const fetchMock = stubApi();
    await renderForm();
    expect(fetchMock.mock.calls[0][0]).toBe(ANTERIOR_URL);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tenant-tok');
    cleanup();

    const adminFetch = stubApi();
    await renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    expect(adminFetch.mock.calls[0][0]).toBe(`${ANTERIOR_URL}?inquilinoId=i1`);
    expect(adminFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer admin-tok');
  });

  it('first load: «Medición inicial» with its help and its photo, plus the current reading and its photo', async () => {
    stubApi();
    const { container, getByText } = await renderForm();
    expect(container.querySelector('label[for="medicionAnterior"]').textContent).toBe('Medición inicial *');
    expect(getByText('Es la lectura del medidor al empezar tu estadía. Se carga una sola vez.')).toBeTruthy();
    expect(container.querySelector('#fotoAnteriorGroup h4').textContent).toBe('Foto de la medición inicial *');
    expect(container.querySelector('label[for="medicionActual"]').textContent).toBe('Medición del mes actual *');
    expect(container.querySelector('#fotoActualGroup h4').textContent).toBe('Foto del medidor - Mes actual *');
    expect(anteriorText(container)).toBeUndefined();
  });

  it('an initial reading of 0 is valid and its preview counts from 0', async () => {
    stubApi();
    const { container } = await renderForm();
    fillReadings(container, {}, { medicionAnterior: '00.00', medicionActual: '02.45' });
    expect(container.querySelector('#consumoCalculado').textContent).toBe('2.5 kWh');
  });

  it('next loads: the previous reading as fixed text with its date, no field and only the current photo', async () => {
    stubApi({ anterior: PREVIA });
    const { container } = await renderForm();
    expect(anteriorText(container)).toBe('Medición anterior: 2.45 (del 20/12/2026)');
    expect(container.querySelector('#medicionAnterior')).toBeNull();
    expect(container.querySelector('#fotoAnterior')).toBeNull();
    expect(container.querySelector('label[for="medicionActual"]').textContent).toBe('Medición del mes actual *');
    expect(container.querySelector('#fotoActual')).toBeTruthy();
  });

  it('the date is the day in Argentina, whatever the device time zone', async () => {
    stubApi({ anterior: { ...PREVIA, fecha: '2026-12-21T02:30:00.000Z' } });
    const { container } = await renderForm();
    expect(anteriorText(container)).toBe('Medición anterior: 2.45 (del 20/12/2026)');
  });

  it('a corrected previous reading says the hostal corrected it', async () => {
    stubApi({ anterior: { ...PREVIA, origen: 'correccion' } });
    const { container } = await renderForm();
    expect(anteriorText(container)).toBe('Medición anterior: 2.45 (corregida por el hostal el 20/12/2026)');
  });

  it('a chained load previews from the stored reading and sends only the current reading and its photo', async () => {
    const fetchMock = stubApi({ anterior: PREVIA, post: { body: { success: true, data: { ...SAVED, medicionAnterior: 2.45, medicionActual: 4.48, consumoCalculado: 2.03 } } } });
    const { container } = await renderForm();
    fillReadings(container, {}, { medicionActual: '4,48' });
    expect(container.querySelector('#consumoCalculado').textContent).toBe('2.0 kWh');
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(postCalls(fetchMock)).toHaveLength(1));
    const { body } = postCalls(fetchMock)[0][1];
    expect([...body.keys()]).toEqual(['nombre', 'apellido', 'dni', 'habitacion', 'medicionActual', 'fotoActual']);
    expect(body.get('medicionActual')).toBe('4.48');
  });

  it('a current reading equal to the previous one is sent, with a consumption of 0', async () => {
    const fetchMock = stubApi({ anterior: PREVIA, post: { body: { success: true, data: { ...SAVED, consumoCalculado: 0, montoTotal: 0 } } } });
    const { container } = await renderForm();
    fillReadings(container, {}, { medicionActual: '2.45' });
    expect(container.querySelector('#consumoCalculado').textContent).toBe('0.0 kWh');
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(container.querySelector('#resultModal').classList.contains('show')).toBe(true));
    expect(postCalls(fetchMock)).toHaveLength(1);
    expect(container.querySelector('#modalAmount').textContent).toBe('0.0 kWh');
  });

  it('a current reading lower than the previous one is flagged and nothing is sent', async () => {
    const fetchMock = stubApi({ anterior: PREVIA });
    const { container } = await renderForm();
    fillReadings(container, {}, { medicionActual: '2.44' });
    expect(container.querySelector('#calculationPreview').classList.contains('show')).toBe(false);
    pickPhotos(container);
    submit(container);
    expect(errorOf(container, 'medicionActual')).toBe('La medición actual no puede ser menor que la anterior (2.45)');
    expect(postCalls(fetchMock)).toEqual([]);
  });

  it('the initial load flags a current reading lower than the initial one', async () => {
    const fetchMock = stubApi();
    const { container } = await renderForm();
    fillReadings(container, { medicionActual: '90.0' });
    pickPhotos(container);
    submit(container);
    expect(errorOf(container, 'medicionActual')).toBe('La medición actual no puede ser menor que la anterior (100.0)');
    expect(postCalls(fetchMock)).toEqual([]);
  });

  it('the result after saving shows the consumption the backend calculated', async () => {
    stubApi({ post: { body: { success: true, data: { ...SAVED, consumoCalculado: 7.5 } } } });
    const { container } = await renderForm();
    fillReadings(container);
    pickPhotos(container);
    submit(container);
    await waitFor(() => expect(container.querySelector('#resultModal').classList.contains('show')).toBe(true));
    expect(container.querySelector('#modalAmount').textContent).toBe('7.5 kWh');
  });

  it('a tenant that already loaded this month sees the notice instead of the form', async () => {
    stubApi({ anterior: { ...PREVIA, yaCargoEsteMes: true } });
    const { container, getByTestId } = await renderForm();
    expect(getByTestId('medicion-notice').textContent).toBe('Ya cargaste la medición de este mes.');
    expect(container.querySelector('#calculatorForm')).toBeNull();
  });

  it('the admin sees that the tenant already has this month\'s reading', async () => {
    stubApi({ anterior: { ...PREVIA, yaCargoEsteMes: true } });
    const { container, getByTestId } = await renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    expect(getByTestId('medicion-notice').textContent).toBe('Este inquilino ya tiene la medición de este mes.');
    expect(container.querySelector('#calculatorForm')).toBeNull();
  });

  it('when the chain state does not load, says so instead of showing the form', async () => {
    stubApi({ anterior: { status: 500, body: { message: 'boom' } } });
    const { container, getByRole } = await renderForm();
    expect(getByRole('alert').textContent).toBe('No se pudo cargar la medición anterior.');
    expect(container.querySelector('#calculatorForm')).toBeNull();
  });

  it('a backend 4xx on the chain state also shows its message', async () => {
    stubApi({ anterior: { status: 409, body: { message: 'La estadía ya terminó' } } });
    const { getByRole } = await renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    expect(getByRole('alert').textContent).toBe('No se pudo cargar la medición anterior.La estadía ya terminó');
  });

  it('an expired session (401) while reading the chain state calls `onUnauthorized`', async () => {
    stubApi({ anterior: { status: 401, body: { message: 'Unauthorized' } } });
    const onUnauthorized = vi.fn();
    render(<MedicionForm identity={IDENTITY} token="tenant-tok" onUnauthorized={onUnauthorized} />);
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
  });
});
