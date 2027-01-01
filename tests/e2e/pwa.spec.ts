// PWA opcional (4.11). Manifest válido, service worker activo, instalable en localhost
// y apertura sin conexión después de la primera carga (14.4). Al final, cómo llega una versión nueva
// (src/app/autoUpdate.ts), con una segunda publicación simulada.
import type { BrowserContext, Page } from '@playwright/test';
import { BRAND } from '@/config/brand';
import { SCREENS } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { expect, test } from './support/fixtures';
import { startReleaseServer, type ReleaseServer } from './support/releaseServer';

interface ManifestIcon {
  src: string;
  sizes: string;
  purpose?: string;
}

test('el manifest declara nombre, idioma, modo y los íconos que pide la instalación', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const response = await request.get(href ?? '');
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as {
    name: string;
    short_name: string;
    lang: string;
    start_url: string;
    display: string;
    icons: ManifestIcon[];
  };
  expect(manifest).toMatchObject({
    name: BRAND.name,
    short_name: BRAND.shortName,
    lang: 'es-MX',
    start_url: '/',
    display: 'standalone',
  });
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const iconResponse = await request.get(`/${icon.src}`);
    expect(iconResponse.ok(), icon.src).toBe(true);
  }
});

test('el service worker se registra y Chromium la considera instalable', async ({ page }) => {
  await page.goto('/');
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready;
          return registration.active?.state ?? null;
        }),
      // En CI el service worker tarda más en bajar su lista y activarse que los 5 s de siempre
      { timeout: 20_000 },
    )
    .toBe('activated');

  // Chromium dice por qué una página no se puede instalar. Una lista vacía significa instalable
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: { errorId: string }[];
  };
  // Algunas versiones de Chromium cuentan el contexto aislado de Playwright como incógnito. Eso no
  // depende de la app, y con un contexto persistente la lista sale vacía
  const blockers = installabilityErrors
    .map((error) => error.errorId)
    .filter((id) => id !== 'in-incognito');
  expect(blockers).toEqual([]);
});

test('después de la primera carga abre sin conexión', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Recarga para que el service worker controle la página
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  // La portada trae fotos webp que no van en la lista del service worker. Si alguna sigue bajando cuando se
  // corta la red, el navegador la reporta como error y la prueba falla sin que la app tenga la culpa
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await page.goto(SCREENS.review.path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.screens.review.title);
  await expect(page.getByText(t.offlineBanner)).toBeVisible();
  await context.setOffline(false);
});

// El service worker contesta con la aplicación cualquier navegación que no esté en su lista de exclusión. Abrir a
// mano /robots.txt (o /sitemap.xml, o /.well-known/security.txt) con la app instalada debe dar el archivo
test('con el service worker controlando la página, robots.txt se abre como archivo y no como la aplicación', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  const response = await page.goto('/robots.txt');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-type']).toContain('text/plain');
  expect(await response?.text()).toMatch(/^User-agent: \*/);
  await expect(page.locator('#root')).toHaveCount(0);
});

test.describe('cuando se publica una versión nueva', () => {
  let server: ReleaseServer;
  test.beforeEach(async ({ baseURL }) => {
    test.setTimeout(90_000);
    server = await startReleaseServer(baseURL ?? '');
  });
  test.afterEach(async () => {
    await server.close();
  });

  /** Cuántas veces carga la página de aquí en adelante */
  function countLoads(page: Page): { total: number } {
    const loads = { total: 0 };
    page.on('load', () => {
      loads.total += 1;
    });
    return loads;
  }

  const release = (page: Page) => page.locator('meta[name="publicacion"]');
  const notice = (page: Page) => page.getByText(t.pwa.updateAvailable);
  const isWaiting = (page: Page) =>
    page.evaluate(
      async () => ((await navigator.serviceWorker.getRegistration())?.waiting ?? null) !== null,
    );

  /** Abre la app y espera a que su service worker ya la sirva */
  async function openApp(context: BrowserContext, path: string): Promise<Page> {
    const page = await context.newPage();
    await page.goto(`${server.origin}${path}`);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
        timeout: 20_000,
      })
      .toBe(true);
    await expect(page.locator('#root')).not.toBeEmpty();
    return page;
  }

  /** Como cuando el navegador revisa por su cuenta si hay versión nueva */
  async function lookForUpdate(page: Page): Promise<void> {
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
  }

  test('quien ya usa la página ve el aviso, y al recargar entra a la nueva sin tocarlo y sin repetir', async ({
    context,
  }) => {
    const page = await openApp(context, '/');
    await page.mouse.click(2, 300);
    const number = server.publish();
    await lookForUpdate(page);
    await expect(notice(page)).toBeVisible({ timeout: 20_000 });
    await expect(release(page)).toHaveCount(0);

    const loads = countLoads(page);
    await page.reload();
    await expect(release(page)).toHaveAttribute('content', String(number), { timeout: 20_000 });
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(notice(page)).toHaveCount(0);
    // La recarga de la persona y la que trae la versión nueva. Ninguna más
    await page.waitForTimeout(3_000);
    expect(loads.total).toBe(2);
    expect(await isWaiting(page)).toBe(false);
  });

  test('quien la tiene abierta sin haber tocado nada pasa sola a la nueva', async ({ context }) => {
    const page = await openApp(context, '/');
    const loads = countLoads(page);
    const number = server.publish();
    await lookForUpdate(page);
    await expect(release(page)).toHaveAttribute('content', String(number), { timeout: 20_000 });
    await expect(notice(page)).toHaveCount(0);
    await page.waitForTimeout(2_000);
    expect(loads.total).toBe(1);
  });

  test('una pestaña con algo a medias no se recarga, ni por otra que se abre ni por otra que actualiza', async ({
    context,
  }) => {
    const busy = await openApp(context, SCREENS.onboarding.path);
    const busyLoads = countLoads(busy);
    const number = server.publish();
    await lookForUpdate(busy);
    await expect(notice(busy)).toBeVisible({ timeout: 20_000 });

    // La que se abre no activa la nueva, porque se la cambiaría también a la otra
    const fresh = await openApp(context, '/');
    await expect(notice(fresh)).toBeVisible({ timeout: 20_000 });
    await expect(release(fresh)).toHaveCount(0);
    expect(await isWaiting(fresh)).toBe(true);

    // Si la persona toca Actualizar, entra ahí. La otra sigue donde estaba, con su aviso
    await fresh.getByRole('button', { name: t.pwa.reload }).click();
    await expect(release(fresh)).toHaveAttribute('content', String(number), { timeout: 20_000 });
    await busy.waitForTimeout(1_000);
    expect(busyLoads.total).toBe(0);
    await expect(notice(busy)).toBeVisible();

    await busy.getByRole('button', { name: t.pwa.reload }).click();
    await expect(release(busy)).toHaveAttribute('content', String(number), { timeout: 20_000 });
  });
});
