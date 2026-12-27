import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import Dashboard from './Dashboard';

// The bell polls the same endpoints these tests mock; it has its own tests (NotificationBell.test.jsx).
vi.mock('../components/NotificationBell', () => ({ default: () => null }));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const now = new Date();
const thisMonth = now.toISOString();
const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();

const renderPage = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </AuthProvider>,
  );

/**
 * Routes fetch: the list, then each file (`images[path]` is a status; 200 by default). Every file of the API origin
 * (`/api/...` and the legacy `/uploads/...`) is admin only, so the page fetches it with the token (SPEC 08, backlog S2).
 */
const mockVouchers = (vouchers, images = {}) => {
  const fetchMock = vi.fn((url) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/vouchers') return Promise.resolve(json({ success: true, data: vouchers }));
    const status = images[pathname] ?? 200;
    return Promise.resolve(status === 200 ? new Response(new Blob(['png'], { type: 'image/png' })) : json({}, status));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const fileCalls = (fetchMock) => fetchMock.mock.calls.filter(([url]) => !url.endsWith('/api/vouchers'));
const thumbSrc = (container) => container.querySelector('#voucherTableBody img')?.getAttribute('src');
const { createObjectURL, revokeObjectURL } = URL;
let created;
const rows = (container) => [...container.querySelectorAll('#voucherTableBody tr')];
const cells = (row) => [...row.querySelectorAll('td')].map((td) => td.textContent);
const loaded = async (container) => waitFor(() => expect(rows(container).length).toBeGreaterThan(0));

const ana = {
  nombre: 'Ana',
  apellido: 'Pérez',
  dni: '30111222',
  email: 'ana@example.com',
  ref4: '1234',
  hab: '5',
  monto: '50.000',
  timestamp: thisMonth,
  files: [{ name: 'comp.png', url: '/uploads/vouchers/comp.png' }],
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.setItem('mayelewoo_admin_token', 'abc');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  created = 0;
  URL.createObjectURL = vi.fn(() => `blob:foto-${++created}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Dashboard', () => {
  it('renders the admin header, titles, month pager and table headers', async () => {
    mockVouchers([]);
    const { container, getByText } = renderPage();

    const links = [...container.querySelectorAll('nav.nav-menu a.nav-link')].map((a) => a.textContent);
    expect(links).toEqual(['Pagos recibidos', 'Recibo servicios', 'Mediciones de luz', 'Recibo alquiler', 'Calculadora kWh', 'Sedes', 'Inquilinos']);
    expect(getByText('Cerrar Sesión')).toBeTruthy();
    expect(getByText('Pagos recibidos', { selector: 'h3.section-title' })).toBeTruthy();
    expect(getByText('Gestión de datos de usuarios')).toBeTruthy();
    expect(getByText('Datos de Usuarios Registrados')).toBeTruthy();

    const label = container.querySelector('#currentMonthLabel').textContent;
    expect(label.charAt(0)).toBe(label.charAt(0).toUpperCase());
    expect([...container.querySelectorAll('#voucherTable th')].map((th) => th.textContent)).toEqual([
      'Nombre',
      'DNI',
      'Email',
      'Ref 4',
      'Hab/Apto',
      'Monto',
      'Fecha',
      'Archivos',
    ]);
    expect(container.querySelector('#imageModal').classList.contains('show')).toBe(false);
    expect(container.querySelector('footer')).toBeTruthy();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it('requests /api/vouchers with the admin token (SPEC 08) and lists the vouchers of the month', async () => {
    const fetchMock = mockVouchers([ana, { ...ana, nombre: 'Old', timestamp: previousMonth }]);
    const { container } = renderPage();
    await loaded(container);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/vouchers$/);
    expect(init.headers.Authorization).toBe('Bearer abc');

    expect(rows(container)).toHaveLength(1);
    expect(cells(rows(container)[0]).slice(0, 7)).toEqual([
      'Ana Pérez',
      '30111222',
      'ana@example.com',
      '1234',
      '5',
      '50.000',
      now.toLocaleDateString('es-AR'),
    ]);
    expect(rows(container)[0].querySelector('td').getAttribute('data-label')).toBe('Nombre');
  });

  it('shows dashes for missing values', async () => {
    mockVouchers([{ timestamp: thisMonth }]);
    const { container } = renderPage();
    await loaded(container);
    expect(cells(rows(container)[0])).toEqual(['', '—', '—', '—', '—', '—', now.toLocaleDateString('es-AR'), '—']);
  });

  it('renders an empty table when there are no vouchers', async () => {
    mockVouchers([]);
    const { container } = renderPage();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(rows(container)).toHaveLength(0);
    expect(container.querySelector('#voucherTable')).toBeTruthy();
  });

  it('renders image files as thumbnails fetched from the API base and other files as links', async () => {
    mockVouchers([
      {
        ...ana,
        files: [
          { name: 'comp.png', url: '/uploads/vouchers/comp.png' },
          { name: 'doc.pdf', url: 'https://cdn.example.com/doc.pdf' },
          { name: 'local.pdf' },
        ],
      },
    ]);
    const { container } = renderPage();
    await loaded(container);

    await waitFor(() => expect(thumbSrc(container)).toBe('blob:foto-1'));
    const filesCell = rows(container)[0].querySelectorAll('td')[7];
    const img = filesCell.querySelector('img');
    expect(img.getAttribute('title')).toBe('Clic para ver completa');

    const links = [...filesCell.querySelectorAll('a')];
    expect(links.map((a) => a.textContent)).toEqual(['doc.pdf', 'local.pdf']);
    expect(links[0].getAttribute('href')).toBe('https://cdn.example.com/doc.pdf');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener');
    expect(links[1].getAttribute('href')).toBe('#');
  });

  it('builds the files from raw `fotos` when the voucher has no files', async () => {
    const fetchMock = mockVouchers([{ ...ana, files: undefined, fotos: ['raw.jpg'] }]);
    const { container } = renderPage();
    await waitFor(() => expect(thumbSrc(container)).toBe('blob:foto-1'));
    expect(fileCalls(fetchMock).map(([url]) => url)).toEqual(['http://localhost:3000/uploads/vouchers/raw.jpg']);
  });

  it('groups by createdAt and fechaHora as well', async () => {
    mockVouchers([
      { ...ana, nombre: 'A', timestamp: undefined, createdAt: thisMonth },
      { ...ana, nombre: 'B', timestamp: undefined, fechaHora: thisMonth },
    ]);
    const { container } = renderPage();
    await waitFor(() => expect(rows(container)).toHaveLength(2));
  });

  it('shows an error state instead of the table when the vouchers cannot be loaded (no local fallback)', async () => {
    localStorage.setItem('pendingVouchers', JSON.stringify([{ ...ana, nombre: 'Local' }]));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const { container } = renderPage();

    await waitFor(() => expect(container.querySelector('#vouchersLoadError')).not.toBeNull());
    expect(container.querySelector('#vouchersLoadError').textContent).toBe(
      'No se pudieron cargar los comprobantes.',
    );
    expect(container.querySelector('#voucherTable')).toBeNull();
    expect(container.textContent).not.toContain('Local');
  });

  it('shows the error state on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 500)));
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('#vouchersLoadError')).not.toBeNull());
  });

  it('pages through the months', async () => {
    mockVouchers([ana, { ...ana, nombre: 'Old', timestamp: previousMonth }]);
    const { container } = renderPage();
    await loaded(container);
    const current = container.querySelector('#currentMonthLabel').textContent;

    fireEvent.click(container.querySelector('#prevMonth'));
    expect(container.querySelector('#currentMonthLabel').textContent).not.toBe(current);
    expect(rows(container)).toHaveLength(1);
    expect(cells(rows(container)[0])[0]).toBe('Old Pérez');

    fireEvent.click(container.querySelector('#nextMonth'));
    expect(container.querySelector('#currentMonthLabel').textContent).toBe(current);
    expect(cells(rows(container)[0])[0]).toBe('Ana Pérez');
  });

  it('opens the image modal from a thumbnail and closes it with the X or the backdrop', async () => {
    mockVouchers([ana]);
    const { container } = renderPage();
    await waitFor(() => expect(thumbSrc(container)).toBe('blob:foto-1'));
    const modal = container.querySelector('#imageModal');

    fireEvent.click(container.querySelector('#voucherTableBody img'));
    expect(modal.classList.contains('show')).toBe(true);
    await waitFor(() => expect(container.querySelector('#modalImage').getAttribute('src')).toBe('blob:foto-2'));
    expect(container.querySelector('#modalImageName').textContent).toBe('comp.png');

    fireEvent.click(container.querySelector('#modalImage'));
    expect(modal.classList.contains('show')).toBe(true);

    fireEvent.click(container.querySelector('.close-modal-btn'));
    expect(modal.classList.contains('show')).toBe(false);

    fireEvent.click(container.querySelector('#voucherTableBody img'));
    fireEvent.click(modal);
    expect(modal.classList.contains('show')).toBe(false);
  });

  it('replaces a thumbnail that fails to load with a text link to the downloaded copy', async () => {
    mockVouchers([ana]);
    const { container } = renderPage();
    await waitFor(() => expect(thumbSrc(container)).toBe('blob:foto-1'));

    fireEvent.error(container.querySelector('#voucherTableBody img'));

    const filesCell = rows(container)[0].querySelectorAll('td')[7];
    expect(filesCell.querySelector('img').style.display).toBe('none');
    const link = filesCell.querySelector('a');
    expect(link.textContent).toBe('comp.png');
    expect(link.getAttribute('href')).toBe('blob:foto-1');
  });

  describe('photos served by the API (SPEC 08)', () => {
    const nuevo = { ...ana, _id: 'v1', files: [{ name: 'comp.png', url: '/api/vouchers/v1/image/comp.png' }] };
    const mockApiWithImages = mockVouchers;
    const imageCalls = fileCalls;

    it('loads the thumbnail with the admin token and shows it through an object url', async () => {
      const fetchMock = mockApiWithImages([nuevo]);
      const { container } = renderPage();
      await waitFor(() => expect(container.querySelector('#voucherTableBody img')?.getAttribute('src')).toBe('blob:foto-1'));
      const [[url, init]] = imageCalls(fetchMock);
      expect(url).toBe('http://localhost:3000/api/vouchers/v1/image/comp.png');
      expect(init.headers.Authorization).toBe('Bearer abc');
    });

    it('the modal shows the photo through its own object url, freed when it closes', async () => {
      mockApiWithImages([nuevo]);
      const { container } = renderPage();
      await waitFor(() => expect(container.querySelector('#voucherTableBody img')?.getAttribute('src')).toBe('blob:foto-1'));

      fireEvent.click(container.querySelector('#voucherTableBody img'));
      await waitFor(() => expect(container.querySelector('#modalImage')?.getAttribute('src')).toBe('blob:foto-2'));
      fireEvent.click(container.querySelector('.close-modal-btn'));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto-2');
      expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:foto-1');
    });

    it('frees the object urls when the month changes', async () => {
      mockApiWithImages([nuevo]);
      const { container } = renderPage();
      await waitFor(() => expect(container.querySelector('#voucherTableBody img')?.getAttribute('src')).toBe('blob:foto-1'));
      fireEvent.click(container.querySelector('#prevMonth'));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto-1');
    });

    it('says «No se pudo cargar la foto.» when the photo does not load', async () => {
      mockApiWithImages([nuevo], { '/api/vouchers/v1/image/comp.png': 401 });
      const { container } = renderPage();
      await waitFor(() => expect(rows(container)[0]?.querySelectorAll('td')[7].textContent).toBe('No se pudo cargar la foto.'));
      expect(rows(container)[0].querySelector('img')).toBeNull();
    });

    it('a file served by the API with a non-image extension never becomes a plain link: it is fetched with the token', async () => {
      const heic = { ...ana, _id: '1', files: [{ name: 'pago.heic', url: '/api/vouchers/1/image/pago.heic' }] };
      const fetchMock = mockApiWithImages([heic]);
      const { container } = renderPage();
      await waitFor(() => expect(imageCalls(fetchMock)).toHaveLength(1));
      const [[url, init]] = imageCalls(fetchMock);
      expect(url).toBe('http://localhost:3000/api/vouchers/1/image/pago.heic');
      expect(init.headers.Authorization).toBe('Bearer abc');
      const apiLinks = () => [...container.querySelectorAll('a[href]')].filter((a) => a.getAttribute('href').includes('/api/'));
      expect(apiLinks()).toEqual([]);

      // A format the browser cannot draw falls back to a link to the downloaded copy, not to the API.
      await waitFor(() => expect(container.querySelector('#voucherTableBody img')?.getAttribute('src')).toBe('blob:foto-1'));
      fireEvent.error(container.querySelector('#voucherTableBody img'));
      const link = rows(container)[0].querySelectorAll('td')[7].querySelector('a');
      expect(link.textContent).toBe('pago.heic');
      expect(link.getAttribute('href')).toBe('blob:foto-1');
      expect(apiLinks()).toEqual([]);
    });

  });

  describe('legacy upload files are admin only too (backlog S2)', () => {
    const uploadUrls = (container) =>
      [...container.querySelectorAll('a[href], img[src]')]
        .map((el) => el.getAttribute('href') ?? el.getAttribute('src'))
        .filter((url) => url.includes('/uploads/'));

    it('a legacy voucher image is fetched with the admin token and no link or image points to /uploads/', async () => {
      const old = { ...ana, files: [{ name: 'old.jpeg', url: 'http://localhost:3000/uploads/vouchers/old.jpeg' }] };
      const fetchMock = mockVouchers([old]);
      const { container } = renderPage();
      await waitFor(() => expect(thumbSrc(container)).toBe('blob:foto-1'));

      const [[url, init]] = fileCalls(fetchMock);
      expect(url).toBe('http://localhost:3000/uploads/vouchers/old.jpeg');
      expect(init.headers.Authorization).toBe('Bearer abc');
      expect(uploadUrls(container)).toEqual([]);

      fireEvent.click(container.querySelector('#voucherTableBody img'));
      await waitFor(() => expect(container.querySelector('#modalImage').getAttribute('src')).toBe('blob:foto-2'));
      fireEvent.error(container.querySelector('#voucherTableBody img'));
      expect(rows(container)[0].querySelector('a').getAttribute('href')).toBe('blob:foto-1');
      expect(uploadUrls(container)).toEqual([]);
    });

    it('a legacy non-image file is fetched with the token instead of a plain download link', async () => {
      const pdf = { ...ana, files: [{ name: 'recibo.pdf', url: '/uploads/vouchers/recibo.pdf' }] };
      const fetchMock = mockVouchers([pdf]);
      const { container } = renderPage();
      await waitFor(() => expect(fileCalls(fetchMock)).toHaveLength(1));
      expect(fileCalls(fetchMock)[0][1].headers.Authorization).toBe('Bearer abc');
      expect(uploadUrls(container)).toEqual([]);
    });

    it('a legacy file that answers 401 says «No se pudo cargar la foto.»', async () => {
      mockVouchers([ana], { '/uploads/vouchers/comp.png': 401 });
      const { container } = renderPage();
      await waitFor(() => expect(rows(container)[0]?.querySelectorAll('td')[7].textContent).toBe('No se pudo cargar la foto.'));
      expect(uploadUrls(container)).toEqual([]);
    });
  });
});
