import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import DashboardCalculator from './DashboardCalculator';
import { formatFecha } from '../lib/inquilinoCargas';

// The bell polls the same endpoints these tests mock; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const now = new Date();
const thisMonth = now.toISOString();
const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();

const calculo = (overrides = {}) => ({
  _id: 'id1',
  nombre: 'Ana',
  apellido: 'Pérez',
  dni: '30111222',
  habitacion: '101',
  medicionAnterior: 100,
  medicionActual: 110.5,
  consumoCalculado: 10.5,
  fechaRegistro: thisMonth,
  fotoAnteriorData: { filename: 'a.jpg' },
  fotoActualData: { filename: 'b.jpg' },
  ...overrides,
});

const renderPage = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <DashboardCalculator />
      </MemoryRouter>
    </AuthProvider>,
  );

/**
 * Routes fetch: the list, each photo (`photos[path]` is a status; 200 by default) and DELETE of a reading
 * (`deleteResponse` builds its answer; 200 `Medición borrada` by default).
 */
const mockCalculos = (data, photos = {}, deleteResponse = () => json({ success: true, message: 'Medición borrada' })) => {
  const fetchMock = vi.fn((url, init = {}) => {
    const { pathname } = new URL(url);
    if (init.method === 'DELETE') return Promise.resolve(deleteResponse(pathname));
    if (pathname === '/api/calculos-medidor') return Promise.resolve(json({ success: true, data }));
    const status = photos[pathname] ?? 200;
    return Promise.resolve(status === 200 ? new Response(new Blob(['png'], { type: 'image/png' })) : json({}, status));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const photoCalls = (fetchMock) =>
  fetchMock.mock.calls.filter(([url]) => url.includes('/foto-')).map(([url, init]) => [url, init.headers.Authorization]);
const { createObjectURL, revokeObjectURL } = URL;
const overlay = (container) => container.querySelector('#loadingOverlay');
const rows = (container) => [...container.querySelectorAll('#calculatorTableBody tr')];
const cells = (row) => [...row.querySelectorAll('td')].map((td) => td.textContent);
const metrics = (container) => [...container.querySelectorAll('#metricsCalculator .metric-card')].map((card) => [
  card.querySelector('.metric-title').textContent,
  card.querySelector('.metric-value').textContent,
]);
const listCalls = (fetchMock) =>
  fetchMock.mock.calls.filter(([url, init = {}]) => new URL(url).pathname === '/api/calculos-medidor' && init.method !== 'DELETE');
const deleteCalls = (fetchMock) =>
  fetchMock.mock.calls
    .filter(([, init = {}]) => init.method === 'DELETE')
    .map(([url, init]) => [new URL(url).pathname, init.headers.Authorization]);
const deleteDialog = (container) => container.querySelector('#borrarMedicionModal');
const deleteButton = (row) => row.querySelector('td:last-child button');
const confirmDelete = (container) => [...deleteDialog(container).querySelectorAll('button')].at(-1);
const loaded = (container) => waitFor(() => expect(overlay(container).style.display).toBe('none'));

beforeEach(() => {
  let created = 0;
  URL.createObjectURL = vi.fn(() => `blob:foto-${++created}`);
  URL.revokeObjectURL = vi.fn();
  sessionStorage.setItem('mayelewoo_admin_token', 'abc');
  window.alert = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DashboardCalculator', () => {
  it('renders the admin header, titles, pager and table headers', async () => {
    mockCalculos([]);
    const { container, getByText } = renderPage();

    const links = [...container.querySelectorAll('nav.nav-menu a.nav-link')].map((a) => a.textContent);
    expect(links).toEqual(['Pagos recibidos', 'Recibo servicios', 'Mediciones de luz', 'Recibo alquiler', 'Calculadora kWh', 'Sedes', 'Inquilinos']);
    expect(getByText('Mediciones de luz', { selector: 'h3.section-title' })).toBeTruthy();
    expect(getByText('Gestión de cálculos de consumo eléctrico')).toBeTruthy();
    expect(getByText('Registro de cálculos')).toBeTruthy();
    expect([...container.querySelectorAll('#calculatorTable th')].map((th) => th.textContent)).toEqual([
      'Nombre',
      'Apellido',
      'DNI',
      'Habitación',
      'Medición Ant.',
      'Medición Act.',
      'Consumo (kWh)',
      'Fecha',
      'Fotos',
      'Acciones',
    ]);
    expect(container.querySelector('#imageModal').classList.contains('show')).toBe(false);
    await loaded(container);
  });

  it('shows the loading overlay until the data arrives and sends the Bearer token', async () => {
    const fetchMock = mockCalculos([calculo()]);
    const { container } = renderPage();
    expect(overlay(container).style.display).toBe('flex');

    await loaded(container);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/calculos-medidor$/);
    expect(init.headers.Authorization).toBe('Bearer abc');
  });

  it('renders the metrics and the rows of the current month', async () => {
    mockCalculos([
      calculo(),
      calculo({ _id: 'id2', habitacion: '102', consumoCalculado: 20 }),
      calculo({ _id: 'old', habitacion: '999', fechaRegistro: previousMonth }),
    ]);
    const { container } = renderPage();
    await loaded(container);

    expect(metrics(container)).toEqual([
      ['Total Registros', '2'],
      ['Consumo Total', '30.5 kWh'],
      ['Promedio Consumo', '15.3 kWh'],
    ]);
    expect(rows(container)).toHaveLength(2);
    expect(cells(rows(container)[0]).slice(0, 8)).toEqual([
      'Ana',
      'Pérez',
      '30111222',
      '101',
      '100.0',
      '110.5',
      '10.5',
      // dd/mm/aaaa on the Córdoba day, like the rest of the app.
      new Intl.DateTimeFormat('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'America/Argentina/Cordoba',
      }).format(now),
    ]);
    expect(rows(container)[0].querySelectorAll('td')[6].classList.contains('consumo-cell')).toBe(true);
  });

  it('shows the date as dd/mm/aaaa, with leading zeros (SPEC 18)', async () => {
    // Day 5 at noon in Córdoba (15:00 UTC): a one-digit day and, before December, a one-digit month.
    const dia5 = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 5, 15));
    mockCalculos([calculo({ fechaRegistro: dia5.toISOString() })]);
    const { container } = renderPage();
    await loaded(container);

    const mes = String(now.getMonth() + 1).padStart(2, '0');
    expect(cells(rows(container)[0])[7]).toBe(`05/${mes}/${now.getFullYear()}`);
  });

  it('shows the empty state instead of the table when the month has no records', async () => {
    mockCalculos([calculo({ fechaRegistro: previousMonth })]);
    const { container, getByText } = renderPage();
    await loaded(container);

    expect(getByText('No hay registros de cálculos disponibles')).toBeTruthy();
    expect(container.querySelector('.table-container')).toBeNull();
    expect(metrics(container)[0]).toEqual(['Total Registros', '0']);
    expect(metrics(container)[2]).toEqual(['Promedio Consumo', '0 kWh']);
  });

  it('shows records without a usable date in every month', async () => {
    mockCalculos([calculo({ fechaRegistro: undefined })]);
    const { container } = renderPage();
    await loaded(container);
    expect(rows(container)).toHaveLength(1);
    expect(cells(rows(container)[0])[7]).toBe('—');

    fireEvent.click(container.querySelector('#prevMonth'));
    expect(rows(container)).toHaveLength(1);
  });

  it('pages through the months with a capitalized label', async () => {
    mockCalculos([calculo(), calculo({ _id: 'old', habitacion: '999', fechaRegistro: previousMonth })]);
    const { container } = renderPage();
    await loaded(container);
    const current = container.querySelector('#currentMonthLabel').textContent;
    expect(current.charAt(0)).toBe(current.charAt(0).toUpperCase());

    fireEvent.click(container.querySelector('#prevMonth'));
    expect(container.querySelector('#currentMonthLabel').textContent).not.toBe(current);
    expect(cells(rows(container)[0])[3]).toBe('999');

    fireEvent.click(container.querySelector('#nextMonth'));
    expect(container.querySelector('#currentMonthLabel').textContent).toBe(current);
    expect(cells(rows(container)[0])[3]).toBe('101');
  });

  it('loads the photos from the photo endpoints with the admin token (SPEC 08) and shows placeholders when there is none', async () => {
    const fetchMock = mockCalculos([calculo(), calculo({ _id: 'id2', habitacion: '102', fotoAnteriorData: null, fotoActualData: {} })]);
    const { container } = renderPage();
    await loaded(container);

    await waitFor(() => expect(rows(container)[0].querySelectorAll('img.foto-medidor-preview')).toHaveLength(2));
    const first = rows(container)[0].querySelectorAll('img.foto-medidor-preview');
    expect([...first].map((img) => img.getAttribute('src'))).toEqual(['blob:foto-1', 'blob:foto-2']);
    expect([...first].map((img) => img.getAttribute('alt'))).toEqual(['Medición Anterior', 'Medición Actual']);
    expect(photoCalls(fetchMock)).toEqual([
      ['http://localhost:3000/api/calculos-medidor/id1/foto-anterior', 'Bearer abc'],
      ['http://localhost:3000/api/calculos-medidor/id1/foto-actual', 'Bearer abc'],
    ]);

    const second = rows(container)[1];
    expect(second.querySelector('img')).toBeNull();
    expect([...second.querySelectorAll('.sin-foto')].map((s) => s.textContent)).toEqual([
      'Sin foto ant.',
      'Sin foto act.',
    ]);
  });

  it('says «No se pudo cargar la foto.» when a photo does not load', async () => {
    mockCalculos([calculo()], { '/api/calculos-medidor/id1/foto-anterior': 403 });
    const { container } = renderPage();
    await loaded(container);

    await waitFor(() => expect(rows(container)[0].querySelector('.imagen-error')?.textContent).toBe('No se pudo cargar la foto.'));
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(1));
  });

  it('an image that the browser cannot draw is marked the same way', async () => {
    mockCalculos([calculo()]);
    const { container } = renderPage();
    await loaded(container);
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(2));
    fireEvent.error(rows(container)[0].querySelector('img'));
    expect(rows(container)[0].querySelector('.imagen-error').textContent).toBe('No se pudo cargar la foto.');
  });

  it('frees the object urls of the photos when the month changes', async () => {
    mockCalculos([calculo()]);
    const { container } = renderPage();
    await loaded(container);
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(2));
    fireEvent.click(container.querySelector('#prevMonth'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto-1');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto-2');
  });

  it('opens the photo modal and closes it with X, backdrop or Escape', async () => {
    mockCalculos([calculo()]);
    const { container } = renderPage();
    await loaded(container);
    const modal = container.querySelector('#imageModal');
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(2));
    const open = () => fireEvent.click(rows(container)[0].querySelectorAll('img')[1]);

    open();
    expect(modal.classList.contains('show')).toBe(true);
    expect(container.querySelector('#imageModalTitle').textContent).toBe('Medición Actual - 101');
    await waitFor(() => expect(container.querySelector('#modalImage')?.getAttribute('src')).toBe('blob:foto-3'));

    fireEvent.click(container.querySelector('#modalImage'));
    expect(modal.classList.contains('show')).toBe(true);

    fireEvent.click(container.querySelector('.close-modal'));
    expect(modal.classList.contains('show')).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto-3');

    open();
    fireEvent.click(modal);
    expect(modal.classList.contains('show')).toBe(false);

    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(modal.classList.contains('show')).toBe(false);

    // Escape is only listened to while the modal is open
    open();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(modal.classList.contains('show')).toBe(true);
  });

  it('opens the anterior photo with its own title', async () => {
    mockCalculos([calculo()]);
    const { container } = renderPage();
    await loaded(container);
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(2));
    fireEvent.click(rows(container)[0].querySelectorAll('img')[0]);
    expect(container.querySelector('#imageModalTitle').textContent).toBe('Medición Anterior - 101');
  });

  it('renders user data as text, never as markup', async () => {
    const evil = `<img src=x onerror=alert(1)>'`;
    mockCalculos([calculo({ nombre: evil, habitacion: evil })]);
    const { container } = renderPage();
    await loaded(container);

    expect(cells(rows(container)[0])[0]).toBe(evil);
    await waitFor(() => expect(rows(container)[0].querySelectorAll('img')).toHaveLength(2));
    fireEvent.click(rows(container)[0].querySelectorAll('img')[0]);
    expect(container.querySelector('#imageModalTitle').textContent).toBe(`Medición Anterior - ${evil}`);
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('alerts and hides the overlay when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 500)));
    const { container } = renderPage();
    await loaded(container);
    expect(window.alert).toHaveBeenCalledWith('Error al cargar los datos. Por favor, intente nuevamente.');
    expect(rows(container)).toHaveLength(0);
  });

  describe('«Borrar» (SPEC 18)', () => {
    const twoReadings = () => [calculo(), calculo({ _id: 'id2', nombre: 'Luis', apellido: 'Gómez', habitacion: '102', consumoCalculado: 20 })];

    it('every row ends with a «Borrar» button labelled with the tenant name', async () => {
      mockCalculos(twoReadings());
      const { container } = renderPage();
      await loaded(container);

      expect(rows(container).map((row) => cells(row).at(-1))).toEqual(['Borrar', 'Borrar']);
      expect(rows(container).map((row) => deleteButton(row).getAttribute('aria-label'))).toEqual([
        'Borrar la medición de Ana Pérez',
        'Borrar la medición de Luis Gómez',
      ]);
      expect(deleteDialog(container).classList.contains('show')).toBe(false);
    });

    it('opens the confirmation with the name and date of that reading', async () => {
      const fetchMock = mockCalculos([calculo()]);
      const { container, getByRole } = renderPage();
      await loaded(container);

      fireEvent.click(getByRole('button', { name: 'Borrar la medición de Ana Pérez' }));

      expect(deleteDialog(container).classList.contains('show')).toBe(true);
      expect(container.querySelector('#borrarMedicionModalTitle').textContent).toBe('Borrar medición');
      expect(deleteDialog(container).querySelector('p').textContent).toBe(
        `¿Borrar la medición de Ana Pérez del ${formatFecha(thisMonth)}? Se borran también sus fotos. No se puede deshacer.`,
      );
      expect(deleteCalls(fetchMock)).toEqual([]);
    });

    it('confirming deletes the reading, drops its row and recomputes the metrics without reloading', async () => {
      const fetchMock = mockCalculos(twoReadings());
      const { container } = renderPage();
      await loaded(container);

      fireEvent.click(deleteButton(rows(container)[0]));
      fireEvent.click(confirmDelete(container));

      await waitFor(() => expect(rows(container)).toHaveLength(1));
      expect(cells(rows(container)[0])[0]).toBe('Luis');
      expect(metrics(container)).toEqual([
        ['Total Registros', '1'],
        ['Consumo Total', '20.0 kWh'],
        ['Promedio Consumo', '20.0 kWh'],
      ]);
      expect(deleteDialog(container).classList.contains('show')).toBe(false);
      expect(deleteCalls(fetchMock)).toEqual([['/api/calculos-medidor/id1', 'Bearer abc']]);
      expect(listCalls(fetchMock)).toHaveLength(1);
    });

    it('deleting the last reading of the month shows the empty state', async () => {
      mockCalculos([calculo()]);
      const { container, getByText } = renderPage();
      await loaded(container);

      fireEvent.click(deleteButton(rows(container)[0]));
      fireEvent.click(confirmDelete(container));

      await waitFor(() => expect(getByText('No hay registros de cálculos disponibles')).toBeTruthy());
      expect(metrics(container)[0]).toEqual(['Total Registros', '0']);
    });

    it('«Cancelar» closes the confirmation and keeps the row', async () => {
      const fetchMock = mockCalculos(twoReadings());
      const { container } = renderPage();
      await loaded(container);

      fireEvent.click(deleteButton(rows(container)[1]));
      fireEvent.click([...deleteDialog(container).querySelectorAll('button')].find((b) => b.textContent === 'Cancelar'));

      expect(deleteDialog(container).classList.contains('show')).toBe(false);
      expect(rows(container)).toHaveLength(2);
      expect(metrics(container)[0]).toEqual(['Total Registros', '2']);
      expect(deleteCalls(fetchMock)).toEqual([]);
    });

    it('a backend error stays inside the open confirmation and the row is kept', async () => {
      mockCalculos(twoReadings(), {}, () => json({ success: false, message: 'Medición no encontrada' }, 404));
      const { container } = renderPage();
      await loaded(container);

      fireEvent.click(deleteButton(rows(container)[0]));
      fireEvent.click(confirmDelete(container));

      await waitFor(() => expect(deleteDialog(container).querySelector('[role="alert"]')?.textContent).toBe('Medición no encontrada'));
      expect(deleteDialog(container).classList.contains('show')).toBe(true);
      expect(rows(container)).toHaveLength(2);
      expect(metrics(container)[0]).toEqual(['Total Registros', '2']);
    });

    it('keeps the photos of the other rows and the month pager working after a deletion', async () => {
      const fetchMock = mockCalculos([...twoReadings(), calculo({ _id: 'old', habitacion: '999', fechaRegistro: previousMonth })]);
      const { container } = renderPage();
      await loaded(container);

      fireEvent.click(deleteButton(rows(container)[0]));
      fireEvent.click(confirmDelete(container));
      await waitFor(() => expect(rows(container)).toHaveLength(1));

      await waitFor(() => expect(rows(container)[0].querySelectorAll('img.foto-medidor-preview')).toHaveLength(2));
      expect(photoCalls(fetchMock).filter(([url]) => url.includes('/id2/'))).toEqual([
        ['http://localhost:3000/api/calculos-medidor/id2/foto-anterior', 'Bearer abc'],
        ['http://localhost:3000/api/calculos-medidor/id2/foto-actual', 'Bearer abc'],
      ]);

      fireEvent.click(container.querySelector('#prevMonth'));
      expect(cells(rows(container)[0])[3]).toBe('999');
      fireEvent.click(container.querySelector('#nextMonth'));
      expect(cells(rows(container)[0])[3]).toBe('102');
    });
  });
});
