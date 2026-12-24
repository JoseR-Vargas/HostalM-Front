import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';
import {
  calculateConsumo,
  isCurrentBelowPrevious,
  isValidDni,
  isValidMeasurementFormat,
  normalizeMeasurement,
} from './measurement';
import { request } from './sedes';

/** State of the stay's meter chain (SPEC 17). */
export const ANTERIOR_PATH = '/api/calculos-medidor/anterior';

const HISTORY_KEY = 'meterCalculations';
const LAST_CALCULATION_KEY = 'lastCalculation';
const HISTORY_LIMIT = 50;

const REQUIRED_MESSAGE = 'Este campo es requerido';
export const MEASUREMENT_FORMAT_ERROR =
  'Formato requerido: número con punto o coma decimal (Ej: 408.7 o 0035,3)';
export const DNI_ERROR = 'Ingrese un DNI válido (7-8 dígitos)';

const PERSONAL_FIELDS = ['nombre', 'apellido', 'dni', 'habitacion'];

function readList(key) {
  return JSON.parse(localStorage.getItem(key) || '[]');
}

/** Copy of a calculation that is safe to store (no File objects). */
function withoutPhotos(calculation) {
  const { fotoAnterior, fotoActual, ...rest } = calculation;
  return rest;
}

/**
 * Validates the whole form. Returns `{ field: message }` (empty when valid).
 * - `hasAnterior` / `hasActual`: whether each meter photo was chosen
 * - `anterior`: the stored previous reading of a chained load (SPEC 17); without it the load is the initial one and
 *   the previous reading and its photo are typed and required
 */
export function validateMeterForm(values, { hasAnterior, hasActual, anterior }) {
  const errors = {};
  const chained = typeof anterior === 'number';
  const readings = chained ? ['medicionActual'] : ['medicionAnterior', 'medicionActual'];

  for (const field of ['nombre', 'apellido', 'dni', 'habitacion']) {
    if (!values[field].trim()) errors[field] = REQUIRED_MESSAGE;
  }
  for (const field of readings) {
    const value = values[field].trim();
    if (!value) errors[field] = REQUIRED_MESSAGE;
    else if (!isValidMeasurementFormat(value)) errors[field] = MEASUREMENT_FORMAT_ERROR;
  }

  // The previous reading as the backend names it: as stored, or as typed (normalized).
  const previous = chained ? String(anterior) : normalizeMeasurement(values.medicionAnterior.trim());
  if (isCurrentBelowPrevious(previous, values.medicionActual)) {
    errors.medicionActual = `La medición actual no puede ser menor que la anterior (${previous})`;
  }

  if (values.dni && !isValidDni(values.dni)) errors.dni = DNI_ERROR;

  if (!chained && !hasAnterior) errors.fotoAnterior = 'Subí la foto de la medición inicial';
  if (!hasActual) errors.fotoActual = 'Debe cargar la foto del medidor del mes actual';

  return errors;
}

/** A reading as a number, or null when empty or not a number. */
function readingValue(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const number = parseFloat(normalizeMeasurement(text));
  return Number.isFinite(number) ? number : null;
}

/**
 * Consumption (kWh) shown in the live preview, or null when it cannot be calculated. An equal reading gives 0
 * (SPEC 17). `anterior` may be the stored number of a chained load. The amount that counts is the backend's.
 */
export function getConsumptionPreview(anterior, actual) {
  const previous = readingValue(anterior);
  const current = readingValue(actual);
  if (previous === null || current === null || current < previous) return null;
  return calculateConsumo(previous, current);
}

/**
 * Builds the record sent to the server from validated form values. The initial load (with `medicionAnterior`)
 * carries both readings and photos; a chained one only the current reading and its photo (SPEC 17). Consumption,
 * amount and date are calculated by the backend.
 */
export function buildMeterCalculation(values, { fotoAnterior, fotoActual }) {
  const calculation = {
    nombre: values.nombre.trim(),
    apellido: values.apellido.trim(),
    dni: values.dni,
    habitacion: values.habitacion.trim(),
    medicionActual: parseFloat(normalizeMeasurement(values.medicionActual)),
    fotoActual,
  };
  if (String(values.medicionAnterior ?? '').trim()) {
    calculation.medicionAnterior = parseFloat(normalizeMeasurement(values.medicionAnterior));
    calculation.fotoAnterior = fotoAnterior;
  }
  return calculation;
}

/**
 * GET /api/calculos-medidor/anterior with the same `token` and `inquilinoId` the load is sent with (SPEC 17).
 * Resolves with `{ inicial, medicionAnterior, origen, fecha, yaCargoEsteMes }`; rejects with the backend message and
 * `status`.
 */
export const fetchAnterior = (token, inquilinoId) =>
  request(inquilinoId ? `${ANTERIOR_PATH}?inquilinoId=${encodeURIComponent(inquilinoId)}` : ANTERIOR_PATH, {
    token,
    sessionErrors: false,
  });

function buildFormData(calculation) {
  const formData = new FormData();
  formData.append('nombre', calculation.nombre);
  formData.append('apellido', calculation.apellido);
  formData.append('dni', calculation.dni);
  formData.append('habitacion', calculation.habitacion);
  if (calculation.medicionAnterior !== undefined) {
    formData.append('medicionAnterior', calculation.medicionAnterior.toString());
  }
  formData.append('medicionActual', calculation.medicionActual.toString());
  if (calculation.fotoAnterior) formData.append('fotoAnterior', calculation.fotoAnterior);
  if (calculation.fotoActual) formData.append('fotoActual', calculation.fotoActual);
  return formData;
}

/**
 * POST /api/calculos-medidor (multipart) with `token`: the tenant's, or the admin's plus the `inquilinoId` of the
 * stay it loads for (SPEC 08). The backend takes the identity from the stay and ignores the one in the body.
 * Resolves with the response, whose `data` is the saved reading with the consumption and amount calculated by the
 * backend (SPEC 17). Throws an Error with a user-facing detail (and the HTTP `status`) when the server rejects the data.
 */
export async function submitMeterCalculation(calculation, { token, inquilinoId } = {}) {
  const formData = buildFormData(calculation);
  if (inquilinoId) formData.append('inquilinoId', inquilinoId);
  const response = await apiFetch(buildApiUrl(getApiBase(), '/api/calculos-medidor'), {
    method: 'POST',
    formData,
    token,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: 'Error desconocido' }));
    const error = new Error(errorData.message || `Error del servidor: ${response.status}`);
    error.status = response.status;
    throw error;
  }

  const result = await response.json();
  if (!result.success) {
    throw new Error(result.message || 'Error al procesar los datos');
  }
  return result;
}

/** Appends to the local history (last 50) and remembers the last calculation. */
export function saveCalculationHistory(calculation) {
  try {
    const record = withoutPhotos(calculation);
    const history = readList(HISTORY_KEY);
    history.push(record);
    if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    localStorage.setItem(LAST_CALCULATION_KEY, JSON.stringify(record));
  } catch (error) {
    console.error('Error al guardar en localStorage:', error);
  }
}

/** Personal fields of the last calculation, used to prefill the form. */
export function loadSavedPersonalData() {
  try {
    const last = JSON.parse(localStorage.getItem(LAST_CALCULATION_KEY));
    if (!last) return {};
    const saved = {};
    for (const field of PERSONAL_FIELDS) {
      if (last[field]) saved[field] = String(last[field]);
    }
    return saved;
  } catch (error) {
    console.error('Error al cargar datos guardados:', error);
    return {};
  }
}
