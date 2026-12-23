import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import VoucherForm from './VoucherForm';

const IDENTITY = { nombre: 'Ana', apellido: 'Pérez', dni: '30111222', email: 'ana@example.com', habitacion: '4' };
const fields = { ref4: '1234', monto: '50.000' };
const image = (name = 'a.png', size = 10) => {
  const file = new File(['x'], name, { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const renderForm = (props = {}) => render(<VoucherForm identity={IDENTITY} token="tenant-tok" {...props} />);

// The photos go through the real Preline/Dropzone component: wait for it to load, then use its hidden file input.
const previews = (container) => container.querySelectorAll('[data-hs-file-upload-previews] > *');
const selectFiles = async (container, files) => {
  await waitFor(() => expect(container.querySelector('[data-hs-file-upload]').dataset.ready).toBe('true'));
  fireEvent.change(container.querySelector('.dz-hidden-input'), { target: { files } });
};
const fillForm = async (container, overrides = {}, files = [image()]) => {
  for (const [id, value] of Object.entries({ ...fields, ...overrides })) {
    fireEvent.change(container.querySelector(`#${id}`), { target: { value } });
  }
  if (files) await selectFiles(container, files);
};
const submit = (container) => fireEvent.submit(container.querySelector('#voucherForm'));
const FAILURE_MESSAGE = 'No se pudo enviar el comprobante. Revisá tu conexión e intentá nuevamente.';
const banner = (container) => container.querySelector('.voucher-banner');

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('VoucherForm (SPEC 08)', () => {
  it('shows the identity as text and only asks for the digits, the amount and the photos', async () => {
    const { container, getByTestId } = renderForm();
    const identity = getByTestId('carga-identity');
    expect([...identity.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual([
      'Nombre',
      'Apellido',
      'DNI',
      'Correo electrónico',
      'Habitación',
    ]);
    expect([...identity.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['Ana', 'Pérez', '30111222', 'ana@example.com', '4']);
    expect(within(identity).queryAllByRole('textbox')).toEqual([]);
    for (const id of ['nombre', 'apellido', 'dni', 'email', 'hab']) expect(container.querySelector(`#${id}`)).toBeNull();
    expect(container.querySelector('#ref4')).toBeTruthy();
    expect(container.querySelector('#monto')).toBeTruthy();
    expect(container.querySelector('#submitBtn').textContent).toBe('Enviar Voucher');
    await waitFor(() => expect(container.querySelector('.dz-hidden-input')).toBeTruthy());
  });

  it('strips non-digits from ref4 (max 4) and invalid characters from the amount', () => {
    const { container } = renderForm();
    fireEvent.change(container.querySelector('#ref4'), { target: { value: '12a3456' } });
    expect(container.querySelector('#ref4').value).toBe('1234');
    fireEvent.change(container.querySelector('#monto'), { target: { value: '1a0.0b00,5$' } });
    expect(container.querySelector('#monto').value).toBe('10.000,5');
  });

  it('shows only the first validation error and sends nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    await fillForm(container, { ref4: '12' });
    submit(container);
    expect(banner(container).textContent).toBe('Los últimos 4 dígitos deben ser numéricos');
    expect(banner(container).dataset.tone).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires at least one image', async () => {
    const { container } = renderForm();
    await fillForm(container, {}, null);
    submit(container);
    expect(banner(container).textContent).toBe('Debes adjuntar al menos una imagen del comprobante');
  });

  it('POSTs the multipart payload with the tenant token and the fixed identity, then resets the form', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container, getByTestId } = renderForm();
    await fillForm(container, {}, [image('a.png'), image('b.png')]);
    submit(container);

    expect(container.querySelector('#submitBtn').textContent).toBe('Procesando...');
    await waitFor(() => expect(banner(container)?.textContent).toBe('¡Voucher enviado correctamente!'));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/vouchers');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tenant-tok');
    expect([...init.body.keys()]).toEqual(['nombre', 'apellido', 'dni', 'email', 'ref4', 'hab', 'monto', 'timestamp', 'files', 'files']);
    expect(['nombre', 'dni', 'email', 'hab', 'ref4', 'monto'].map((key) => init.body.get(key))).toEqual([
      'Ana',
      '30111222',
      'ana@example.com',
      '4',
      '1234',
      '50.000',
    ]);
    expect(banner(container).dataset.tone).toBe('success');
    expect(container.querySelector('#ref4').value).toBe('');
    expect(previews(container)).toHaveLength(0);
    expect(getByTestId('carga-identity').textContent).toContain('Ana');
  });

  it('the admin load sends its token and the `inquilinoId` of the stay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm({ token: 'admin-tok', inquilinoId: 'i1' });
    await fillForm(container);
    submit(container);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const { headers, body } = fetchMock.mock.calls[0][1];
    expect(headers.Authorization).toBe('Bearer admin-tok');
    expect(body.get('inquilinoId')).toBe('i1');
  });

  it('on a server error shows the honest error banner and keeps the form', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
    const { container } = renderForm();
    await fillForm(container);
    submit(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe(FAILURE_MESSAGE));
    expect(container.querySelector('#monto').value).toBe('50.000');
    expect(previews(container)).toHaveLength(1);
    expect(container.querySelector('#submitBtn').disabled).toBe(false);
  });

  it('shows the backend message of a rejected load (409)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'La estadía ya terminó' }), { status: 409 })));
    const { container } = renderForm();
    await fillForm(container);
    submit(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe('La estadía ya terminó'));
    expect(banner(container).dataset.tone).toBe('error');
  });

  it('an expired session (401) calls `onUnauthorized`', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
    const onUnauthorized = vi.fn();
    const { container } = renderForm({ onUnauthorized });
    await fillForm(container);
    submit(container);
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
  });

  it('rejects a selection above 50MB immediately and clears the selected files', async () => {
    const { container } = renderForm();
    const big = 30 * 1024 * 1024;
    await selectFiles(container, [image('a', big), image('b', big)]);
    await waitFor(() =>
      expect(banner(container)?.textContent).toBe('Las imágenes superan 50 MB en total. Por favor, selecciona menos imágenes.'),
    );
    await waitFor(() => expect(previews(container)).toHaveLength(0));
  });

  it('keeps a selection that adds up to exactly 50MB', async () => {
    const { container } = renderForm();
    await selectFiles(container, [image('a', 25 * 1024 * 1024), image('b', 25 * 1024 * 1024)]);
    await waitFor(() => expect(previews(container)).toHaveLength(2));
    expect(banner(container)).toBeNull();
  });

  it('flags a non-image as soon as it is selected and never sends it', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    const text = new File(['x'], 'notas.txt', { type: 'text/plain' });
    await fillForm(container, {}, [image('a.png'), text]);
    await waitFor(() => expect(banner(container)?.textContent).toBe('Solo se permiten imágenes'));
    submit(container);
    expect(banner(container).textContent).toBe('Solo se permiten imágenes');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends only the remaining photos after the user removes one', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    await fillForm(container, {}, [image('a.png'), image('b.png'), image('c.png')]);
    await waitFor(() => expect(previews(container)).toHaveLength(3));
    fireEvent.click(previews(container)[1].querySelector('[data-hs-file-upload-remove]'));
    submit(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe('¡Voucher enviado correctamente!'));
    expect(fetchMock.mock.calls[0][1].body.getAll('files').map((f) => f.name)).toEqual(['a.png', 'c.png']);
  });

  it('shows the same error when the network is down and lets the user retry with the same data', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm();
    await fillForm(container);
    submit(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe(FAILURE_MESSAGE));
    submit(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe('¡Voucher enviado correctamente!'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].body.get('ref4')).toBe('1234');
    expect(localStorage.getItem('pendingVouchers')).toBeNull();
  });
});
