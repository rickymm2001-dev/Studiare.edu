// El teléfono de lado, o una ventana ampliada con la letra Muy grande. Con poca altura las barras fijas se comían más de
// un tercio de la pantalla. Ahí la de arriba se va con la página y la de abajo se aprieta. En la clase, el video suelto pasa
// por debajo de la barra de arriba y no le tapa sus botones
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { installContentServer, type ContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test as base } from './support/fixtures';
import { installVideoServer, type VideoServer } from './support/videoServer';

const test = base.extend<{ content: ContentServer; bunny: VideoServer }>({
  content: async ({ context, courses }, use) => {
    await use(await installContentServer(context, courses));
  },
  bunny: async ({ context, courses, content }, use) => {
    await use(await installVideoServer(context, courses, content));
  },
});

const classPath = `/clase/${IDS.lessonMain}`;
const bar = (page: Page) => page.locator('[data-phone-bar]');
const dock = (page: Page) => page.locator('[data-phone-dock]');

async function scrollTo(page: Page, top: number) {
  await page.evaluate((y) => {
    window.scrollTo({ top: y, behavior: 'instant' });
  }, top);
}

test.beforeEach(async ({ page, cloud, courses }, testInfo) => {
  test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, {
    scope: 'block',
    targetId: IDS.blockA,
    source: 'purchase',
  });
});

test('con poca altura y la letra Muy grande, la barra de arriba se va con la página y la de abajo se aprieta', async ({
  page,
  bunny: _bunny,
}) => {
  await page.setViewportSize({ width: 640, height: 400 });
  for (const path of [SCREENS.home.path, SCREENS.review.path]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      document.documentElement.dataset.size = 'xl';
    });
    // Arriba de todo la barra sigue ahí
    await expect(bar(page)).toBeInViewport();
    await scrollTo(page, 200);
    await expect(bar(page), path).not.toBeInViewport();
    const box = await dock(page).boundingBox();
    expect(box?.height ?? 400, path).toBeLessThanOrEqual(400 * 0.16);
    // Apretada, cada botón sigue midiendo lo que pide un dedo
    for (const link of await dock(page).getByRole('link').all()) {
      expect((await link.boundingBox())?.height ?? 0, path).toBeGreaterThanOrEqual(44);
    }
  }
  // Con altura de sobra las dos vuelven a quedarse fijas
  await page.setViewportSize({ width: 640, height: 700 });
  await scrollTo(page, 200);
  await expect(bar(page)).toBeInViewport();
});

for (const height of [480, 844]) {
  test(`en la clase a ${String(height)} px de alto nada le tapa sus botones a la barra de arriba`, async ({
    page,
    bunny: _bunny,
  }) => {
    await page.setViewportSize({ width: 390, height });
    await page.goto(classPath);
    await expect(
      page.getByRole('region', { name: t.lanes.content.video.regionLabel }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    for (let top = 0; top <= 360; top += 24) {
      await scrollTo(page, top);
      const covered = await bar(page).evaluate((header) =>
        [...header.querySelectorAll('a, button')].flatMap((control) => {
          const box = control.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) return [];
          const on = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return on !== null && header.contains(on) ? [] : [control.getAttribute('aria-label')];
        }),
      );
      expect(covered, `a ${String(top)} px`).toEqual([]);
    }
  });
}
