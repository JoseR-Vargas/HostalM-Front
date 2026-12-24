import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';
import { formatFecha as formatDia } from './inquilinoCargas';
import { isValidEmail } from './validators';
import { SESSION_EXPIRED_MESSAGE, UNIDADES_PATH, request, unidadLabel } from './sedes';

export const INQUILINOS_PATH = '/api/inquilinos';

// Same limits as the backend DTOs (src/inquilinos/dto/inquilino.dto.ts).
export const MAX_NOMBRE = 100;
export const MAX_DNI = 20;

/** "Jennifer Martínez". */
export function inquilinoLabel({ nombre, apellido }) {
  return `${String(nombre).trim()} ${String(apellido).trim()}`;
}

/**
 * Identity shown fixed in the meter and voucher forms (SPEC 08), from a stay or the tenant profile.
 * The room is the identifier of the unit ("4", "2A"), as the backend stores it.
 */
export const cargaIdentity = ({ nombre, apellido, dni, email, unidad }) => ({
  nombre: String(nombre ?? ''),
  apellido: String(apellido ?? ''),
  dni: String(dni ?? ''),
  email: String(email ?? ''),
  habitacion: String(unidad?.identificador ?? ''),
});

/** "Humberto Primo 3070 Habitación 4": how the property is written on a receipt. */
export function propiedadLabel(sede, unidad) {
  return `${String(sede.direccion).trim()} ${unidadLabel(unidad)}`;
}

/** The DNI as the backend compares it: without dots, spaces or dashes. */
export function normalizarDni(dni) {
  return String(dni ?? '')
    .replace(/[\s.-]/g, '')
    .toUpperCase();
}

function checkText(value, max, emptyMessage) {
  const text = String(value ?? '').trim();
  if (!text) return emptyMessage;
  if (text.length > max) return `Máximo ${max} caracteres`;
  return null;
}

const withoutEmpty = (errors) => Object.fromEntries(Object.entries(errors).filter(([, message]) => message));

function checkDni(dni) {
  const message = checkText(dni, MAX_DNI, 'Ingresá el DNI');
  if (message) return message;
  return normalizarDni(dni) ? null : 'El DNI no es válido';
}

function checkEmail2(email, email2) {
  const second = String(email2 ?? '').trim();
  if (!second) return null;
  if (!isValidEmail(second)) return 'Ingresá un correo válido';
  if (second.toLowerCase() === String(email ?? '').trim().toLowerCase()) {
    return 'El segundo correo debe ser distinto del primero';
  }
  return null;
}

/** Errors of the person fields shared by every tenant form (admin and tenant registration). */
export function personaErrors({ nombre, apellido, dni }) {
  return {
    nombre: checkText(nombre, MAX_NOMBRE, 'Ingresá el nombre'),
    apellido: checkText(apellido, MAX_NOMBRE, 'Ingresá el apellido'),
    dni: checkDni(dni),
  };
}

export const emailError = (email) => (isValidEmail(String(email ?? '').trim()) ? null : 'Ingresá un correo válido');

export { withoutEmpty };

/** Field errors of the tenant form; `{}` when valid. */
export function validateInquilino({ nombre, apellido, dni, email, email2, fechaEntrada }) {
  return withoutEmpty({
    ...personaErrors({ nombre, apellido, dni }),
    email: emailError(email),
    email2: checkEmail2(email, email2),
    fechaEntrada: fechaEntrada ? null : 'Ingresá la fecha de entrada',
  });
}

/** `YYYY-MM-DD` of a stored date (stays are stored at midnight UTC). */
export const fechaInput = (value) => String(value ?? '').slice(0, 10);

/** Field errors of the move-out form; `{}` when valid. */
export function validateLiberar({ fechaSalida }, inquilino) {
  if (!fechaSalida) return { fechaSalida: 'Ingresá la fecha de salida' };
  if (fechaSalida < fechaInput(inquilino.fechaEntrada)) {
    return { fechaSalida: 'La fecha de salida no puede ser anterior a la de entrada' };
  }
  return {};
}

export const createInquilino = (token, unidadId, body) =>
  request(`${UNIDADES_PATH}/${unidadId}/inquilino`, { method: 'POST', json: body, token });

export const updateInquilino = (token, id, body) =>
  request(`${INQUILINOS_PATH}/${id}`, { method: 'PATCH', json: body, token });

export const liberarInquilino = (token, id, { fechaSalida }) =>
  request(`${INQUILINOS_PATH}/${id}/liberar`, { method: 'POST', json: { fechaSalida }, token });

/** Deletes the person of a current stay: its account and every stay (SPEC 06). Resolves with `{ estadiasBorradas, cuentaBorrada }`. */
export const borrarInquilino = (token, id) => request(`${INQUILINOS_PATH}/${id}`, { method: 'DELETE', token });

/** Current stays for the admin list (SPEC 05); `estado`: `pendiente`, `confirmado` or empty for all. */
export const fetchInquilinos = (token, estado) =>
  request(estado ? `${INQUILINOS_PATH}?estado=${estado}` : INQUILINOS_PATH, { token });

/** Tenant added from `/admin/inquilinos`: with a sede and an optional unit. */
export const createInquilinoAdmin = (token, body) => request(INQUILINOS_PATH, { method: 'POST', json: body, token });

// Same rules as the backend (SPEC 17): a reading >= 0 and a reason of 3 to 200 characters.
const VALOR_REGEX = /^\d+([.,]\d+)?$/;
const MOTIVO_MIN = 3;
const MOTIVO_MAX = 200;

/** Field errors of «Corregir lectura anterior»; `{}` when valid. */
export function validateCorreccion({ valor, motivo }) {
  const motivoLength = String(motivo ?? '').trim().length;
  return withoutEmpty({
    valor: VALOR_REGEX.test(String(valor ?? '').trim()) ? null : 'Ingresá una lectura válida',
    motivo: motivoLength >= MOTIVO_MIN && motivoLength <= MOTIVO_MAX ? null : 'Escribí el motivo de la corrección',
  });
}

/** Body of PATCH /api/inquilinos/:id/lectura-anterior from validated form values. */
export const correccionPayload = ({ valor, motivo }) => ({
  valor: Number(String(valor).trim().replace(',', '.')),
  motivo: String(motivo).trim(),
});

/** Sets the previous reading of the stay's next meter load (SPEC 17); resolves with `{ lecturaCorregida }`. */
export const corregirLecturaAnterior = (token, id, { valor, motivo }) =>
  request(`${INQUILINOS_PATH}/${id}/lectura-anterior`, { method: 'PATCH', json: { valor, motivo }, token });

/** Resolves with `{ passwordTemporal }`, shown once. */
export const resetInquilinoPassword = (token, id) =>
  request(`${INQUILINOS_PATH}/${id}/reset-password`, { method: 'POST', token });

/* Contract of the stay (SPEC 17): one PDF per current stay, kept by the backend in GridFS. */

// Same limit as the backend multer limit.
export const MAX_CONTRATO_BYTES = 10 * 1024 * 1024;
export const CONTRATO_TOO_BIG_MESSAGE = 'El contrato no puede superar los 10 MB.';
export const CONTRATO_OPEN_ERROR = 'No se pudo abrir el contrato.';
// The backend 400 of PATCH /api/inquilinos/:id shown under «Vencimiento del contrato».
export const VENCIMIENTO_ERROR = 'El vencimiento del contrato debe ser posterior a la fecha de registro';

const contratoPath = (id) => `${INQUILINOS_PATH}/${id}/contrato`;

/** The rejection of a failed call, shaped like `request` (sedes.js): the backend message and `status`. */
async function apiError(response, sessionErrors) {
  const body = await response.json().catch(() => null);
  let message = `Error del servidor: ${response.status}`;
  if (response.status === 401 && sessionErrors) message = SESSION_EXPIRED_MESSAGE;
  else if (typeof body?.message === 'string') message = body.message;
  else if (Array.isArray(body?.message)) message = body.message.join('. ');
  const error = new Error(message);
  error.status = response.status;
  return error;
}

/**
 * GETs a PDF with the token (a plain link cannot send `Authorization`, as the admin photos of SPEC 08) and
 * resolves with its Blob. `sessionErrors: false` keeps the backend message of a 401 (tenant session).
 */
export async function fetchPdf(path, token, { sessionErrors = true } = {}) {
  const response = await apiFetch(buildApiUrl(getApiBase(), path), { token });
  if (!response.ok) throw await apiError(response, sessionErrors);
  return response.blob();
}

/** PUT /api/inquilinos/:id/contrato (multipart field `contrato`); resolves with `{ contrato: { tamano, subidoEn } }`. */
export async function uploadContrato(token, id, file) {
  const formData = new FormData();
  formData.append('contrato', file, file.name);
  const response = await apiFetch(buildApiUrl(getApiBase(), contratoPath(id)), { method: 'PUT', formData, token });
  if (!response.ok) throw await apiError(response, true);
  const body = await response.json().catch(() => null);
  return body?.data;
}

/** The PDF of a current stay, as a Blob. */
export const fetchContratoAdmin = (token, id) => fetchPdf(contratoPath(id), token);

export const deleteContrato = (token, id) => request(contratoPath(id), { method: 'DELETE', token });

/** "contrato-12345678.pdf": the name the backend gives the file. */
export const contratoFilename = (dni) => `contrato-${normalizarDni(dni)}.pdf`;

export const contratoTooBig = (file) => file.size > MAX_CONTRATO_BYTES;

const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;

/** "Subido el 23/12/2026 · 1,5 MB". */
export const contratoResumen = ({ tamano, subidoEn }) => `Subido el ${formatDia(subidoEn)} · ${formatMb(tamano)}`;

// The tab (or the download) keeps reading the PDF for a while; the Blob URL is released afterwards.
const TAB_URL_LIFETIME_MS = 60_000;

/**
 * «Ver contrato»: opens the tab synchronously (inside the click, so mobile browsers do not block it) and gives it
 * the Blob URL when `loadBlob()` resolves. Rejects with «No se pudo abrir el contrato.» when the tab cannot open
 * (nothing is fetched then) or the PDF does not arrive (the empty tab is closed).
 */
export async function abrirContrato(loadBlob) {
  const tab = window.open('', '_blank');
  if (!tab) throw new Error(CONTRATO_OPEN_ERROR);
  tab.opener = null;
  try {
    const url = URL.createObjectURL(await loadBlob());
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), TAB_URL_LIFETIME_MS);
  } catch {
    tab.close();
    throw new Error(CONTRATO_OPEN_ERROR);
  }
}

/** «Descargar»: saves the PDF as `contrato-<dniNormalizado>.pdf` through an `<a download>` with the Blob URL. */
export async function descargarContrato(loadBlob, dni) {
  let blob;
  try {
    blob = await loadBlob();
  } catch {
    throw new Error(CONTRATO_OPEN_ERROR);
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = contratoFilename(dni);
  document.body.append(link);
  link.click();
  link.remove();
  // Safari/iOS may still be reading the Blob right after the click, so the URL is released later.
  setTimeout(() => URL.revokeObjectURL(url), TAB_URL_LIFETIME_MS);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const VENCIMIENTO_AVISO_DIAS = 30;

/**
 * Label next to the contract expiry: «Vencido», «Vence hoy», «Vence en 1 día», «Vence en N días» (up to 30 days),
 * `''` otherwise. `hoy` is read on the browser's local calendar day.
 */
export function vencimientoLabel(fecha, hoy = new Date()) {
  const [year, month, day] = fechaInput(fecha).split('-').map(Number);
  if (!year || !month || !day) return '';
  const dias = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / DAY_MS);
  if (dias < 0) return 'Vencido';
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Vence en 1 día';
  return dias <= VENCIMIENTO_AVISO_DIAS ? `Vence en ${dias} días` : '';
}

/** "23/01/2027 · Vence en 30 días", "23/02/2027", or «—» without a date. */
export function vencimientoTexto(fecha, hoy = new Date()) {
  const dia = formatFecha(fecha);
  if (!dia) return '—';
  const label = vencimientoLabel(fecha, hoy);
  return label ? `${dia} · ${label}` : dia;
}

export const ESTADO_LABELS = { pendiente: 'Pendiente', confirmado: 'Confirmado', sin_estadia: 'Sin estadía' };

/** "05/03/2026" from a stored date (`YYYY-MM-DD` or an ISO timestamp at midnight UTC); `''` without a date. */
export function formatFecha(value) {
  const [year, month, day] = fechaInput(value).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

/** Free, active units of a sede, from GET /api/sedes (each unit carries its current `inquilino`). */
export function unidadesLibres(sedes, sedeId) {
  const sede = (Array.isArray(sedes) ? sedes : []).find((item) => item._id === sedeId);
  return (sede?.unidades ?? []).filter((unidad) => unidad.activa !== false && !unidad.inquilino);
}

/** Receipt fields filled by a tenant: client, property and both emails (an absent second email clears it). */
const fillFromInquilino = (inquilino, propiedad) => ({
  cliente: inquilinoLabel(inquilino),
  propiedad,
  email1: inquilino.email,
  email2: inquilino.email2 ?? '',
});

/** Options of the receipt comboboxes, built from GET /api/sedes (active units of active sedes). */
export function buildReceiptOptions(sedes) {
  const clientes = [];
  const propiedades = [];
  for (const sede of Array.isArray(sedes) ? sedes : []) {
    if (sede.activa === false) continue;
    for (const unidad of sede.unidades ?? []) {
      if (unidad.activa === false) continue;
      const propiedad = propiedadLabel(sede, unidad);
      const { inquilino } = unidad;
      if (inquilino) {
        const fill = fillFromInquilino(inquilino, propiedad);
        clientes.push({
          value: inquilino._id,
          label: `${fill.cliente} · DNI ${inquilino.dni}`,
          search: `${fill.cliente} ${inquilino.dni} ${normalizarDni(inquilino.dni)}`,
          fill,
        });
        propiedades.push({ value: unidad._id, label: propiedad, search: `${propiedad} ${fill.cliente}`, fill });
      } else {
        propiedades.push({ value: unidad._id, label: propiedad, search: propiedad, fill: { propiedad } });
      }
    }
  }
  return { clientes, propiedades };
}
