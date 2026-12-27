import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import AdminHeader from './AdminHeader';
import Footer from './Footer';
import Modal, { ModalTitle } from './Modal';
import PublicHeader from './PublicHeader';
import { ADMIN_LINKS, HOME_LINKS } from './navLinks';

// The bell polls the same endpoints these tests mock; it has its own tests (NotificationBell.test.jsx).
vi.mock('./NotificationBell', () => ({ default: () => <div data-testid="notification-bell" /> }));

const wrap = (ui, path = '/admin/dashboard') =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/login" element={<p>login page</p>} />
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

beforeEach(() => sessionStorage.setItem('mayelewoo_admin_token', 'abc'));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('PublicHeader', () => {
  it('renders the markup with the given links', () => {
    const { container } = wrap(<PublicHeader links={HOME_LINKS} />);
    expect(container.querySelector('header.header .container .nav h1.logo').textContent).toBe('Hostal Mayelewoo');
    const links = [...container.querySelectorAll('nav.nav-menu a.nav-link')];
    expect(links.map((a) => a.textContent)).toEqual(['Inicio', 'Inquilino']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/#inicio', '/app']);
  });

  it('renders the logo-only variant', () => {
    const { container } = wrap(<PublicHeader logoOnly />);
    const logo = container.querySelector('header.header nav.nav.nav-centered.container a.logo');
    expect(logo.textContent).toBe('Hostal Mayelewoo');
    expect(logo.getAttribute('href')).toBe('/');
    expect(container.querySelector('nav-menu, .nav-menu')).toBeNull();
  });
});

describe('AdminHeader', () => {
  it('shows every admin section, in the same order, on every admin page', () => {
    const { container } = wrap(<AdminHeader />);
    const links = [...container.querySelectorAll('nav.nav-menu a.nav-link')];
    expect(links.map((a) => a.textContent)).toEqual(['Pagos recibidos', 'Recibo servicios', 'Mediciones de luz', 'Recibo alquiler', 'Calculadora kWh', 'Sedes', 'Inquilinos']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/admin/dashboard',
      '/admin/comprobante-servicios',
      '/admin/dashboard-calculator',
      '/admin/comprobante-pago',
      '/admin/calcular-pago',
      '/admin/sedes',
      '/admin/inquilinos',
    ]);
    expect(ADMIN_LINKS.map((l) => l.to)).toEqual(links.map((a) => a.getAttribute('href')));
    expect(container.querySelector('.nav.nav-centered')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Cerrar Sesión' }).classList.contains('logout-btn')).toBe(true);
  });

  it('marks the link of the current page', () => {
    const { container } = wrap(<AdminHeader />, '/admin/comprobante-pago');
    const current = [...container.querySelectorAll('nav.nav-menu a.nav-link[aria-current="page"]')];
    expect(current.map((a) => a.textContent)).toEqual(['Recibo alquiler']);
  });

  it('logout clears the token and goes to /login', () => {
    wrap(<AdminHeader />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar Sesión' }));
    expect(sessionStorage.getItem('mayelewoo_admin_token')).toBeNull();
    expect(screen.getByText('login page')).toBeTruthy();
  });
});

describe('Header mobile nav (SPEC 21)', () => {
  const toggle = () => screen.getByRole('button', { name: /^(Abrir|Cerrar) menú$/ });
  const panel = (container) => container.querySelector('#siteNavPanel');
  const isOpen = (container) => !panel(container).className.split(' ').includes('tablet:hidden');

  /** Navigates somewhere else without touching the menu (like a notification link would). */
  function GoElsewhere() {
    const navigate = useNavigate();
    return (
      <button type="button" onClick={() => navigate('/admin/sedes')}>
        ir a sedes
      </button>
    );
  }

  it('the toggle controls the panel and switches its name and aria-expanded', () => {
    const { container } = wrap(<PublicHeader links={HOME_LINKS} />, '/');
    const button = screen.getByRole('button', { name: 'Abrir menú' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('siteNavPanel');
    expect(panel(container)).not.toBeNull();
    expect(isOpen(container)).toBe(false);

    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Cerrar menú' })).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(isOpen(container)).toBe(true);
    const links = [...panel(container).querySelectorAll('a.nav-link')].map((a) => a.textContent);
    expect(links).toEqual(['Inicio', 'Inquilino']);

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Abrir menú');
    expect(isOpen(container)).toBe(false);
  });

  it('choosing a link closes the panel', () => {
    const { container } = wrap(<AdminHeader />);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('link', { name: 'Sedes' }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(isOpen(container)).toBe(false);
  });

  it('a route change closes the panel', () => {
    const { container } = wrap(
      <>
        <AdminHeader />
        <GoElsewhere />
      </>,
    );
    fireEvent.click(toggle());
    expect(isOpen(container)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'ir a sedes' }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(isOpen(container)).toBe(false);
  });

  it('Escape closes the panel and returns the focus to the toggle', () => {
    const { container } = wrap(<AdminHeader />);
    fireEvent.click(toggle());
    screen.getByRole('link', { name: 'Mediciones de luz' }).focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(isOpen(container)).toBe(false);
    expect(document.activeElement).toBe(toggle());

    // Escape with the panel closed does nothing.
    screen.getByRole('link', { name: 'Mediciones de luz' }).focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Mediciones de luz' }));
  });

  it('growing the viewport beyond 768px closes the panel', () => {
    const listeners = new Set();
    const mql = {
      matches: true,
      media: '(max-width: 768px)',
      addEventListener: (_type, fn) => listeners.add(fn),
      removeEventListener: (_type, fn) => listeners.delete(fn),
    };
    const original = window.matchMedia;
    window.matchMedia = vi.fn(() => mql);
    try {
      const { container } = wrap(<AdminHeader />);
      fireEvent.click(toggle());
      expect(isOpen(container)).toBe(true);
      expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 768px)');
      act(() => listeners.forEach((fn) => fn({ matches: false })));
      expect(isOpen(container)).toBe(false);
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
    } finally {
      window.matchMedia = original;
    }
  });

  it('admin: the bell stays outside the panel and the logout is the last item inside it', () => {
    const { container } = wrap(<AdminHeader />);
    const menu = panel(container);
    expect(menu.contains(screen.getByTestId('notification-bell'))).toBe(false);
    expect(container.querySelector('header.header').contains(screen.getByTestId('notification-bell'))).toBe(true);
    const logout = screen.getByRole('button', { name: 'Cerrar Sesión' });
    expect(menu.contains(logout)).toBe(true);
    const focusables = [...menu.querySelectorAll('a, button')];
    expect(focusables.map((el) => el.textContent)).toEqual([...ADMIN_LINKS.map((l) => l.label), 'Cerrar Sesión']);
    expect(menu.contains(toggle())).toBe(false);
  });

  it('desktop order is unchanged: links, then the bell, then the logout', () => {
    const { container } = wrap(<AdminHeader />);
    const bell = screen.getByTestId('notification-bell');
    const logout = screen.getByRole('button', { name: 'Cerrar Sesión' });
    const order = (el) => [...el.closest('nav.nav-menu > *').classList].find((c) => /^order-/.test(c)) ?? 'order-0';
    const links = [...container.querySelectorAll('nav.nav-menu a.nav-link')];
    expect(links.map((a) => a.textContent)).toEqual(ADMIN_LINKS.map((l) => l.label));
    // The panel is `display: contents` on desktop, so its items share the flex row with the bell.
    expect(panel(container).className.split(' ')).toContain('contents');
    expect(order(bell)).toBe('order-1');
    expect([...logout.parentElement.classList]).toContain('order-2');
  });

  it('the logo-only header has no toggle and no panel', () => {
    const { container } = wrap(<PublicHeader logoOnly />, '/');
    expect(screen.queryByRole('button')).toBeNull();
    expect(panel(container)).toBeNull();
  });
});

describe('Footer', () => {
  it('minimal variant has only the copyright', () => {
    const { container } = wrap(<Footer />);
    expect(container.querySelector('footer.footer.footer-centered .container .footer-bottom p').textContent).toBe(
      '© 2024 Hostal Mayelewoo. Todos los derechos reservados.',
    );
    expect(container.querySelector('.footer-section')).toBeNull();
  });

  it('home variant has only the address section', () => {
    const { container } = wrap(<Footer variant="home" />);
    const headings = [...container.querySelectorAll('.footer-section h4')].map((h) => h.textContent);
    expect(headings).toEqual(['Hostal Mayelewoo']);
    expect(container.querySelector('#whatsappLink')).toBeNull();
    expect(container.querySelector('a.social-link.instagram')).toBeNull();
  });

  it('vouchers variant links back to the home page', () => {
    const { container } = wrap(<Footer variant="vouchers" />);
    const headings = [...container.querySelectorAll('.footer-section h4')].map((h) => h.textContent);
    expect(headings).toEqual(['Hostal Mayelewoo', 'Volver']);
    const hrefs = [...container.querySelectorAll('.footer-section a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/#inicio']);
  });
});

describe('Modal', () => {
  it('toggles the show class and closes on backdrop click only', () => {
    let closed = 0;
    const { container, rerender } = wrap(
      <Modal id="imageModal" open={false} onBackdropClick={() => closed++}>
        <p>body</p>
      </Modal>,
    );
    const modal = container.querySelector('#imageModal');
    expect(modal.classList.contains('modal')).toBe(true);
    expect(modal.classList.contains('show')).toBe(false);

    rerender(
      <AuthProvider>
        <MemoryRouter>
          <Modal id="imageModal" open onBackdropClick={() => closed++}>
            <p>body</p>
          </Modal>
        </MemoryRouter>
      </AuthProvider>,
    );
    const shown = container.querySelector('#imageModal');
    expect(shown.classList.contains('show')).toBe(true);

    fireEvent.click(screen.getByText('body'));
    expect(closed).toBe(0);
    fireEvent.click(shown);
    expect(closed).toBe(1);
  });
});

describe('Modal recipe', () => {
  it('renders the Preline card with header, title, close button, body and footer', () => {
    let closed = 0;
    const { container } = wrap(
      <Modal
        id="m"
        open
        titleId="mTitle"
        title={<ModalTitle id="mTitle">Titulo</ModalTitle>}
        onClose={() => closed++}
        closeClassName="close-modal"
        footer={<button type="button">Aceptar</button>}
      >
        <p>cuerpo</p>
      </Modal>,
    );
    const overlay = container.querySelector('#m');

    expect(overlay.getAttribute('class')).toContain('size-full fixed top-0 inset-s-0 z-80 overflow-x-hidden overflow-y-auto transition-all');
    expect(overlay.getAttribute('aria-labelledby')).toBe('mTitle');
    expect(container.querySelector('.modal-content').getAttribute('class')).toContain(
      'flex flex-col bg-overlay border border-overlay-line shadow-2xs rounded-xl pointer-events-auto',
    );
    expect(container.querySelector('#mTitle').textContent).toBe('Titulo');
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close.classList.contains('close-modal')).toBe(true);
    expect(close.querySelector('svg path')).not.toBeNull();
    expect(screen.getByText('Aceptar')).not.toBeNull();

    fireEvent.click(close);
    expect(closed).toBe(1);
  });

  it('closes with Escape only while it is open and has no close button without onClose', () => {
    let closed = 0;
    const onClose = () => closed++;
    const { rerender, container } = wrap(
      <Modal id="m" open={false} onClose={onClose}>
        <p>x</p>
      </Modal>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closed).toBe(0);

    rerender(
      <AuthProvider>
        <MemoryRouter>
          <Modal id="m" open onClose={onClose}>
            <p>x</p>
          </Modal>
        </MemoryRouter>
      </AuthProvider>,
    );
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(closed).toBe(0);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closed).toBe(1);

    rerender(
      <AuthProvider>
        <MemoryRouter>
          <Modal id="m" open>
            <p>x</p>
          </Modal>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(container.querySelector('button')).toBeNull();
  });
});

