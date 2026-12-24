import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';
import { filterByMonth, getRecordDate } from './dates';
import { formatFecha } from './inquilinoCargas';
import { request } from './sedes';

const CALCULOS_PATH = '/api/calculos-medidor';

// `fechaRegistro` is sent by the form; `createdAt` is set by the server.
const DATE_FIELDS = ['fechaRegistro', 'createdAt'];

/** GET /api/calculos-medidor (main backend). Sends the Bearer token when there is one. */
export async function fetchCalculos({ token, signal } = {}) {
  const response = await apiFetch(buildApiUrl(getApiBase(), CALCULOS_PATH), {
    token,
    signal,
  });
  if (!response.ok) throw new Error(`Error del servidor: ${response.status}`);
  const body = await response.json();
  return body.data || [];
}

/**
 * DELETE /api/calculos-medidor/:id with the admin token (SPEC 18): deletes the reading and its photos for good.
 * Rejects with the backend message and its `status` (400 `Id inválido`, 404 `Medición no encontrada`).
 */
export const deleteCalculo = (token, id) => request(`${CALCULOS_PATH}/${id}`, { method: 'DELETE', token });

/** Photo endpoint of a calculation. `kind` is `'anterior'` or `'actual'`. */
export function getCalculoFotoUrl(id, kind) {
  return buildApiUrl(getApiBase(), `${CALCULOS_PATH}/${id}/foto-${kind}`);
}

/**
 * True when the server has a photo for that reading. A chained reading (SPEC 17) has no anterior
 * photo of its own: the backend serves the previous reading's current photo instead.
 */
export function hasFoto(calculo, kind) {
  const data = kind === 'anterior' ? calculo.fotoAnteriorData : calculo.fotoActualData;
  if (data && data.filename) return true;
  return kind === 'anterior' && Boolean(calculo.medicionPrevia);
}

/**
 * Records of the month. A record without a usable date is kept (the admin can still
 * see it) instead of being silently discarded.
 */
export function filterCalculosByMonth(calculos, monthKey) {
  return filterByMonth(calculos, monthKey, (calculo) => getRecordDate(calculo, DATE_FIELDS), {
    keepUndated: true,
  });
}

/** "dd/mm/aaaa" on the hostal day, as in «Mis mediciones»; a dash without a usable date. */
export function formatCalculoFecha(calculo) {
  const date = getRecordDate(calculo, DATE_FIELDS);
  return date ? formatFecha(date) : '—';
}

export function formatDecimal1(value) {
  return Number(value).toFixed(1);
}

/** Totals shown above the table (strings already formatted with one decimal). */
export function computeCalculoMetrics(calculos) {
  const totalRegistros = calculos.length;
  const totalConsumo = calculos.reduce((sum, c) => sum + (Number(c.consumoCalculado) || 0), 0);

  return {
    totalRegistros,
    consumoTotal: totalConsumo.toFixed(1),
    promedioConsumo: totalRegistros > 0 ? (totalConsumo / totalRegistros).toFixed(1) : '0',
  };
}
