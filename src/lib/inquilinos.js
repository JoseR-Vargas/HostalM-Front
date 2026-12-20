import { isValidEmail } from './validators';
import { UNIDADES_PATH, request, unidadLabel } from './sedes';

export const INQUILINOS_PATH = '/api/inquilinos';

// Same limits as the backend DTOs (src/inquilinos/dto/inquilino.dto.ts).
export const MAX_NOMBRE = 100;
export const MAX_DNI = 20;

/** "Jennifer Martínez". */
export function inquilinoLabel({ nombre, apellido }) {
  return `${String(nombre).trim()} ${String(apellido).trim()}`;
}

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

/** Field errors of the tenant form; `{}` when valid. */
export function validateInquilino({ nombre, apellido, dni, email, email2, fechaEntrada }) {
  return withoutEmpty({
    nombre: checkText(nombre, MAX_NOMBRE, 'Ingresá el nombre'),
    apellido: checkText(apellido, MAX_NOMBRE, 'Ingresá el apellido'),
    dni: checkDni(dni),
    email: isValidEmail(String(email ?? '').trim()) ? null : 'Ingresá un correo válido',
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
