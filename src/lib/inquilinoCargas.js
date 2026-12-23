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
 * `{ mediciones, vouchers }` (at most 10 each, newest first) of the current stay; rejects with `status: 401`
 * when the token is no longer valid.
 */
export const fetchMisCargas = (token) => request(MIS_CARGAS_PATH, { token, sessionErrors: false });

/** "dd/mm/aaaa". */
export const formatFecha = (value) => FECHA_FORMAT.format(new Date(value));

// Readings and kWh as stored, with a decimal comma.
const formatNumber = (value) => String(value).replace('.', ',');

// `formatMoney` without a zero decimal part: "$ 12.500", "$ 15.000,50".
const formatMonto = (amount) => `$ ${formatMoney(amount).replace(/,00$/, '')}`;

const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : '');

/** "dd/mm/aaaa · 100 → 150 · 50 kWh · $ 12.500". */
export const medicionRow = ({ fechaRegistro, medicionAnterior, medicionActual, consumoCalculado, montoTotal }) =>
  [
    formatFecha(fechaRegistro),
    `${formatNumber(medicionAnterior)} → ${formatNumber(medicionActual)}`,
    `${formatNumber(consumoCalculado)} kWh`,
    formatMonto(montoTotal),
  ].join(' · ');

/** "dd/mm/aaaa · $ 15.000,50 · •••• 1234 · Pendiente". */
export const voucherRow = ({ timestamp, monto, ref4, estado }) =>
  [formatFecha(timestamp), formatMonto(monto), `•••• ${ref4}`, capitalize(estado)].join(' · ');
