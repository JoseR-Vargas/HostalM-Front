import { REGISTRO_GOOGLE_STORAGE_KEY } from './constants';
import { emailError, fetchPdf, personaErrors, withoutEmpty } from './inquilinos';
import { request } from './sedes';

/** Tenant account API and forms (SPEC 05). Every call here is public except `fetchPerfil`. */
export const SEDES_OPCIONES_PATH = '/api/sedes/opciones';
export const REGISTRO_PATH = '/api/auth/inquilinos/registro';
export const LOGIN_PATH = '/api/auth/inquilinos/login';
export const GOOGLE_PATH = '/api/auth/google';
export const REGISTRO_GOOGLE_PATH = '/api/auth/inquilinos/registro/google';
export const PERFIL_PATH = '/api/auth/inquilinos/me';

// Same limits as the backend (bcrypt only reads 72 bytes).
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;

const PASSWORD_LENGTH_MESSAGE = `La contraseña debe tener entre ${MIN_PASSWORD} y ${MAX_PASSWORD} caracteres`;

function passwordError(password) {
  const value = String(password ?? '');
  if (!value) return 'Ingresá la contraseña';
  if (value.length < MIN_PASSWORD || value.length > MAX_PASSWORD) return PASSWORD_LENGTH_MESSAGE;
  return null;
}

const sedeError = (sedeId) => (sedeId ? null : 'Elegí la sede');

/** Field errors of `/app/registro`; `{}` when valid. */
export function validateRegistro({ nombre, apellido, dni, email, password, sedeId }) {
  return withoutEmpty({
    ...personaErrors({ nombre, apellido, dni }),
    email: emailError(email),
    password: passwordError(password),
    sedeId: sedeError(sedeId),
  });
}

/** Field errors of `/app/registro/google` (the email comes from Google, there is no password). */
export function validateRegistroGoogle({ nombre, apellido, dni, sedeId }) {
  return withoutEmpty({ ...personaErrors({ nombre, apellido, dni }), sedeId: sedeError(sedeId) });
}

/** Field errors of `/app/login`. The length is not checked: the backend answers «Credenciales incorrectas». */
export function validateLoginInquilino({ email, password }) {
  return withoutEmpty({ email: emailError(email), password: password ? null : 'Ingresá la contraseña' });
}

const trim = (value) => String(value ?? '').trim();

/** Body of POST /api/auth/inquilinos/registro: trimmed text, the password exactly as typed. */
export const registroPayload = ({ nombre, apellido, dni, email, password, sedeId }) => ({
  nombre: trim(nombre),
  apellido: trim(apellido),
  dni: trim(dni),
  email: trim(email),
  password,
  sedeId,
});

const publicRequest = (path, options = {}) => request(path, { ...options, sessionErrors: false });

/** `[{ _id, nombre }]` of the active sedes, the main one first. */
export const fetchSedesOpciones = () => publicRequest(SEDES_OPCIONES_PATH);

/** Resolves with `{ access_token, perfil }`. */
export const registrarInquilino = (body) => publicRequest(REGISTRO_PATH, { method: 'POST', json: body });

/** Resolves with `{ access_token, perfil }`. */
export const loginInquilino = ({ email, password }) =>
  publicRequest(LOGIN_PATH, { method: 'POST', json: { email, password } });

/** Resolves with `{ access_token, perfil }`, or `{ registroToken, nombre, apellido, email }` the first time. */
export const loginConGoogle = (credential) => publicRequest(GOOGLE_PATH, { method: 'POST', json: { credential } });

/** Resolves with `{ access_token, perfil }`. */
export const registrarConGoogle = (body) => publicRequest(REGISTRO_GOOGLE_PATH, { method: 'POST', json: body });

/** The tenant profile; rejects with `status: 401` when the token is no longer valid. */
export const fetchPerfil = (token) => publicRequest(PERFIL_PATH, { token });

export const MI_CONTRATO_PATH = '/api/auth/inquilinos/me/contrato';

/** The PDF of the tenant's current stay (SPEC 17), as a Blob; a 401 keeps the backend message. */
export const fetchMiContrato = (token) => fetchPdf(MI_CONTRATO_PATH, token, { sessionErrors: false });

/** Keeps the first-Google-login data so a reload of «Completá tu perfil» does not lose it. */
export function saveRegistroGoogle({ registroToken, nombre, apellido, email }) {
  sessionStorage.setItem(REGISTRO_GOOGLE_STORAGE_KEY, JSON.stringify({ registroToken, nombre, apellido, email }));
}

/** The saved first-Google-login data, or `null` when there is none (or it is unreadable). */
export function readRegistroGoogle() {
  try {
    const data = JSON.parse(sessionStorage.getItem(REGISTRO_GOOGLE_STORAGE_KEY));
    if (!data?.registroToken) return null;
    const { registroToken, nombre = '', apellido = '', email = '' } = data;
    return { registroToken, nombre, apellido, email };
  } catch {
    return null;
  }
}

export function clearRegistroGoogle() {
  sessionStorage.removeItem(REGISTRO_GOOGLE_STORAGE_KEY);
}
