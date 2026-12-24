import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRegistroGoogle,
  fetchMiContrato,
  fetchPerfil,
  fetchSedesOpciones,
  loginConGoogle,
  loginInquilino,
  readRegistroGoogle,
  registrarConGoogle,
  registrarInquilino,
  registroPayload,
  saveRegistroGoogle,
  validateLoginInquilino,
  validateRegistro,
  validateRegistroGoogle,
} from './inquilinoAuth';

const BASE = 'http://localhost:3000';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mockFetch = (response) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
const lastCall = (spy) => {
  const [url, init] = spy.mock.calls.at(-1);
  return { url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.Authorization };
};

const PERFIL = {
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '30111222',
  email: 'ana@example.com',
  estado: 'pendiente',
  sede: { _id: 's1', nombre: 'Hostal Mayelewoo' },
  unidad: null,
  fechaEntrada: '2026-03-15',
};

const VALID = {
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '30.111.222',
  email: 'ana@example.com',
  password: '12345678',
  sedeId: 's1',
};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('validateRegistro', () => {
  it('accepts a complete form', () => {
    expect(validateRegistro(VALID)).toEqual({});
  });

  it('reports every missing field', () => {
    expect(validateRegistro({ nombre: ' ', apellido: '', dni: '', email: 'x', password: '', sedeId: '' })).toEqual({
      nombre: 'Ingresá el nombre',
      apellido: 'Ingresá el apellido',
      dni: 'Ingresá el DNI',
      email: 'Ingresá un correo válido',
      password: 'Ingresá la contraseña',
      sedeId: 'Elegí la sede',
    });
  });

  it.each([
    ['1234567', 'La contraseña debe tener entre 8 y 72 caracteres'],
    ['a'.repeat(73), 'La contraseña debe tener entre 8 y 72 caracteres'],
    ['12345678', undefined],
    ['a'.repeat(72), undefined],
  ])('password %s -> %s', (password, message) => {
    expect(validateRegistro({ ...VALID, password }).password).toBe(message);
  });
});

describe('validateRegistroGoogle', () => {
  it('asks for name, surname, DNI and sede, not for an email or password', () => {
    expect(validateRegistroGoogle({ nombre: 'Ana', apellido: 'Paz', dni: '30111222', sedeId: 's1' })).toEqual({});
    expect(validateRegistroGoogle({ nombre: '', apellido: '', dni: '', sedeId: '' })).toEqual({
      nombre: 'Ingresá el nombre',
      apellido: 'Ingresá el apellido',
      dni: 'Ingresá el DNI',
      sedeId: 'Elegí la sede',
    });
  });
});

describe('validateLoginInquilino', () => {
  it('needs a valid email and a password', () => {
    expect(validateLoginInquilino({ email: 'ana@example.com', password: 'x' })).toEqual({});
    expect(validateLoginInquilino({ email: 'ana', password: '' })).toEqual({
      email: 'Ingresá un correo válido',
      password: 'Ingresá la contraseña',
    });
  });
});

describe('registroPayload', () => {
  it('trims the text fields and keeps the password as typed', () => {
    expect(registroPayload({ ...VALID, nombre: ' Ana ', email: ' ana@example.com ', password: ' 12345678 ' })).toEqual({
      ...VALID,
      password: ' 12345678 ',
    });
  });
});

describe('API calls', () => {
  it('fetchSedesOpciones calls the public endpoint without a token', async () => {
    const spy = mockFetch(json({ success: true, data: [{ _id: 's1', nombre: 'Hostal Mayelewoo' }] }));
    await expect(fetchSedesOpciones()).resolves.toEqual([{ _id: 's1', nombre: 'Hostal Mayelewoo' }]);
    expect(lastCall(spy)).toEqual({ url: `${BASE}/api/sedes/opciones`, method: 'GET', body: undefined, auth: undefined });
  });

  it('registrarInquilino posts the form and resolves with the token and the profile', async () => {
    const spy = mockFetch(json({ success: true, data: { access_token: 't', perfil: PERFIL } }, 201));
    await expect(registrarInquilino(VALID)).resolves.toEqual({ access_token: 't', perfil: PERFIL });
    expect(lastCall(spy)).toEqual({ url: `${BASE}/api/auth/inquilinos/registro`, method: 'POST', body: VALID, auth: undefined });
  });

  it('shows the 409 message of the backend', async () => {
    mockFetch(json({ success: false, message: 'Ya hay una cuenta con ese correo' }, 409));
    await expect(registrarInquilino(VALID)).rejects.toMatchObject({ message: 'Ya hay una cuenta con ese correo', status: 409 });
  });

  it('joins the ValidationPipe messages of a 400', async () => {
    mockFetch(json({ message: ['password must be longer than or equal to 8 characters'], statusCode: 400 }, 400));
    await expect(registrarInquilino(VALID)).rejects.toMatchObject({
      message: 'password must be longer than or equal to 8 characters',
      status: 400,
    });
  });

  it('loginInquilino shows «Credenciales incorrectas» on 401, not the session message', async () => {
    const spy = mockFetch(json({ success: false, message: 'Credenciales incorrectas' }, 401));
    await expect(loginInquilino({ email: 'ana@example.com', password: 'x' })).rejects.toMatchObject({
      message: 'Credenciales incorrectas',
      status: 401,
    });
    expect(lastCall(spy)).toMatchObject({
      url: `${BASE}/api/auth/inquilinos/login`,
      method: 'POST',
      body: { email: 'ana@example.com', password: 'x' },
    });
  });

  it('loginConGoogle sends the credential', async () => {
    const spy = mockFetch(json({ success: true, data: { registroToken: 'r', nombre: 'Ana', apellido: 'Paz', email: 'a@x.com' } }));
    await expect(loginConGoogle('id-token')).resolves.toEqual({ registroToken: 'r', nombre: 'Ana', apellido: 'Paz', email: 'a@x.com' });
    expect(lastCall(spy)).toMatchObject({ url: `${BASE}/api/auth/google`, method: 'POST', body: { credential: 'id-token' } });
  });

  it('registrarConGoogle posts the registro token and the profile data', async () => {
    const body = { registroToken: 'r', nombre: 'Ana', apellido: 'Paz', dni: '30111222', sedeId: 's1' };
    const spy = mockFetch(json({ success: true, data: { access_token: 't', perfil: PERFIL } }, 201));
    await expect(registrarConGoogle(body)).resolves.toEqual({ access_token: 't', perfil: PERFIL });
    expect(lastCall(spy)).toMatchObject({ url: `${BASE}/api/auth/inquilinos/registro/google`, method: 'POST', body });
  });

  it('fetchPerfil sends the tenant token', async () => {
    const spy = mockFetch(json({ success: true, data: PERFIL }));
    await expect(fetchPerfil('tok')).resolves.toEqual(PERFIL);
    expect(lastCall(spy)).toEqual({ url: `${BASE}/api/auth/inquilinos/me`, method: 'GET', body: undefined, auth: 'Bearer tok' });
  });

  it('fetchPerfil rejects with status 401 when the session is no longer valid', async () => {
    mockFetch(json({ message: 'Unauthorized', statusCode: 401 }, 401));
    await expect(fetchPerfil('tok')).rejects.toMatchObject({ status: 401 });
  });

  it('fetchMiContrato GETs the own contract with the tenant token and resolves with a Blob (SPEC 17)', async () => {
    const spy = mockFetch(new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
    const blob = await fetchMiContrato('tok');
    expect(blob).toBeInstanceOf(Blob);
    expect(await blob.text()).toBe('%PDF-1.4');
    expect(lastCall(spy)).toEqual({ url: `${BASE}/api/auth/inquilinos/me/contrato`, method: 'GET', body: undefined, auth: 'Bearer tok' });
  });

  it('fetchMiContrato rejects with the backend message and status, also for a 401', async () => {
    const spy = mockFetch(json({ success: false, message: 'Todavía no hay contrato cargado' }, 404));
    await expect(fetchMiContrato('tok')).rejects.toMatchObject({ message: 'Todavía no hay contrato cargado', status: 404 });
    spy.mockResolvedValue(json({ message: 'Unauthorized', statusCode: 401 }, 401));
    await expect(fetchMiContrato('tok')).rejects.toMatchObject({ message: 'Unauthorized', status: 401 });
  });
});

describe('pending Google registration', () => {
  it('is kept in sessionStorage until it is cleared', () => {
    expect(readRegistroGoogle()).toBeNull();
    const data = { registroToken: 'r', nombre: 'Ana', apellido: 'Paz', email: 'a@x.com' };
    saveRegistroGoogle({ ...data, extra: 'ignored' });
    expect(readRegistroGoogle()).toEqual(data);
    clearRegistroGoogle();
    expect(readRegistroGoogle()).toBeNull();
  });

  it('ignores unreadable or incomplete data', () => {
    sessionStorage.setItem('mayelewoo_registro_google', '{oops');
    expect(readRegistroGoogle()).toBeNull();
    sessionStorage.setItem('mayelewoo_registro_google', JSON.stringify({ nombre: 'Ana' }));
    expect(readRegistroGoogle()).toBeNull();
  });
});
