import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppHome from './AppHome';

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
      ['Medidores', '/calculator-medidor'],
      ['Vouchers', '/vouchers'],
    ]);
  });

  it('has no link to the admin area', () => {
    const { container } = renderPage();
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs.some((href) => /login|dashboard|sedes/.test(href))).toBe(false);
  });
});
