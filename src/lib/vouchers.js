import { apiFetch } from './apiClient';
import { buildApiUrl, getApiBase } from './apiConfig';
import { validateVoucherFiles } from './files';
import { validateVoucherAmount } from './money';
import { isValidEmail } from './validators';

const REF4_REGEX = /^\d{4}$/;

/** Returns every validation error in the original order (the form shows only the first). */
export function validateVoucherForm(data, files) {
  const errors = [];
  if (!data.nombre) errors.push('El nombre es requerido');
  if (!data.apellido) errors.push('El apellido es requerido');
  if (!data.dni) errors.push('El DNI es requerido');
  if (!data.email) errors.push('El correo electrónico es requerido');
  if (data.email && !isValidEmail(data.email)) errors.push('El correo electrónico no es válido');
  if (!REF4_REGEX.test(data.ref4)) errors.push('Los últimos 4 dígitos deben ser numéricos');
  if (!data.hab) errors.push('El número de habitación/apartamento es requerido');
  errors.push(...validateVoucherAmount(data.monto));
  errors.push(...validateVoucherFiles(files));
  return errors;
}

export function buildVoucherFormData(data, files) {
  const formData = new FormData();
  Object.entries(data).forEach(([key, value]) => formData.append(key, value));
  formData.append('timestamp', new Date().toISOString());
  for (const file of files) formData.append('files', file, file.name);
  return formData;
}

/**
 * POST /api/vouchers (multipart) with `token`: the tenant's, or the admin's (then `formData` carries `inquilinoId`,
 * SPEC 08). Throws when the server answers with a non-2xx status; the error carries `status` and the backend
 * `serverMessage` when there is one.
 */
export async function sendVoucher(formData, { token } = {}) {
  const response = await apiFetch(buildApiUrl(getApiBase(), '/api/vouchers'), {
    method: 'POST',
    formData,
    token,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    if (typeof body?.message === 'string') error.serverMessage = body.message;
    throw error;
  }
  return response.json().catch(() => ({}));
}
