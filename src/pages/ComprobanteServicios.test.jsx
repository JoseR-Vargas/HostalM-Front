import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { downloadPdf } from '../lib/pdf';
import { getDefaultReceiptDate } from '../lib/receipts';
import { RECEIPT_OPTIONS_ERROR, buildReceiptOptionsWithStay, useReceiptOptions } from '../lib/useReceiptOptions';
import ComprobanteServicios from './ComprobanteServicios';

// The bell polls the same endpoints these tests mock; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));

vi.mock('../lib/pdf', () => ({ downloadPdf: vi.fn() }));
// GET /api/sedes is loaded by this hook (it has its own tests); here it returns the options each test sets.
vi.mock('../lib/useReceiptOptions', async (importOriginal) => ({ ...(await importOriginal()), useReceiptOptions: vi.fn() }));

// The Preline plugins never finish loading here, so the form is driven through the native controls the period and date
// fields fall back to (the fields and their plugins have their own tests; `e2e/receipts.spec.js` covers the real ones).
vi.mock('@preline/select/non-auto.mjs', () => new Promise(() => {}));
vi.mock('@preline/datepicker/non-auto.mjs', () => new Promise(() => {}));

const renderPage = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <ComprobanteServicios />
      </MemoryRouter>
    </AuthProvider>,
  );

const type = (container, id, value) => fireEvent.change(container.querySelector(`#${id}`), { target: { value } });
const fill = (container, overrides = {}) => {
  const values = {
    cliente: 'Jennifer Martínez',
    propiedad: 'Humberto Primo 3070 Habitación 4',
    periodo: 'Octubre',
    fechaRecibo: '2026-10-19',
    montoAgua: '5.000',
    montoLuz: '8.000,50',
    ...overrides,
  };
  for (const [id, value] of Object.entries(values)) type(container, id, value);
};
const generate = (container) => fireEvent.click(container.querySelector('#btnGenerar'));
const text = (container, id) => container.querySelector(`#${id}`).textContent;
const erroredGroups = (container) => [...container.querySelectorAll('.form-group.error')].map((g) => g.id);

beforeEach(() => {
  sessionStorage.setItem('mayelewoo_admin_token', 'abc');
  useReceiptOptions.mockReturnValue({ clientes: [], propiedades: [], error: '' });
  downloadPdf.mockReset();
  downloadPdf.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('ComprobanteServicios', () => {
  it('renders the form with today as the default date', () => {
    const { container, getByText } = renderPage();
    expect(getByText('Recibo servicios', { selector: 'h3.section-title' })).toBeTruthy();
    expect(getByText('Completá los datos y descargá el PDF del comprobante')).toBeTruthy();
    expect(container.querySelector('#fechaRecibo').value).toBe(getDefaultReceiptDate());
    expect(container.querySelector('label[for="montoAgua"]').textContent).toBe('Monto Agua ($)');
    expect(container.querySelector('label[for="montoLuz"]').textContent).toBe('Monto Luz ($)');
    expect(container.querySelector('#btnGenerar').textContent).toBe('Generar Comprobante de Servicios');
    expect([...container.querySelectorAll('nav.nav-menu a')].map((a) => a.textContent)).toEqual(['Pagos recibidos', 'Recibo servicios', 'Mediciones de luz', 'Recibo alquiler', 'Calculadora kWh', 'Sedes', 'Inquilinos']);
  });

  it('renders the PAGADO stamp inside the hidden A4 template', () => {
    const { container } = renderPage();
    const wrapper = container.querySelector('#pdfTemplate');
    expect(wrapper.style.display).toBe('none');
    expect(wrapper.textContent).toContain('PAGADO');
    expect(wrapper.textContent).toContain('COMPROBANTE DE SERVICIOS');
    expect(wrapper.textContent).toContain('Agua:');
    expect(wrapper.textContent).toContain('Luz Eléctrica:');
  });

  it('adds thousands dots to both amounts while typing', () => {
    const { container } = renderPage();
    type(container, 'montoAgua', '5000');
    type(container, 'montoLuz', '8000,5');
    expect(container.querySelector('#montoAgua').value).toBe('5.000');
    expect(container.querySelector('#montoLuz').value).toBe('8.000,5');
  });

  it('shows the form values and the water + light total in the template', () => {
    const { container } = renderPage();
    fill(container);
    expect(text(container, 'pdf-fecha')).toBe('19/10/2026');
    expect(text(container, 'pdf-cliente')).toBe('JENNIFER MARTÍNEZ');
    expect(text(container, 'pdf-propiedad')).toBe('HUMBERTO PRIMO 3070 HABITACIÓN 4');
    expect(text(container, 'pdf-periodo')).toBe('OCTUBRE');
    expect(text(container, 'pdf-periodo-luz')).toBe('OCTUBRE');
    expect(text(container, 'pdf-monto-agua')).toBe('$5.000,00');
    expect(text(container, 'pdf-monto-luz')).toBe('$8.000,50');
    expect(text(container, 'pdf-total')).toBe('$13.000,50');
  });

  it('flags every invalid field and does not generate', () => {
    const { container } = renderPage();
    type(container, 'fechaRecibo', '');
    generate(container);
    expect(erroredGroups(container)).toEqual([
      'group-cliente',
      'group-propiedad',
      'group-periodo',
      'group-fecha',
      'group-montoAgua',
      'group-montoLuz',
    ]);
    expect(downloadPdf).not.toHaveBeenCalled();
  });

  it('flags only the amount that is not valid', () => {
    const { container } = renderPage();
    fill(container, { montoLuz: '0' });
    generate(container);
    expect(erroredGroups(container)).toEqual(['group-montoLuz']);
    expect(downloadPdf).not.toHaveBeenCalled();
  });

  it('downloads the PDF with the services file name and clears previous errors', async () => {
    const { container } = renderPage();
    generate(container);
    expect(erroredGroups(container)).toHaveLength(5);

    fill(container);
    generate(container);
    await waitFor(() => expect(downloadPdf).toHaveBeenCalledTimes(1));
    expect(downloadPdf).toHaveBeenCalledWith(
      container.querySelector('#pdfTemplate'),
      'Comprobante_Servicios_Jennifer_Martínez_Octubre.pdf',
    );
    expect(erroredGroups(container)).toEqual([]);
  });

  it('shows the processing state while the PDF is being built', async () => {
    let finish;
    downloadPdf.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { container } = renderPage();
    fill(container);

    generate(container);
    const button = container.querySelector('#btnGenerar');
    await waitFor(() => expect(button.textContent).toBe('Generando PDF...'));
    expect(button.classList.contains('processing')).toBe(true);

    await act(async () => finish());
    expect(button.textContent).toBe('Generar Comprobante de Servicios');
    expect(button.classList.contains('processing')).toBe(false);
  });

  it('alerts and recovers when the PDF generation fails', async () => {
    downloadPdf.mockRejectedValue(new Error('canvas failed'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = renderPage();
    fill(container);

    generate(container);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Error al generar el PDF. Intentá de nuevo.'));
    await waitFor(() =>
      expect(container.querySelector('#btnGenerar').textContent).toBe('Generar Comprobante de Servicios'),
    );
  });
});

describe('ComprobanteServicios recipient emails', () => {
  const PDF_BLOB = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
  const SEND_URL = 'http://localhost:3000/api/comprobantes/enviar';
  const sendCalls = (fetch) => fetch.mock.calls.filter(([url]) => url === SEND_URL);
  const mockSend = (response) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
  const ok = () => new Response(JSON.stringify({ success: true, data: { id: 'email-1' } }), { status: 201 });
  const banner = (container) => container.querySelector('#receiptEmailStatus');

  beforeEach(() => {
    downloadPdf.mockResolvedValue(PDF_BLOB);
  });

  it('renders the two optional recipient inputs', () => {
    const { container, getByLabelText } = renderPage();
    expect(getByLabelText('Correo destinatario')).toBe(container.querySelector('#email1'));
    expect(getByLabelText('Correo destinatario 2 (opcional)')).toBe(container.querySelector('#email2'));
    expect(container.querySelector('#email1').type).toBe('email');
  });

  it('only downloads the PDF when both emails are empty', async () => {
    const fetch = mockSend(ok());
    const { container } = renderPage();
    fill(container);

    generate(container);
    await waitFor(() => expect(downloadPdf).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(sendCalls(fetch)).toHaveLength(0);
    expect(banner(container)).toBeNull();
  });

  it('downloads the PDF and then emails that same PDF to the recipients', async () => {
    const fetch = mockSend(ok());
    const { container } = renderPage();
    fill(container, { email1: 'ana@example.com', email2: 'luis@example.com' });

    generate(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe(
      'Comprobante enviado a ana@example.com, luis@example.com',
    ));

    expect(downloadPdf).toHaveBeenCalledWith(
      container.querySelector('#pdfTemplate'),
      'Comprobante_Servicios_Jennifer_Martínez_Octubre.pdf',
    );
    const calls = sendCalls(fetch);
    expect(calls).toHaveLength(1);
    expect(downloadPdf.mock.invocationCallOrder[0]).toBeLessThan(fetch.mock.invocationCallOrder[0]);
    const [, init] = calls[0];
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer abc');
    expect(init.body.get('tipo')).toBe('servicios');
    expect(init.body.get('cliente')).toBe('Jennifer Martínez');
    expect(init.body.get('periodo')).toBe('Octubre');
    expect(init.body.getAll('destinatarios')).toEqual(['ana@example.com', 'luis@example.com']);
    expect(init.body.get('file').name).toBe('Comprobante_Servicios_Jennifer_Martínez_Octubre.pdf');
    expect(await init.body.get('file').text()).toBe('%PDF-1.4');
    // A client typed by hand is not tied to a stay: the receipt is only emailed (SPEC 19).
    expect(init.body.has('inquilinoId')).toBe(false);
    expect(banner(container).dataset.tone).toBe('success');
  });

  it('sends a single address when both emails are the same', async () => {
    const fetch = mockSend(ok());
    const { container } = renderPage();
    fill(container, { email1: 'ana@example.com', email2: ' ANA@example.com ' });

    generate(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe('Comprobante enviado a ana@example.com'));
    expect(sendCalls(fetch)[0][1].body.getAll('destinatarios')).toEqual(['ana@example.com']);
  });

  it('flags an invalid email and neither downloads nor sends', () => {
    const fetch = mockSend(ok());
    const { container } = renderPage();
    fill(container, { email2: 'ana@' });

    generate(container);
    expect(erroredGroups(container)).toEqual(['group-email2']);
    expect(container.querySelector('#group-email2').textContent).toContain('Ingresá un correo válido');
    expect(downloadPdf).not.toHaveBeenCalled();
    expect(sendCalls(fetch)).toHaveLength(0);
  });

  it('keeps the download and warns when the email cannot be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const errorBody = JSON.stringify({ success: false, message: 'No se pudo enviar el correo' });
    mockSend(new Response(errorBody, { status: 502 }));
    const { container } = renderPage();
    fill(container, { email1: 'ana@example.com' });

    generate(container);
    await waitFor(() => expect(banner(container)?.textContent).toBe(
      'El PDF se descargó, pero no se pudo enviar el correo',
    ));
    expect(downloadPdf).toHaveBeenCalledTimes(1);
    expect(banner(container).dataset.tone).toBe('error');
    expect(container.querySelector('#btnGenerar').textContent).toBe('Generar Comprobante de Servicios');
  });

  it('shows the sending state while the email is being sent', async () => {
    let respond;
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((resolve) => (respond = resolve)));
    const { container } = renderPage();
    fill(container, { email1: 'ana@example.com' });

    generate(container);
    const button = container.querySelector('#btnGenerar');
    await waitFor(() => expect(button.textContent).toBe('Enviando correo...'));
    expect(button.classList.contains('processing')).toBe(true);

    await act(async () => respond(ok()));
    await waitFor(() => expect(button.textContent).toBe('Generar Comprobante de Servicios'));
  });

  it('does not send when the PDF generation fails', async () => {
    downloadPdf.mockRejectedValue(new Error('canvas failed'));
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetch = mockSend(ok());
    const { container } = renderPage();
    fill(container, { email1: 'ana@example.com' });

    generate(container);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    await act(async () => {});
    expect(sendCalls(fetch)).toHaveLength(0);
  });
});

describe('ComprobanteServicios tenant comboboxes', () => {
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
          inquilino: { _id: 'i1', nombre: 'Jennifer', apellido: 'Martínez', dni: '12.345.678', email: 'jen@example.com' },
        },
        { _id: 'u2', tipo: 'apartamento', identificador: '2A', activa: true, inquilino: null },
      ],
    },
  ];
  const value = (container, id) => container.querySelector(`#${id}`).value;
  const pick = (container, id, query, label) => {
    type(container, id, query);
    const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === label);
    fireEvent.mouseDown(option);
  };

  beforeEach(() => useReceiptOptions.mockReturnValue({ ...buildReceiptOptionsWithStay(SEDES), error: '' }));

  it('filters current tenants by name or DNI and fills client, property and both emails', () => {
    const { container } = renderPage();
    type(container, 'email2', 'viejo@example.com');

    type(container, 'cliente', '12345678');
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual([
      'Jennifer Martínez · DNI 12.345.678',
    ]);
    pick(container, 'cliente', 'mart', 'Jennifer Martínez · DNI 12.345.678');

    expect(value(container, 'cliente')).toBe('Jennifer Martínez');
    expect(value(container, 'propiedad')).toBe('Humberto Primo 3070 Habitación 4');
    expect(value(container, 'email1')).toBe('jen@example.com');
    expect(value(container, 'email2')).toBe('');
  });

  it('fills the same from an occupied property, and only the property from a free one', () => {
    const { container } = renderPage();

    pick(container, 'propiedad', 'habitacion 4', 'Humberto Primo 3070 Habitación 4');
    expect(value(container, 'cliente')).toBe('Jennifer Martínez');
    expect(value(container, 'email1')).toBe('jen@example.com');

    type(container, 'cliente', 'Otra Persona');
    pick(container, 'propiedad', '2a', 'Humberto Primo 3070 Apartamento 2A');
    expect(value(container, 'propiedad')).toBe('Humberto Primo 3070 Apartamento 2A');
    expect(value(container, 'cliente')).toBe('Otra Persona');
    expect(value(container, 'email1')).toBe('jen@example.com');
  });

  it('keeps the filled fields editable', () => {
    const { container } = renderPage();

    pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
    type(container, 'cliente', 'Jennifer M.');

    expect(value(container, 'cliente')).toBe('Jennifer M.');
    expect(text(container, 'pdf-cliente')).toBe('JENNIFER M.');
  });

  it('shows a notice when the tenants could not be loaded, and the fields still take free text', () => {
    useReceiptOptions.mockReturnValue({ clientes: [], propiedades: [], error: RECEIPT_OPTIONS_ERROR });
    const { container, getByText } = renderPage();

    expect(getByText('No se pudieron cargar los inquilinos; podés completar los datos a mano')).toBeTruthy();
    type(container, 'cliente', 'Jennifer Martínez');
    expect(value(container, 'cliente')).toBe('Jennifer Martínez');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  describe('the stay of the picked tenant (SPEC 19)', () => {
    const SEND_URL = 'http://localhost:3000/api/comprobantes/enviar';
    const ok = () =>
      new Response(JSON.stringify({ success: true, data: { id: 'email-1', guardado: true } }), { status: 201 });
    const completeAndSend = async (container, destino = 'jen@example.com') => {
      for (const [id, amount] of Object.entries({ periodo: 'Octubre', fechaRecibo: '2026-10-19', ...{ montoAgua: '5.000', montoLuz: '8.000,50' } })) {
        type(container, id, amount);
      }
      generate(container);
      await waitFor(() => expect(container.querySelector('#receiptEmailStatus')?.textContent).toBe(
        `Comprobante enviado a ${destino}`,
      ));
      const calls = fetch.mock.calls.filter(([url]) => url === SEND_URL);
      expect(calls).toHaveLength(1);
      return calls[0][1].body;
    };

    beforeEach(() => {
      downloadPdf.mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(ok());
    });

    it('sends `inquilinoId` when the client is picked from the search', async () => {
      const { container } = renderPage();
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');

      const body = await completeAndSend(container);
      expect(body.getAll('inquilinoId')).toEqual(['i1']);
      expect(body.get('cliente')).toBe('Jennifer Martínez');
    });

    it('sends `inquilinoId` when an occupied property is picked from the search', async () => {
      const { container } = renderPage();
      pick(container, 'propiedad', 'habitacion 4', 'Humberto Primo 3070 Habitación 4');

      const body = await completeAndSend(container);
      expect(body.getAll('inquilinoId')).toEqual(['i1']);
    });

    it('sends no `inquilinoId` when «Cliente» is edited by hand after picking it', async () => {
      const { container } = renderPage();
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
      type(container, 'cliente', 'Jennifer M.');

      const body = await completeAndSend(container);
      expect(body.has('inquilinoId')).toBe(false);
      expect(body.get('cliente')).toBe('Jennifer M.');
    });

    it('sends no `inquilinoId` when «Propiedad» is edited by hand after picking the tenant', async () => {
      const { container } = renderPage();
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
      type(container, 'propiedad', 'Otra dirección 123');

      const body = await completeAndSend(container);
      expect(body.has('inquilinoId')).toBe(false);
      expect(body.get('cliente')).toBe('Jennifer Martínez');
    });

    it('sends no `inquilinoId` when a free property is picked after the tenant', async () => {
      const { container } = renderPage();
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
      pick(container, 'propiedad', '2a', 'Humberto Primo 3070 Apartamento 2A');

      const body = await completeAndSend(container);
      expect(body.has('inquilinoId')).toBe(false);
    });

    it.each([['email1'], ['email2']])(
      'sends no `inquilinoId` when %s is edited by hand after picking the tenant',
      async (campo) => {
        const { container } = renderPage();
        pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
        type(container, campo, 'pedro@example.com');

        const body = await completeAndSend(
          container,
          campo === 'email1' ? 'pedro@example.com' : 'jen@example.com, pedro@example.com',
        );
        expect(body.has('inquilinoId')).toBe(false);
      },
    );

    it('sends `inquilinoId` again when the tenant is picked again after a manual edit', async () => {
      const { container } = renderPage();
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');
      type(container, 'cliente', 'Otra Persona');
      pick(container, 'cliente', 'jen', 'Jennifer Martínez · DNI 12.345.678');

      const body = await completeAndSend(container);
      expect(body.getAll('inquilinoId')).toEqual(['i1']);
    });
  });
});
