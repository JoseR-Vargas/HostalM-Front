import { expect, test } from './support/fixtures.js';

// Old static-site `.html` URLs, and the URLs from before SPEC 04 (`/vouchers`, `/dashboard`...), keep working
// through client-side redirects to the `/app` and `/admin` pages.
test.describe('old .html URL redirects', () => {
  const location = (page) => {
    const url = new URL(page.url());
    return `${url.pathname}${url.search}${url.hash}`;
  };

  test('/index.html goes to /', async ({ page }) => {
    await page.goto('/index.html');

    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.hero-title')).toBeVisible();
  });

  test('/index.html#contacto keeps the hash', async ({ page }) => {
    await page.goto('/index.html#contacto');

    await expect(page).toHaveURL(/\/#contacto$/);
    await expect(page.locator('#contacto')).toBeInViewport();
  });

  for (const [from, to] of [
    ['/login.html', '/admin/login'],
    ['/login', '/admin/login'],
  ]) {
    test(`${from} goes to ${to}`, async ({ page }) => {
      await page.goto(from);

      await expect.poll(() => location(page)).toBe(to);
      await expect(page.locator('.login-title')).toBeVisible();
    });
  }

  // The tenant forms need the tenant session (SPEC 08).
  const TENANT = [
    ['/vouchers.html', '/app/vouchers', '#voucherForm'],
    ['/vouchers', '/app/vouchers', '#voucherForm'],
    ['/calculator-medidor.html', '/app/medidores', '#calculatorForm'],
    ['/calculator-medidor', '/app/medidores', '#calculatorForm'],
  ];

  for (const [from, to, marker] of TENANT) {
    test(`${from} goes to ${to} for a tenant`, async ({ page, tenantSignIn }) => {
      await tenantSignIn();
      await page.goto(from);

      await expect.poll(() => location(page)).toBe(to);
      await expect(page.locator(marker)).toBeVisible();
    });

    test(`${from} ends on the tenant login, with the way back, without a session`, async ({ page }) => {
      await page.goto(from);

      await expect.poll(() => location(page)).toBe(`/app/login?volver=${encodeURIComponent(to)}`);
    });
  }

  test('/vouchers.html?x=1 keeps the query string', async ({ page, tenantSignIn }) => {
    await tenantSignIn();
    await page.goto('/vouchers.html?x=1');

    await expect.poll(() => location(page)).toBe('/app/vouchers?x=1');
    await expect(page.locator('#voucherForm')).toBeVisible();
  });

  test('the ?backend override survives the redirect', async ({ page, tenantSignIn }) => {
    await tenantSignIn();
    await page.goto('/vouchers.html?backend=local');

    await expect.poll(() => location(page)).toBe('/app/vouchers?backend=local');
  });

  // The marker is what the page shows once it has settled. The meter dashboard only draws `#calculatorTable` while it
  // loads or when there are records; with the default mock (no records) it ends on the `#noDataMessage` empty state,
  // so waiting for the table raced with the request.
  const ADMIN = [
    ['/dashboard.html', '/admin/dashboard', '#voucherTable'],
    ['/dashboard', '/admin/dashboard', '#voucherTable'],
    ['/dashboard-calculator.html', '/admin/dashboard-calculator', '#noDataMessage'],
    ['/dashboard-calculator', '/admin/dashboard-calculator', '#noDataMessage'],
    ['/calcular-pago.html', '/admin/calcular-pago', '#btnCalcularPrecio'],
    ['/calcular-pago', '/admin/calcular-pago', '#btnCalcularPrecio'],
    ['/comprobante-pago.html', '/admin/comprobante-pago', '#btnGenerar'],
    ['/comprobante-pago', '/admin/comprobante-pago', '#btnGenerar'],
    ['/comprobante-servicios.html', '/admin/comprobante-servicios', '#btnGenerar'],
    ['/comprobante-servicios', '/admin/comprobante-servicios', '#btnGenerar'],
    ['/sedes', '/admin/sedes', '#btnNuevaSede'],
  ];

  for (const [from, to, marker] of ADMIN) {
    test(`${from} goes to ${to} for an admin`, async ({ page, signIn }) => {
      await signIn();
      await page.goto(from);

      await expect.poll(() => location(page)).toBe(to);
      await expect(page.locator(marker)).toBeVisible();
    });

    test(`${from} ends on the login page without a session`, async ({ page }) => {
      await page.goto(from);

      await expect.poll(() => location(page)).toBe('/admin/login');
    });
  }

  for (const orphan of ['/dashboard-luz.html', '/contadores-luz.html', '/dashboard-luz', '/contadores-luz']) {
    test(`the removed page ${orphan} goes to /`, async ({ page }) => {
      await page.goto(orphan);

      await expect.poll(() => location(page)).toBe('/');
      await expect(page.locator('.hero-title')).toBeVisible();
    });
  }

  for (const unknown of ['/does-not-exist', '/dashboard/extra', '/a/b/c.html']) {
    test(`the unknown path ${unknown} goes to /`, async ({ page }) => {
      await page.goto(unknown);

      await expect.poll(() => location(page)).toBe('/');
      await expect(page.locator('.hero-title')).toBeVisible();
    });
  }

  test('clean routes can be opened directly (deep link / refresh)', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/dashboard');
    await expect(page.locator('.section-title')).toHaveText('Dashboard Administrativo');

    await page.reload();
    await expect(page.locator('.section-title')).toHaveText('Dashboard Administrativo');
  });
});
