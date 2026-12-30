import { fetchPdf } from './inquilinos';
import { formatMoney } from './money';
import { request } from './sedes';

/** The tenant's own latest loads in `/app` (SPEC 16). */
export const MIS_CARGAS_PATH = '/api/auth/inquilinos/me/cargas';

// Dates are shown on the hostal's calendar day, whatever the device time zone is.
const FECHA_FORMAT = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Cordoba',
});

/**
 * `{ mediciones, vouchers, recibosAlquiler, recibosServicios }` (at most 10 each, newest first) of the current stay;
 * each medición has only `_id` and `fechaRegistro` (SPEC 18), each recibo only `_id`, `periodo` and `enviadoEn`
 * (SPEC 19). Rejects with `status: 401` when the token is no longer valid.
 */
export const fetchMisCargas = (token) => request(MIS_CARGAS_PATH, { token, sessionErrors: false });

/** "dd/mm/aaaa". */
export const formatFecha = (value) => FECHA_FORMAT.format(new Date(value));

// `formatMoney` without a zero decimal part: "$ 12.500", "$ 15.000,50".
const formatMonto = (amount) => `$ ${formatMoney(amount).replace(/,00$/, '')}`;

const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '');

/** "dd/mm/aaaa": the row only confirms the load; readings, consumption and amount are not shown (SPEC 18). */
export const medicionRow = ({ fechaRegistro }) => formatFecha(fechaRegistro);

/** "dd/mm/aaaa · $ 15.000,50 · •••• 1234 · Pendiente"; without `ref4` (new vouchers, SPEC 26) that part is left out. */
export const voucherRow = ({ timestamp, monto, ref4, estado }) =>
  [formatFecha(timestamp), formatMonto(monto), ref4 ? `•••• ${ref4}` : null, capitalize(estado)]
    .filter(Boolean)
    .join(' · ');

/** "Diciembre 2026 · 24/12/2026": the period as it was sent and the send date (SPEC 19). */
export const reciboRow = ({ periodo, enviadoEn }) => `${periodo} · ${formatFecha(enviadoEn)}`;

/** The PDF of one of the tenant's sent receipts (SPEC 19). */
export const reciboArchivoPath = (id) => `/api/auth/inquilinos/me/recibos/${encodeURIComponent(id)}/archivo`;

/**
 * The receipt PDF as an `ArrayBuffer`, for the in-app viewer (no URL of the file is ever put on the page).
 * Rejects with the backend message and `status` (a 401 keeps the backend message: tenant session).
 */
export async function fetchReciboPdf(token, id) {
  const blob = await fetchPdf(reciboArchivoPath(id), token, { sessionErrors: false });
  return blob.arrayBuffer();
}
