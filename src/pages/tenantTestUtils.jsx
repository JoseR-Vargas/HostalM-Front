import { vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

/** Test helpers shared by the tenant account pages (SPEC 05). Not a test file itself. */

export const API = 'http://localhost:3000';
export const TOKEN_KEY = 'mayelewoo_inquilino_token';
export const SEDES = [{ _id: 's1', nombre: 'Hostal Mayelewoo' }];

export const PERFIL = {
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '30111222',
  email: 'ana@example.com',
  estado: 'pendiente',
  sede: { _id: 's1', nombre: 'Hostal Mayelewoo' },
  unidad: null,
  fechaEntrada: '2026-03-15',
};

/** A confirmed tenant with a unit: the one that can load (SPEC 08). */
export const PERFIL_CONFIRMADO = {
  ...PERFIL,
  estado: 'confirmado',
  unidad: { _id: 'u1', tipo: 'habitacion', identificador: '4' },
};

const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

/**
 * Mocks fetch with `routes`: `{ 'GET /api/sedes/opciones': { status, body } | (request) => { status, body } }`.
 * A plain `body` without `status` answers 200; `{ raw: () => Response }` answers that response (e.g. `pdf()`).
 * Returns the recorded requests.
 */
export function mockApi(routes) {
  const requests = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const { pathname, search } = new URL(url);
    const request = {
      method: init.method,
      path: pathname + search,
      body: init.body ? JSON.parse(init.body) : undefined,
      auth: init.headers.Authorization,
    };
    requests.push(request);
    const route = routes[`${init.method} ${pathname + search}`];
    if (!route) return reply({ message: 'not mocked' }, 404);
    const answer = typeof route === 'function' ? route(request) : route;
    if (answer.raw) return Promise.resolve(answer.raw());
    const { status = 200, body } = answer;
    return reply(body, status);
  });
  return requests;
}

export const ok = (data, status = 200) => ({ status, body: { success: true, message: 'ok', data } });
export const fail = (message, status) => ({ status, body: { success: false, message } });
/** A PDF answer, like GET /api/auth/inquilinos/me/contrato (SPEC 17). */
export const pdf = () => ({
  raw: () => new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
});

function LocationProbe() {
  const { pathname, search } = useLocation();
  return (
    <>
      <output data-testid="location">{pathname}</output>
      <output data-testid="location-search">{search}</output>
    </>
  );
}

export const currentPath = () => screen.getByTestId('location').textContent;
export const currentSearch = () => screen.getByTestId('location-search').textContent;

/**
 * Renders `element` at `path` (with optional router `state` and query `search`, e.g. `?volver=/app/medidores`);
 * every other route shows its own path.
 */
export function renderAt(path, element, { state, search = '' } = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, search, state }]}>
      <Routes>
        <Route path={path} element={element} />
        <Route path="*" element={<p>other page</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );
}
