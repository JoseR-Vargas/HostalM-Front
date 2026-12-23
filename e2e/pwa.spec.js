import { ADMIN_PAGES, expect, FIXED_NOW, test } from './support/fixtures.js';

// SPEC 04: two installable apps (tenants and admin), the install banner and the installed-app behaviour.

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const TENANT_PATHS = ['/', '/app', '/app/vouchers', '/app/medidores'];
const TENANT_PROMPT = 'Instalá Hostal Mayelewoo en tu celular para cargar medidores y vouchers sin buscar el link.';
const TENANT_IOS = 'Para instalar Hostal Mayelewoo, tocá Compartir y después “Agregar a inicio”.';
const ADMIN_PROMPT = 'Instalá Mayelewoo Admin para entrar al panel desde el celular.';
const ADMIN_IOS = 'Para instalar Mayelewoo Admin, tocá Compartir y después “Agregar a inicio”.';
const DAY_MS = 24 * 60 * 60 * 1000;

const banner = (page) => page.locator('#installBanner');
const manifestHref = (page) => page.locator('link[rel="manifest"]').getAttribute('href');

/**
 * Fires a fake `beforeinstallprompt`, as Chrome on Android does while the app is not installed.
 * Its native dialog answers `outcome`; `window.__promptCalls` counts how many times it opened.
 */
async function fireInstallPrompt(page, outcome = 'accepted') {
  await page.evaluate((answer) => {
    window.__promptCalls = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => {
      window.__promptCalls += 1;
      return Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: answer, platform: 'web' });
    window.dispatchEvent(event);
  }, outcome);
}

/** Makes every page believe it runs inside an installed app. */
async function emulateInstalledApp(context) {
  await context.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)' ? { ...original(query), matches: true, media: query } : original(query);
  });
}

// `/app/vouchers` and `/app/medidores` need the tenant session (SPEC 08): every test here has one.
test.beforeEach(async ({ tenantSignIn }) => {
  await tenantSignIn();
});

test.describe('manifest per route', () => {
  for (const path of ['/app', '/app/vouchers', '/app/medidores']) {
    test(`${path} links the tenant app`, async ({ page }) => {
      await page.goto(path);
      await expect.poll(() => manifestHref(page)).toBe('/manifest-inquilinos.webmanifest');
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/inquilinos-apple-180.png');
      await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Mayelewoo');
    });
  }

  test('/admin/login links the admin app', async ({ page }) => {
    await page.goto('/admin/login');
    await expect.poll(() => manifestHref(page)).toBe('/manifest-admin.webmanifest');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/admin-apple-180.png');
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'MW Admin');
  });

  test('an admin page links the admin app', async ({ page, signIn }) => {
    await signIn();
    await page.goto('/admin/sedes');
    await expect.poll(() => manifestHref(page)).toBe('/manifest-admin.webmanifest');
  });

  test('both manifests are served and name their app', async ({ request }) => {
    const tenant = await (await request.get('/manifest-inquilinos.webmanifest')).json();
    const admin = await (await request.get('/manifest-admin.webmanifest')).json();
    expect(tenant).toMatchObject({ id: '/app', name: 'Hostal Mayelewoo', start_url: '/app', scope: '/app', display: 'standalone' });
    expect(admin).toMatchObject({ id: '/admin/dashboard', name: 'Mayelewoo Admin', start_url: '/admin/dashboard', scope: '/admin', display: 'standalone' });
  });
});

test.describe('tenant start screen', () => {
  test('/app shows Medidores and Vouchers and they open their pages', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('link', { name: /Medidores/ }).click();
    await expect(page).toHaveURL(/\/app\/medidores$/);
    await page.goto('/app');
    await page.getByRole('link', { name: /Vouchers/ }).click();
    await expect(page).toHaveURL(/\/app\/vouchers$/);
  });
});

test.describe('install banner on desktop', () => {
  test('desktop Chrome gets no banner even when it offers to install', async ({ page }) => {
    for (const path of ['/app', '/admin/login']) {
      await page.goto(path);
      await fireInstallPrompt(page);
      await expect(page.locator('header').first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    }
  });
});

test.describe('install banner on Android (beforeinstallprompt)', () => {
  test.use({ userAgent: ANDROID_UA });

  for (const path of TENANT_PATHS) {
    test(`offers the tenant app on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(banner(page)).toHaveCount(0);
      await fireInstallPrompt(page);
      await expect(banner(page)).toContainText(TENANT_PROMPT);
      await expect(banner(page).getByRole('button', { name: 'Instalar' })).toBeVisible();
      await expect(banner(page).getByRole('button', { name: 'Ahora no' })).toBeVisible();
    });
  }

  test('offers the admin app on /login and an admin page', async ({ page, signIn }) => {
    await page.goto('/admin/login');
    await fireInstallPrompt(page);
    await expect(banner(page)).toContainText(ADMIN_PROMPT);

    await signIn();
    await page.goto(ADMIN_PAGES[0]);
    await fireInstallPrompt(page);
    await expect(banner(page)).toContainText(ADMIN_PROMPT);
    await expect(page.getByText(TENANT_PROMPT)).toHaveCount(0);
  });

  test('«Instalar» opens the native dialog and the banner goes away', async ({ page }) => {
    await page.goto('/app/vouchers');
    await fireInstallPrompt(page, 'accepted');
    await banner(page).getByRole('button', { name: 'Instalar' }).click();
    await expect(banner(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__promptCalls)).toBe(1);
  });

  test('cancelling the native dialog counts as «Ahora no»', async ({ page }) => {
    await page.goto('/app/vouchers');
    await fireInstallPrompt(page, 'dismissed');
    await banner(page).getByRole('button', { name: 'Instalar' }).click();
    await expect(banner(page)).toHaveCount(0);

    await page.reload();
    await fireInstallPrompt(page);
    await expect(banner(page)).toHaveCount(0);
  });
});

test.describe('install banner on iPhone', () => {
  test.use({ userAgent: IPHONE_UA });

  for (const path of TENANT_PATHS) {
    test(`explains Compartir → Agregar a inicio on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(banner(page)).toContainText(TENANT_IOS);
      await expect(banner(page).getByRole('button', { name: 'Instalar' })).toHaveCount(0);
    });
  }

  test('explains the admin app on /login', async ({ page }) => {
    await page.goto('/admin/login');
    await expect(banner(page)).toContainText(ADMIN_IOS);
  });

  test('«Ahora no» hides it for 7 days, and it is back on day 8', async ({ page, context }) => {
    await page.goto('/app/vouchers');
    await banner(page).getByRole('button', { name: 'Ahora no' }).click();
    await expect(banner(page)).toHaveCount(0);

    await page.reload();
    await expect(page.locator('#voucherForm, form').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    await context.clock.setFixedTime(new Date(Date.parse(FIXED_NOW) + 6 * DAY_MS));
    await page.reload();
    await expect(page.locator('form').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    await context.clock.setFixedTime(new Date(Date.parse(FIXED_NOW) + 7 * DAY_MS));
    await page.reload();
    await expect(banner(page)).toContainText(TENANT_IOS);
  });

  test('the banner does not cover the end of the page', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/app');
    await expect(banner(page)).toBeVisible();
    const lastLink = page.getByRole('link', { name: /Vouchers/ });
    await page.mouse.wheel(0, 5000);
    const linkBox = await lastLink.boundingBox();
    const bannerBox = await banner(page).boundingBox();
    expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(bannerBox.y);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('inside the installed app', () => {
  test.use({ userAgent: IPHONE_UA });

  test('shows no banner', async ({ page, context }) => {
    await emulateInstalledApp(context);
    for (const path of ['/app', '/app/vouchers', '/admin/login']) {
      await page.goto(path);
      await expect(page.locator('header').first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    }
  });

  test('/ opens the tenant start screen and «Inicio» leads back to it', async ({ page, context }) => {
    await emulateInstalledApp(context);
    await page.goto('/');
    await expect(page).toHaveURL(/\/app$/);
    await page.getByRole('link', { name: /Vouchers/ }).click();
    await page.locator('header').getByRole('link', { name: 'Inicio' }).click();
    await expect(page).toHaveURL(/\/app$/);
  });
});
