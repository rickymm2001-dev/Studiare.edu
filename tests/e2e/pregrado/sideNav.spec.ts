// Pregrado, el menú lateral y la barra del título. En computadora toman el lugar de la barra de arriba en todos los
// perfiles con sesión. El menú se abate y lo recuerda, y los paneles ponen ahí su propio menú. En el teléfono siguen la barra compacta y el dock
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { expectNoSeriousA11yViolations } from '../support/fixtures';
import { isPhone, mainNav, openFromMenu } from '../support/navigation';
import { IDS } from './support/courseWorld';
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
  await page.getByRole('button', { name: /^Cuenta( de .+)?$/ }).focus();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Progreso va en el menú, y el título de la vista en su barra, junto al perfil
  await openFromMenu(page, t.navItems.progress);
  await expect(page).toHaveURL(new RegExp(`${SCREENS.progress.path}$`));
  const bar = page.locator('[data-view-bar]');
  await expect(bar.getByRole('heading', { level: 1, name: t.progress.title })).toBeVisible();
  // Sin pie. Los textos legales se abren desde el perfil
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await bar.getByRole('button', { name: /^Cuenta( de .+)?$/ }).click();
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
  await page.getByRole('button', { name: expand }).click();
  await expect.poll(async () => (await side(page).boundingBox())?.width).toBe(240);
  // El buscador se abre con la diagonal desde cualquier pantalla y lleva a una página o a sus tarjetas
  await page.locator('body').press('/');
  const search = page.getByRole('combobox', { name: shellNavText.search.title });
  await expect(search).toBeFocused();
  await expectNoSeriousA11yViolations(page);
  await search.fill('calendario');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${SCREENS.calendar.path}$`));
  await page.getByRole('button', { name: shellNavText.search.title }).click();
  await search.fill('sepsis');
  await page.getByRole('option', { name: shellNavText.search.cards('sepsis') }).click();
  await expect(page).toHaveURL(new RegExp(`${SCREENS.explore.path}\\?q=sepsis$`));
});

test('la entrada para invitar está a la vista en el menú, y en el teléfono en Cuenta', async ({
  page,
  cloud,
  courses,
}) => {
  // El menú ofrece créditos solo si el servidor los tiene prendidos
  courses.setCredits(0);
  await signIn(page, cloud, courses, STUDENT);
  if (isPhone(page)) {
    await openFromMenu(page, shellNavText.account.inviteRewards);
  } else {
    const entry = side(page).getByRole('link', { name: shellNavText.side.inviteRewards });
    await expect(entry).toBeInViewport();
    await entry.click();
  }
  await expect(page).toHaveURL(new RegExp(`${shellNavText.paths.invite}$`));
});

test('la clase va sin menú y con una salida a Mis cursos', async ({ page, cloud, courses }) => {
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, {
    scope: 'block',
    targetId: IDS.blockA,
    source: 'purchase',
  });
  await page.goto(`/clase/${IDS.lessonMain}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Clase principal de prueba' }),
  ).toBeVisible();
  const exit = page.getByRole('link', {
    name: shellNavText.focus.backTo('Mis cursos'),
  });
  await expect(exit).toBeVisible();
  await expect(side(page)).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: t.nav.label })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await exit.click();
  await expect(page).toHaveURL(/\/mis-cursos$/);
  await expect(mainNav(page)).toBeVisible();
});

test('con el teclado, al elegir una sección del menú el foco pasa al título', async ({
  page,
  cloud,
  courses,
}) => {
  test.skip(isPhone(page), 'El teléfono no lleva menú lateral');
  await signIn(page, cloud, courses, STUDENT);
  for (const [name, path] of [
    [t.navItems.progress, SCREENS.progress.path],
    [shellNavText.nav.study, SCREENS.review.path],
    [t.navItems.calendar, SCREENS.calendar.path],
    ['Mis cursos', '/mis-cursos'],
    [shellNavText.nav.catalog, shellNavText.paths.catalog],
    [t.navItems.home, SCREENS.home.path],
  ] as const) {
    await mainNav(page).getByRole('link', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator('#contenido h1'), name).toBeFocused();
  }
});

test('en una computadora angosta el buscador va solo con su icono y el saludo cabe en un renglón', async ({
  page,
  cloud,
  courses,
}) => {
  test.skip(isPhone(page), 'El teléfono no lleva menú lateral');
  await page.setViewportSize({ width: 1024, height: 768 });
  await signIn(page, cloud, courses, STUDENT);
  const title = page.locator('#contenido h1');
  await expect(title).toBeVisible();
  const search = page.getByRole('button', { name: shellNavText.search.title });
  await expect(search).toBeVisible();
  expect((await search.boundingBox())?.width).toBe(40);
  const lines = await title.evaluate(
    (node) => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight),
  );
  expect(Math.round(lines)).toBe(1);
  // Con lugar vuelve a llevar su texto y su tecla
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(search).toHaveText(`${shellNavText.search.open}${shellNavText.search.key}`);
  expect((await search.boundingBox())?.width).toBeGreaterThan(100);
});

test('el panel de Administración pone su propio menú, con la salida a la app', async ({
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
  // Las secciones del alumno y la entrada para invitar no van a la vez, para no repetir nombres
  await expect(mainNav(page).getByRole('link', { name: 'Mis cursos', exact: true })).toBeHidden();
  await expect(
    side(page).getByRole('link', { name: shellNavText.side.inviteRewards }),
  ).toBeHidden();
  await panel.getByRole('link', { name: panelFrameText.backToApp }).click();
  await expect(page).toHaveURL(new RegExp(`${SCREENS.home.path}$`));
  await expect(mainNav(page).getByRole('link', { name: 'Mis cursos', exact: true })).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('en el teléfono los paneles no llevan la barra del alumno, y el botón Menú regresa a la app', async ({
  page,
  cloud,
  courses,
  adminServers: _servers,
}) => {
  test.skip(!isPhone(page), 'En computadora el menú va a la izquierda');
  await signIn(page, cloud, courses, ADMIN, 'admin');
  const dock = page.locator('[data-phone-dock]');
  await page.goto(SCREENS.home.path);
  await expect(dock).toBeVisible();
  await expect(page.locator('[data-bar-account]')).toBeHidden();
  for (const path of [panelsNav.paths.admin, panelsNav.paths.instructor]) {
    await page.goto(path);
    await expect(page.locator('[data-panel-frame]')).toBeVisible();
    await expect(dock).toBeHidden();
    // La cuenta vivía en esa barra, así que aquí sale arriba
    await expect(
      page.locator('[data-bar-account]').getByRole('button', { name: shellNavText.account.title }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: panelFrameText.menu, exact: true }).click();
    await page.getByRole('dialog').getByRole('link', { name: panelFrameText.backToApp }).click();
    await expect(page).toHaveURL(new RegExp(`${SCREENS.home.path}$`));
    await expect(dock).toBeVisible();
  }
});
