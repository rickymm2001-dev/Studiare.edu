// En el teléfono ninguna de estas pantallas es más ancha que la ventana. Un texto solo para el lector de pantalla, puesto
// fuera de la parte que se recorre de lado, ensanchaba la página y corría el aviso del recorrido
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { tourTexts } from '@/i18n/tour';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { addExampleSubject, IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const WIDTHS = [390, 320] as const;

async function expectNoOverflow(page: Page, where: string) {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, where).toBeLessThanOrEqual(widths.client);
}

test.beforeEach(async ({ page, cloud, courses }, testInfo) => {
  test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
  // Con varios cursos la fila de la tienda se recorre de lado
  addExampleSubject(courses.world);
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, {
    scope: 'block',
    targetId: IDS.blockA,
    source: 'purchase',
  });
});

for (const width of WIDTHS) {
  test(`Inicio, Cursos y Cómo vas caben a ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of [SCREENS.home.path, '/cursos', SCREENS.progress.path]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoOverflow(page, path);
    }
    await page.getByRole('tab', { name: progressStudentText.tabs.load }).click();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    await expectNoOverflow(page, progressStudentText.tabs.load);
  });

  // El enlace va en un solo renglón y sin tope ensanchaba las tarjetas. Aunque la página no se recorra de lado, el marco las
  // corta, así que también se mide cada una
  for (const credits of [null, 80] as const) {
    test(`Invitar cabe a ${String(width)} px ${credits === null ? 'sin' : 'con'} créditos`, async ({
      page,
      courses,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      courses.setCredits(credits);
      await page.goto(referralsLaneText.paths.invite);
      const link = page.getByTestId('invite-link');
      await expect(link).toBeVisible();
      await link.evaluate((node) => {
        node.textContent = `https://studiare.com.mx/i/${'0123456789abcdef'.repeat(8)}`;
      });
      await expectNoOverflow(page, 'Invitar');
      for (const name of [referralsLaneText.invite.copy, referralsLaneText.invite.share]) {
        const box = await page.getByRole('button', { name }).boundingBox();
        expect(box?.x, name).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0), name).toBeLessThanOrEqual(width);
      }
    });
  }

  test(`la tienda cabe a ${String(width)} px con el recorrido abierto`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/ayuda');
    await page.getByRole('button', { name: tourTexts.settings.button }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(tourTexts.chapters.names.basics.name) })
      .click();
    const next = page
      .getByRole('dialog')
      .getByRole('button', { name: tourTexts.next, exact: true });
    await next.click();
    await expect(page).toHaveURL(new RegExp(`${SCREENS.home.path}$`));
    await next.click();
    await expect(page).toHaveURL(/\/cursos$/);
    await expect(next).toBeVisible();
    await expectNoOverflow(page, 'recorrido en la tienda');
    const box = await page.getByRole('dialog').boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
  });
}
