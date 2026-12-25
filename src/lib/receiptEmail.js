import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';

export const RECEIPT_EMAIL_PATH = '/api/comprobantes/enviar';

/**
 * POST /api/comprobantes/enviar: emails the receipt PDF (`blob`, sent as `filename`) to
 * one or two `destinatarios`. `tipo` is `'pago'` or `'servicios'`; `cliente` and `periodo`
 * go in the email subject. `inquilinoId` (optional) is the stay of a client picked from the search: it is sent only
 * when present, and the backend then also saves the PDF for the tenant app (SPEC 19). Requires the admin token. Resolves with the response body and
 * rejects with the server message (or the status) when the email was not sent.
 */
export async function sendReceiptEmail({ token, blob, filename, tipo, destinatarios, cliente, periodo, inquilinoId }) {
  const formData = new FormData();
  formData.append('file', blob, filename);
  formData.append('tipo', tipo);
  formData.append('cliente', cliente);
  formData.append('periodo', periodo);
  for (const email of destinatarios) formData.append('destinatarios', email);
  if (inquilinoId) formData.append('inquilinoId', inquilinoId);

  const response = await apiFetch(buildApiUrl(getApiBase(), RECEIPT_EMAIL_PATH), {
    method: 'POST',
    formData,
    token,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body?.message === 'string' ? body.message : `Error del servidor: ${response.status}`;
    throw new Error(message);
  }
  return body;
}
