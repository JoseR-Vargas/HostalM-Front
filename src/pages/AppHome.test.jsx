import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppHome from './AppHome';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/app']}>
      <AppHome />
    </MemoryRouter>,
  );

describe('AppHome', () => {
  it('shows the title and the two tenant sections', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Hostal Mayelewoo', level: 2 })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Secciones para inquilinos' });
    const links = [...nav.querySelectorAll('a')].map((a) => [a.querySelector('span').textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Medidores', '/app/medidores'],
      ['Vouchers', '/app/vouchers'],
    ]);
  });

  it('has no link to the admin area', () => {
    const { container } = renderPage();
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs.some((href) => /^\/admin|dashboard|sedes/.test(href))).toBe(false);
  });

  const accountLinks = () =>
    [...screen.getByRole('navigation', { name: 'Cuenta del inquilino' }).querySelectorAll('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);

  it('without a session offers to register and to sign in', () => {
    renderPage();
    expect(accountLinks()).toEqual([
      ['Registrarme como inquilino', '/app/registro'],
      ['Iniciar sesión', '/app/login'],
    ]);
  });

  it('with a tenant session shows «Mi perfil» instead', () => {
    localStorage.setItem('mayelewoo_inquilino_token', 'tok');
    renderPage();
    expect(accountLinks()).toEqual([['Mi perfil', '/app/perfil']]);
  });

  it('an admin session is not a tenant session', () => {
    localStorage.setItem('mayelewoo_admin_token', 'admin');
    renderPage();
    expect(accountLinks().map(([label]) => label)).toEqual(['Registrarme como inquilino', 'Iniciar sesión']);
  });
});
