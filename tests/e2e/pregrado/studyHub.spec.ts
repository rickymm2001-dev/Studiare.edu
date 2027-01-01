// Repasar y Mazos en una sola pantalla, con la bandera studyHub prendida como la prendería el dueño, en platform_settings. Sigue
// apagada por omisión, y las demás pruebas revisan las pantallas de siempre. Aquí va lo que hace un alumno de principio a fin, en
// teléfono y en computadora. Cada parada pasa por axe y se mide que no se recorra de lado
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studyHubText as hub } from '@/i18n/lanes/studyHub';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { expectNoOverflow, expectNoSeriousViolations } from './support/checks';
import { expect, setFlags, signIn, STUDENT, test } from './support/fixtures';

const DECK = 'Fisiología de prueba';
const QUESTION = '¿Dónde actúa la hormona de prueba?';
const ANSWER = 'En el túbulo de prueba';

const SESSION_URL = new RegExp(`${shellNavText.paths.reviewSession}$`);
const reviewLink = homeStudentLaneText.study.review;
const form = reviewStudyText.editor;

async function check(page: Page, where: string) {
  await expectNoOverflow(page, where);
  await expectNoSeriousViolations(page, where);
}

const row = (page: Page) => page.getByRole('button', { name: new RegExp(`^${DECK}`) });
/** La hoja del mazo. En computadora va a un lado y en el teléfono sube desde abajo */
const sheet = (page: Page) => page.getByLabel(hub.deck.label(DECK));
const searchBox = (page: Page) => page.getByRole('searchbox', { name: hub.search.label });

/** Crea el mazo desde la pantalla vacía y le escribe su primera tarjeta. Termina en Repasar */
async function createDeckWithCard(page: Page) {
  await page.goto(SCREENS.review.path);
  await page.getByRole('button', { name: hub.today.emptyDeck }).click();
  const name = page.getByLabel(t.decks.nameLabel);
  await expect(name).toBeFocused();
  await name.fill(DECK);
  await page.getByRole('button', { name: hub.drawers.createDeck }).click();
  await sheet(page).getByRole('button', { name: hub.deck.addCard }).click();
  await page.getByLabel(form.question, { exact: true }).fill(QUESTION);
  await page.getByLabel(form.answer, { exact: true }).fill(ANSWER);
  await page.getByRole('button', { name: form.save, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${SCREENS.review.path}$`));
  await expect(row(page)).toContainText(hub.decks.due(1));
}

/** Ve la respuesta y la califica. La pausa que evita el doble toque no cuenta para el teclado, y aquí se toca */
async function rateCard(page: Page) {
  await expect(page.getByText(QUESTION)).toBeVisible();
  await page.getByRole('button', { name: t.review.show }).click();
  await expect(page.getByText(ANSWER)).toBeVisible();
  await expect(async () => {
    await page
      .getByRole('button', { name: new RegExp(`^${t.review.ratings.good}`) })
      .click({ timeout: 1_000 });
    await expect(page.getByText(ANSWER)).toHaveCount(0, { timeout: 1_000 });
  }).toPass();
}

test.describe('Repasar y Mazos en una sola pantalla', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await setFlags(page, cloud, { studyHub: true });
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, { scope: 'tools' });
  });

  test('crea un mazo y su primera tarjeta sin salir de estudiar', async ({ page }) => {
    await page.goto(SCREENS.review.path);
    await expect(page.getByRole('heading', { name: hub.today.emptyTitle })).toBeVisible();
    await check(page, 'Repasar sin tarjetas');
    await page.getByRole('button', { name: hub.today.emptyDeck }).click();
    await page.getByLabel(t.decks.nameLabel).fill(DECK);
    await check(page, 'el cajón de Agregar mazo');
    await page.getByRole('button', { name: hub.drawers.createDeck }).click();
    // La hoja del mazo nuevo se abre sola, con lo único que toca hacer
    await expect(sheet(page)).toBeVisible();
    await check(page, 'la hoja de un mazo vacío');
    await sheet(page).getByRole('button', { name: hub.deck.addCard }).click();
    await expect(page).toHaveURL(new RegExp(`${shellNavText.paths.cardEditor}\\?mazo=`));
    await page.getByLabel(form.question, { exact: true }).fill(QUESTION);
    await page.getByLabel(form.answer, { exact: true }).fill(ANSWER);
    await check(page, 'la tarjeta nueva');
    await page.getByRole('button', { name: form.save, exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`${SCREENS.review.path}$`));
    await expect(page.getByRole('heading', { name: hub.today.title(1) })).toBeVisible();
    await expect(row(page)).toContainText(hub.decks.due(1));
    await check(page, 'Repasar con un mazo');
  });

  test('de Inicio se llega a Repasar, y con algo por repasar directo a la tarjeta', async ({
    page,
  }) => {
    await page.goto(SCREENS.home.path);
    await expect(page.getByText(reviewLink.noCards)).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: reviewLink.start, exact: true }).click();
    await expect(page.getByRole('heading', { name: hub.today.emptyTitle })).toBeVisible();

    await createDeckWithCard(page);
    await page.goto(SCREENS.home.path);
    await page.getByRole('link', { name: `${reviewLink.start} ${reviewLink.count(1)}` }).click();
    await expect(page).toHaveURL(SESSION_URL);
    await expect(page.getByText(QUESTION)).toBeVisible();
    await check(page, 'la sesión de repaso');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${SCREENS.home.path}$`));
  });

  test('repasa un mazo desde su renglón y al volver ya no le toca', async ({ page }) => {
    await createDeckWithCard(page);
    await page.getByRole('button', { name: hub.decks.reviewOf(DECK), exact: true }).click();
    await expect(page).toHaveURL(SESSION_URL);
    await rateCard(page);
    await check(page, 'el cierre de la sesión');
    await page.goto(SCREENS.review.path);
    await expect(row(page)).toBeVisible();
    await expect(row(page)).not.toContainText(hub.decks.due(1));
    await expect(
      page.getByRole('button', { name: hub.decks.reviewOf(DECK), exact: true }),
    ).toHaveCount(0);
    // Contestada con Bien regresa hoy mismo, y no manda a mañana
    await expect(
      page.getByRole('heading', { name: reviewStudyText.returning.waitingTitle(1) }),
    ).toBeVisible();
    await check(page, 'Repasar con lo de hoy hecho');
  });

  test('busca una tarjeta y su mazo en la misma caja, y los abre ahí mismo', async ({ page }) => {
    await createDeckWithCard(page);
    await searchBox(page).fill('hormona');
    const list = page.getByRole('list', { name: hub.search.list });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText(hub.search.cardsFound(1), { exact: true })).toBeVisible();
    await check(page, 'los resultados de la búsqueda');
    await page.keyboard.press('Enter');
    const card = page.getByLabel(hub.card.label, { exact: true });
    await expect(card.getByText(ANSWER)).toBeVisible();
    await check(page, 'la tarjeta encontrada');
    await card.getByRole('button', { name: t.cardSearch.panel.close }).click();
    await expect(card).toHaveCount(0);

    // Sin acentos también encuentra el mazo
    await searchBox(page).fill('fisiologia');
    await page.getByRole('button', { name: hub.search.openDeck(DECK) }).click();
    await expect(sheet(page)).toBeVisible();
    await check(page, 'la hoja del mazo');
  });

  test('la dirección vieja de Mazos y la de Buscar llegan a Repasar, y Atrás no regresa a ellas', async ({
    page,
  }) => {
    await createDeckWithCard(page);
    await page.goto(SCREENS.home.path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.goto(SCREENS.decks.path);
    await expect(page).toHaveURL(new RegExp(`${SCREENS.review.path}$`));
    await expect(row(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${SCREENS.home.path}$`));
    await page.goto(SCREENS.explore.path);
    await expect(page).toHaveURL(new RegExp(`${SCREENS.review.path}\\?buscar=1$`));
    await expect(page.getByRole('list', { name: hub.search.list })).toBeVisible();
  });

  test('Apuntes enseña las mismas pestañas que Repasar, y con ellas se va y se viene', async ({
    page,
  }) => {
    await page.goto(SCREENS.review.path);
    const inHub = page.getByRole('navigation', { name: hub.tabsLabel });
    const names = [t.studyTabs.review, t.navItems.outlines];
    await expect(inHub.getByRole('link')).toHaveText(names);
    await inHub.getByRole('link', { name: t.navItems.outlines }).click();
    await expect(page).toHaveURL(new RegExp(`${SCREENS.outlines.path}$`));
    // En el teléfono las pestañas y el menú de abajo se llaman igual. Estas son las que tienen Repasar
    const inOutlines = page
      .getByRole('main')
      .getByRole('navigation')
      .filter({ has: page.getByRole('link', { name: t.studyTabs.review, exact: true }) });
    await expect(inOutlines.getByRole('link')).toHaveText(names);
    await expect(inOutlines.getByRole('link', { name: t.navItems.outlines })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await check(page, 'Apuntes');
    await inOutlines.getByRole('link', { name: t.studyTabs.review, exact: true }).click();
    await expect(page.getByRole('heading', { name: hub.today.emptyTitle })).toBeVisible();
  });
});
