import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';

export const SEDES_PATH = '/api/sedes';
export const UNIDADES_PATH = '/api/unidades';
export const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Iniciá sesión nuevamente.';

export const TIPOS_UNIDAD = [
  { value: 'habitacion', label: 'Habitación' },
  { value: 'apartamento', label: 'Apartamento' },
];

// Same limits as the backend DTOs (src/sedes/dto/sede.dto.ts).
export const MAX_NOMBRE = 100;
export const MAX_DIRECCION = 200;
export const MAX_IDENTIFICADOR = 100;

const TIPO_LABEL = Object.fromEntries(TIPOS_UNIDAD.map(({ value, label }) => [value, label]));

/** "Habitación 3", "Apartamento 2A". */
export function unidadLabel({ tipo, identificador }) {
  return `${TIPO_LABEL[tipo] ?? tipo} ${String(identificador).trim()}`;
}

function checkText(value, max, emptyMessage) {
  const text = String(value ?? '').trim();
  if (!text) return emptyMessage;
  if (text.length > max) return `Máximo ${max} caracteres`;
  return null;
}

const withoutEmpty = (errors) => Object.fromEntries(Object.entries(errors).filter(([, message]) => message));

/** Field errors of the sede form; `{}` when valid. */
export function validateSede({ nombre, direccion }) {
  return withoutEmpty({
    nombre: checkText(nombre, MAX_NOMBRE, 'Ingresá el nombre de la sede'),
    direccion: checkText(direccion, MAX_DIRECCION, 'Ingresá la dirección'),
  });
}

/** Field errors of the unit form; `{}` when valid. */
export function validateUnidad({ tipo, identificador }) {
  return withoutEmpty({
    tipo: TIPO_LABEL[tipo] ? null : 'Elegí habitación o apartamento',
    identificador: checkText(identificador, MAX_IDENTIFICADOR, 'Ingresá el identificador (por ejemplo 3 o 2A)'),
  });
}

/** Without `showInactive`, drops inactive sedes and the inactive units of the others. */
export function visibleSedes(sedes, showInactive) {
  if (showInactive) return sedes;
  return sedes
    .filter((sede) => sede.activa !== false)
    .map((sede) => ({ ...sede, unidades: (sede.unidades ?? []).filter((unidad) => unidad.activa !== false) }));
}

function errorMessage(status, body, sessionErrors) {
  if (status === 401 && sessionErrors) return SESSION_EXPIRED_MESSAGE;
  if (typeof body?.message === 'string') return body.message;
  if (Array.isArray(body?.message)) return body.message.join('. ');
  return `Error del servidor: ${status}`;
}

/**
 * Calls the API; resolves with `data` and rejects with an Error carrying `status`.
 * A 401 means an expired admin session, unless `sessionErrors` is false (logins: the backend message is shown).
 */
export async function request(path, { method = 'GET', json, token, sessionErrors = true }) {
  const response = await apiFetch(buildApiUrl(getApiBase(), path), { method, json, token });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(errorMessage(response.status, body, sessionErrors));
    error.status = response.status;
    throw error;
  }
  return body?.data;
}

export const fetchSedes = (token) => request(SEDES_PATH, { token });

export const createSede = (token, sede) => request(SEDES_PATH, { method: 'POST', json: sede, token });

export const updateSede = (token, id, changes) =>
  request(`${SEDES_PATH}/${id}`, { method: 'PATCH', json: changes, token });

export const createUnidad = (token, sedeId, unidad) =>
  request(`${SEDES_PATH}/${sedeId}/unidades`, { method: 'POST', json: unidad, token });

export const updateUnidad = (token, id, changes) =>
  request(`${UNIDADES_PATH}/${id}`, { method: 'PATCH', json: changes, token });
