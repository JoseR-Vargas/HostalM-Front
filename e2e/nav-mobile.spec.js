import { expect, test } from './support/fixtures.js';

// Collapsible mobile nav of the shared Header (SPEC 21). Every backend is mocked (see support/fixtures.js).
const ADMIN_LABELS = ['Pagos recibidos', 'Recibo servicios', 'Mediciones de luz', 'Recibo alquiler', 'Calculadora kWh', 'Sedes', 'Inquilinos'];

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

const openMenu = (page) => page.getByRole('button', { name: 'Abrir menú' });
const closeMenu = (page) => page.getByRole('button', { name: 'Cerrar menú' });
const panel = (page) => page.locator('#siteNavPanel');

/** The first block of the page starts below the fixed header (nothing is hidden behind it). */
async function expectBelowHeader(page, selector) {
  await expect(page.locator(selector).first()).toBeVisible();
  const header = await page.locator('header.header').boundingBox();
  const content = await page.locator(selector).first().boundingBox();
  expect(content.y, `${selector} starts below the header (header ends at ${header.y + header.height}px)`).toBeGreaterThanOrEqual(
    header.y + header.height - 1,
  );
}

test.describe('mobile nav 375x812', () => {
  test('admin: bell and menu button visible, links hidden until the menu opens', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/admin/dashboard');

    const toggle = openMenu(page);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-controls', 'siteNavPanel');
    await expect(page.locator('#notificationBell')).toBeVisible();
    await expect(page.locator('header .logo')).toBeVisible();
    for (const link of await page.locator('.nav-link').all()) await expect(link).toBeHidden();
    await expect(page.locator('.logout-btn')).toBeHidden();
    await expectBelowHeader(page, '.section-title');

    await toggle.click();
    await expect(closeMenu(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();
    const items = panel(page).locator('a, button');
    await expect(items).toHaveText([...ADMIN_LABELS, 'Cerrar Sesión']);
    for (const item of await items.all()) await expect(item).toBeVisible();
    await expect(panel(page).locator('.logout-btn')).toBeVisible();
    // The bell is not part of the panel and stays reachable while it is open.
    await expect(panel(page).locator('#notificationBell')).toHaveCount(0);
    await expect(page.locator('#notificationBell')).toBeVisible();

    await panel(page).getByRole('link', { name: 'Mediciones de luz' }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard-calculator$/);
    await expect(openMenu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.nav-link').first()).toBeHidden();
  });

  test('admin: Escape closes the menu and the focus goes back to the button', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/admin/dashboard');

    await openMenu(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(openMenu(page)).toBeFocused();
  });

  test('home: the menu holds Inicio and Inquilino and the hero is not covered', async ({ page }) => {
    await page.goto('/');

    const toggle = openMenu(page);
    await expect(toggle).toBeVisible();
    await expect(page.locator('.nav-link').first()).toBeHidden();
    await expectBelowHeader(page, '.hero-title');

    await toggle.click();
    await expect(panel(page).locator('.nav-link')).toHaveText(['Inicio', 'Inquilino']);
    for (const link of await panel(page).locator('.nav-link').all()) await expect(link).toBeVisible();
  });
});

// SPEC 24: the longer admin labels still fit in one row on desktop, from 980px up (the gap shrinks with the width).
for (const width of [980, 1024, 1280]) {
  test(`admin desktop nav fits in one row at ${width}px and does not cover the page title`, async ({ page, signIn }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn();
    await page.goto('/admin/comprobante-pago');

    await expect(page.locator('.nav-link')).toHaveText(ADMIN_LABELS);
    const items = [...(await page.locator('.nav-link').all()), page.locator('#notificationBell'), page.locator('.logout-btn')];
    const tops = [];
    for (const item of items) tops.push(Math.round((await item.boundingBox()).y));
    expect(Math.max(...tops) - Math.min(...tops), `nav items share one row (tops: ${tops.join(', ')})`).toBeLessThan(20);
    await expectBelowHeader(page, '.section-title');
  });
}
