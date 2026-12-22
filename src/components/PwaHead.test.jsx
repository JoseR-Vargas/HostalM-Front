import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import PwaHead from './PwaHead';

const manifestHref = () => document.head.querySelector('link[rel="manifest"]')?.getAttribute('href');

beforeEach(() => {
  document.head.innerHTML = '<link rel="manifest" href="/manifest-inquilinos.webmanifest">';
});
afterEach(cleanup);

describe('PwaHead', () => {
  it('links the admin manifest on an admin route', () => {
    render(
      <MemoryRouter initialEntries={['/admin/sedes']}>
        <PwaHead />
      </MemoryRouter>,
    );
    expect(manifestHref()).toBe('/manifest-admin.webmanifest');
  });

  it('follows route changes', () => {
    render(
      <MemoryRouter initialEntries={['/admin/login']}>
        <PwaHead />
        <Link to="/app/vouchers">ir</Link>
      </MemoryRouter>,
    );
    expect(manifestHref()).toBe('/manifest-admin.webmanifest');
    fireEvent.click(screen.getByText('ir'));
    expect(manifestHref()).toBe('/manifest-inquilinos.webmanifest');
  });
});
