import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ContratoModal from './ContratoModal';

const CONTRATO = { tamano: 1572864, subidoEn: '2026-12-20T15:00:00.000Z' };
const CON_CONTRATO = { _id: 'i1', nombre: 'Jennifer', apellido: 'Martínez', dni: '12.345.678', contrato: CONTRATO };
const SIN_CONTRATO = { ...CON_CONTRATO, contrato: null };
const OPEN_ERROR = 'No se pudo abrir el contrato.';
const CONFIRM_TEXT = '¿Borrar el contrato? El inquilino ya no lo va a poder ver.';

const json = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const pdf = () => Promise.resolve(new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } }));

/** Mocks the contract endpoints; `routes` overrides an answer by `METHOD`. Returns the recorded requests. */
function mockApi(routes = {}) {
  const requests = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    requests.push({ method: init.method, path: new URL(url).pathname, body: init.body, auth: init.headers.Authorization });
    if (routes[init.method]) return routes[init.method]();
    if (init.method === 'GET') return pdf();
    if (init.method === 'PUT') {
      return json({ success: true, data: { contrato: { tamano: 2097152, subidoEn: '2026-12-23T15:00:00.000Z' } } });
    }
    return json({ success: true });
  });
  return requests;
}

const dialog = () => document.querySelector('#contratoModal');
const input = () => dialog().querySelector('input[type="file"]');
const buttons = () => within(dialog()).getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Close').map((b) => b.textContent);
const click = (name) => fireEvent.click(within(dialog()).getByRole('button', { name }));
const choose = (file) => fireEvent.change(input(), { target: { files: [file] } });
const pdfFile = (name = 'nuevo.pdf') => new File(['%PDF-1.4'], name, { type: 'application/pdf' });

function renderModal(inquilino) {
  const onClose = vi.fn();
  const onChanged = vi.fn();
  render(<ContratoModal token="abc" inquilino={inquilino} onClose={onClose} onChanged={onChanged} />);
  return { onClose, onChanged };
}

const { createObjectURL, revokeObjectURL } = URL;
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:contrato');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  vi.restoreAllMocks();
});

describe('ContratoModal (SPEC 17)', () => {
  it('stays closed without a stay', () => {
    render(<ContratoModal token="abc" inquilino={null} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(dialog().classList.contains('show')).toBe(false);
  });

  it('without a contract says so and offers «Subir PDF», with a PDF-only input', () => {
    const requests = mockApi();
    renderModal(SIN_CONTRATO);

    expect(dialog().classList.contains('show')).toBe(true);
    expect(within(dialog()).getByText('Contrato de Jennifer Martínez', { selector: '#contratoModalTitle' })).toBeTruthy();
    expect(within(dialog()).getByText('Todavía no cargaste el contrato.')).toBeTruthy();
    expect(buttons()).toEqual(['Subir PDF']);
    expect(input().getAttribute('accept')).toBe('application/pdf');
    expect(requests).toEqual([]);
  });

  it('with a contract shows its date and size and «Ver», «Descargar», «Reemplazar» and «Borrar»', () => {
    renderModal(CON_CONTRATO);
    expect(within(dialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
    expect(within(dialog()).queryByText('Todavía no cargaste el contrato.')).toBeNull();
    expect(buttons()).toEqual(['Ver', 'Descargar', 'Reemplazar', 'Borrar']);
  });

  it('«Subir PDF» opens the file picker; the chosen PDF is PUT with the admin token and then shown', async () => {
    const requests = mockApi();
    const { onChanged } = renderModal(SIN_CONTRATO);
    const picker = vi.spyOn(input(), 'click').mockImplementation(() => {});
    click('Subir PDF');
    expect(picker).toHaveBeenCalledTimes(1);

    choose(pdfFile());

    expect(await within(dialog()).findByText('Subido el 23/12/2026 · 2,0 MB')).toBeTruthy();
    expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([['PUT', '/api/inquilinos/i1/contrato', 'Bearer abc']]);
    expect(requests[0].body.get('contrato').name).toBe('nuevo.pdf');
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual(['Ver', 'Descargar', 'Reemplazar', 'Borrar']);
  });

  it('«Reemplazar» opens the file picker and the new PDF replaces the shown one', async () => {
    const requests = mockApi();
    const { onChanged } = renderModal(CON_CONTRATO);
    const picker = vi.spyOn(input(), 'click').mockImplementation(() => {});
    click('Reemplazar');
    expect(picker).toHaveBeenCalledTimes(1);

    choose(pdfFile('renovado.pdf'));

    expect(await within(dialog()).findByText('Subido el 23/12/2026 · 2,0 MB')).toBeTruthy();
    expect(within(dialog()).queryByText('Subido el 20/12/2026 · 1,5 MB')).toBeNull();
    expect(requests.map((r) => [r.method, r.path])).toEqual([['PUT', '/api/inquilinos/i1/contrato']]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a file over 10 MB is rejected before sending', () => {
    const requests = mockApi();
    const { onChanged } = renderModal(CON_CONTRATO);
    const big = pdfFile('grande.pdf');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    choose(big);

    expect(within(dialog()).getByRole('alert').textContent).toBe('El contrato no puede superar los 10 MB.');
    expect(requests).toEqual([]);
    expect(onChanged).not.toHaveBeenCalled();
    expect(within(dialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
  });

  it('shows the backend rejection and keeps the current contract', async () => {
    mockApi({ PUT: () => json({ success: false, message: 'El contrato debe ser un PDF' }, 400) });
    const { onChanged } = renderModal(CON_CONTRATO);
    choose(new File(['hola'], 'notas.txt', { type: 'text/plain' }));

    expect((await within(dialog()).findByRole('alert')).textContent).toBe('El contrato debe ser un PDF');
    expect(within(dialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('«Ver» opens the tab inside the click and gives it the PDF fetched with the admin token', async () => {
    const requests = mockApi();
    const tab = { location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab);
    renderModal(CON_CONTRATO);
    click('Ver');

    expect(open).toHaveBeenCalledWith('', '_blank');
    await waitFor(() => expect(tab.location.href).toBe('blob:contrato'));
    expect(requests).toEqual([{ method: 'GET', path: '/api/inquilinos/i1/contrato', body: undefined, auth: 'Bearer abc' }]);
    expect(within(dialog()).queryByRole('alert')).toBeNull();
  });

  it('«Ver» says «No se pudo abrir el contrato.» when the tab cannot open', async () => {
    const requests = mockApi();
    vi.spyOn(window, 'open').mockReturnValue(null);
    renderModal(CON_CONTRATO);
    click('Ver');

    expect((await within(dialog()).findByRole('alert')).textContent).toBe(OPEN_ERROR);
    expect(requests).toEqual([]);
  });

  it('«Descargar» saves contrato-<dniNormalizado>.pdf from the PDF fetched with the admin token', async () => {
    const requests = mockApi();
    const downloads = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function save() {
      downloads.push([this.getAttribute('href'), this.getAttribute('download')]);
    });
    renderModal(CON_CONTRATO);
    click('Descargar');

    await waitFor(() => expect(downloads).toEqual([['blob:contrato', 'contrato-12345678.pdf']]));
    expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([['GET', '/api/inquilinos/i1/contrato', 'Bearer abc']]);
  });

  it('«Descargar» says «No se pudo abrir el contrato.» when the PDF does not arrive', async () => {
    mockApi({ GET: () => json({ success: false, message: 'Todavía no hay contrato cargado' }, 404) });
    renderModal(CON_CONTRATO);
    click('Descargar');
    expect((await within(dialog()).findByRole('alert')).textContent).toBe(OPEN_ERROR);
  });

  it('«Borrar» asks first; «Cancelar» keeps the contract', () => {
    const requests = mockApi();
    renderModal(CON_CONTRATO);
    click('Borrar');

    expect(within(dialog()).getByText(CONFIRM_TEXT)).toBeTruthy();
    expect(buttons()).toEqual(['Cancelar', 'Borrar']);
    click('Cancelar');

    expect(screen.queryByText(CONFIRM_TEXT)).toBeNull();
    expect(within(dialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it('confirming «Borrar» deletes the contract with the admin token', async () => {
    const requests = mockApi();
    const { onChanged } = renderModal(CON_CONTRATO);
    click('Borrar');
    click('Borrar');

    expect(await within(dialog()).findByText('Todavía no cargaste el contrato.')).toBeTruthy();
    expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([['DELETE', '/api/inquilinos/i1/contrato', 'Bearer abc']]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual(['Subir PDF']);
  });

  it('a failed deletion shows the API message and keeps the contract', async () => {
    mockApi({ DELETE: () => json({ success: false, message: 'Todavía no hay contrato cargado' }, 404) });
    const { onChanged } = renderModal(CON_CONTRATO);
    click('Borrar');
    click('Borrar');

    expect((await within(dialog()).findByRole('alert')).textContent).toBe('Todavía no hay contrato cargado');
    expect(within(dialog()).getByText('Subido el 20/12/2026 · 1,5 MB')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('the X closes the modal', () => {
    mockApi();
    const { onClose } = renderModal(CON_CONTRATO);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
