import { afterEach, describe, expect, it, vi } from 'vitest';
import { RECEIPT_EMAIL_PATH, sendReceiptEmail } from './receiptEmail';

const BLOB = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
const PAYLOAD = {
  token: 'abc',
  blob: BLOB,
  filename: 'Comprobante_Ana_Marzo.pdf',
  tipo: 'pago',
  destinatarios: ['a@example.com', 'b@example.com'],
  cliente: 'Ana',
  periodo: 'Marzo',
};

const mockFetch = (response) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);

afterEach(() => vi.restoreAllMocks());

describe('sendReceiptEmail', () => {
  it('posts the PDF and the receipt data as multipart with the Bearer token', async () => {
    const fetch = mockFetch(new Response(JSON.stringify({ success: true, data: { id: 'email-1' } }), { status: 201 }));

    await expect(sendReceiptEmail(PAYLOAD)).resolves.toEqual({ success: true, data: { id: 'email-1' } });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`http://localhost:3000${RECEIPT_EMAIL_PATH}`);
    expect(RECEIPT_EMAIL_PATH).toBe('/api/comprobantes/enviar');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer abc');
    expect(init.headers['Content-Type']).toBeUndefined();

    const body = init.body;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('tipo')).toBe('pago');
    expect(body.get('cliente')).toBe('Ana');
    expect(body.get('periodo')).toBe('Marzo');
    expect(body.getAll('destinatarios')).toEqual(['a@example.com', 'b@example.com']);
    const file = body.get('file');
    expect(file.name).toBe('Comprobante_Ana_Marzo.pdf');
    expect(file.type).toBe('application/pdf');
    expect(await file.text()).toBe('%PDF-1.4');
    expect(body.has('inquilinoId')).toBe(false);
  });

  it('adds the stay id as `inquilinoId` when the client was picked from the search (SPEC 19)', async () => {
    const fetch = mockFetch(new Response(JSON.stringify({ success: true, data: { id: 'email-1', guardado: true } }), { status: 201 }));

    await sendReceiptEmail({ ...PAYLOAD, inquilinoId: 'i1' });

    expect(fetch.mock.calls[0][1].body.getAll('inquilinoId')).toEqual(['i1']);
  });

  it('sends no `inquilinoId` when it is empty', async () => {
    const fetch = mockFetch(new Response(JSON.stringify({ success: true, data: { id: 'email-1' } }), { status: 201 }));

    await sendReceiptEmail({ ...PAYLOAD, inquilinoId: '' });

    expect(fetch.mock.calls[0][1].body.has('inquilinoId')).toBe(false);
  });

  it('rejects with the server message when the response is not ok', async () => {
    const body = JSON.stringify({ success: false, message: 'No se pudo enviar el correo' });
    mockFetch(new Response(body, { status: 502 }));

    await expect(sendReceiptEmail(PAYLOAD)).rejects.toThrow('No se pudo enviar el correo');
  });

  it('rejects with the status when the error body is not JSON', async () => {
    mockFetch(new Response('Bad gateway', { status: 502 }));

    await expect(sendReceiptEmail(PAYLOAD)).rejects.toThrow('Error del servidor: 502');
  });

  it('rejects when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(sendReceiptEmail(PAYLOAD)).rejects.toThrow('Failed to fetch');
  });
});
