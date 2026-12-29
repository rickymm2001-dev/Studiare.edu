// Pregrado, el menú lateral y la barra del título. En computadora toman el lugar de la barra de arriba en todos los
// perfiles con sesión. El menú se abate y lo recuerda, y los paneles ponen ahí sus apartados. En el teléfono siguen la barra compacta y el dock
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { expectNoSeriousA11yViolations } from '../support/fixtures';
import { isPhone, mainNav, openFromMenu } from '../support/navigation';
import { ADMIN, expect, signIn, STUDENT, test } from './support/fixtures';

const side = (page: Page) => page.locator('[data-side-nav]');
const { collapse, expand } = shellNavText.side;

test('en computadora no hay barra de arriba y el menú se queda fijo, y en el teléfono sigue el dock', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  if (isPhone(page)) {
    await expect(side(page)).toHaveCount(0);
    await expect(mainNav(page)).toBeVisible();
    return;
  }
  await expect(side(page)).toBeVisible();
  await expect(page.getByRole('banner')).toHaveCount(1);
  const box = await side(page).boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0, width: 240, height: page.viewportSize()?.height });
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  expect((await side(page).boundingBox())?.y).toBeCloseTo(0, 0);
  // Llegar a Cuenta con el teclado no desplaza la página
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.getByRole('button', { name: shellNavText.account.title, exact: true }).focus();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Progreso va en el menú, y el título de la vista en su barra, junto al perfil
  await openFromMenu(page, t.navItems.progress);
  await expect(page).toHaveURL(new RegExp(`${SCREENS.progress.path}$`));
  const bar = page.locator('[data-view-bar]');
  await expect(bar.getByRole('heading', { level: 1, name: t.progress.title })).toBeVisible();
  // Sin pie. Los textos legales se abren desde el perfil
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await bar.getByRole('button', { name: shellNavText.account.title, exact: true }).click();
  await page
    .getByRole('navigation', { name: shellNavText.account.legal })
    .getByRole('link', { name: shellNavText.footer.terms })
    .click();
  await expect(page).toHaveURL(new RegExp(`${SCREENS.terms.path}$`));
});

test('se abate a iconos, lo recuerda al recargar y el buscador sigue a la mano', async ({
  page,
  cloud,
  courses,
}) => {
  test.skip(isPhone(page), 'El teléfono no lleva menú lateral');
  await signIn(page, cloud, courses, STUDENT);
  await page.getByRole('button', { name: collapse }).click();
  await expect.poll(async () => (await side(page).boundingBox())?.width).toBe(72);
  await expectNoSeriousA11yViolations(page);
  await page.reload();
  await expect(side(page)).toBeVisible();
  expect((await side(page).boundingBox())?.width).toBe(72);
  await side(page).getByRole('button', { name: t.nav.search }).click();
  await expect(page).toHaveURL(new RegExp(`${SCREENS.explore.path}$`));
  await page.getByRole('button', { name: expand }).click();
  await side(page).getByRole('searchbox', { name: t.nav.search }).fill('sepsis');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${SCREENS.explore.path}\\?q=sepsis$`));
});

test('el panel de Administración pone sus apartados en el mismo menú', async ({
  page,
  cloud,
  courses,
  adminServers: _servers,
}) => {
  test.skip(isPhone(page), 'El teléfono no lleva menú lateral');
  await signIn(page, cloud, courses, ADMIN, 'admin');
  await page.goto(panelsNav.paths.admin);
  const panel = side(page).getByRole('navigation', { name: boardsText.admin.panelsLabel });
  await expect(panel).toBeVisible();
  await expect(page.locator('aside')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  // Las secciones del alumno siguen ahí
  await openFromMenu(page, 'Mis cursos');
  await expect(page).toHaveURL(/\/mis-cursos$/);
  await expect(panel).toHaveCount(0);
});
