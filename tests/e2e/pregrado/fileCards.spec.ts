// Pregrado, tarjetas desde tus archivos (docs/TARJETAS_DESDE_ARCHIVOS.md). Con la bandera prendida, la alumna con el
// bloque A entra desde la pestaña de Estudio, pega un texto, ve el pasaje con su origen y hace una tarjeta a mano con
// la frase literal como cita. Sin el alcance ai ve el candado de la IA con la invitación a los planes, y nada viaja a
// la IA. Con la bandera apagada no hay pestaña y la dirección lleva a Repasar
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const text = t.lanes.fileCards;

const MATERIAL =
  'La glucólisis ocurre en el citosol de la célula y transforma una molécula de glucosa en dos de piruvato.\n\n' +
  'En su fase de pago produce cuatro moléculas de ATP y dos de NADH por cada glucosa.';

const QUOTE = 'produce cuatro moléculas de ATP y dos de NADH';

test.describe('tarjetas desde tus archivos con la bandera prendida', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    // La bandera se prende como lo hará Ricardo, en platform_settings del servidor, y además en la copia local
    // desde antes de abrir
    cloud.setFeatureFlags({ fileCards: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ fileCards: true }));
      },
      [FLAGS_KEY],
    );
    await signIn(page, cloud, courses, STUDENT);
    // Con un curso activo se abren las herramientas, como en Repasar. Sin el alcance ai
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
  });

  test('pega un texto y guarda una tarjeta a mano con la frase literal', async ({ page }) => {
    await page.goto('/repasar');
    await page.getByRole('link', { name: text.tab, exact: true }).click();
    await expect(page).toHaveURL(/\/tarjetas-de-archivos$/);
    await expect(page.getByRole('heading', { level: 1, name: text.title })).toBeVisible();

    await page.getByText(text.source.pasteOpen, { exact: true }).click();
    await page.getByLabel(text.source.pasteLabel, { exact: true }).fill(MATERIAL);
    await page.getByRole('button', { name: text.source.usePasted, exact: true }).click();
    await expect(
      page.getByRole('heading', { name: text.passages.title, exact: true }),
    ).toBeVisible();
    const origin = text.passages.origin.paragraph(1, 2);
    await expect(page.getByText(origin, { exact: true })).toBeVisible();
    await expect(page.getByLabel(text.deck.label, { exact: true })).toHaveValue(
      text.source.pastedTitle,
    );

    await page
      .getByRole('button', { name: text.passages.makeCardFor(origin), exact: true })
      .click();
    const form = page.getByRole('form', { name: text.manual.title, exact: true });
    await form.getByLabel(text.manual.quoteLabel, { exact: true }).fill(QUOTE);
    await form
      .getByLabel(text.manual.front, { exact: true })
      .fill('¿Cuánto ATP produce la fase de pago?');
    await form
      .getByLabel(text.manual.back, { exact: true })
      .fill('Cuatro ATP y dos NADH por glucosa');
    await form.getByRole('button', { name: text.manual.save, exact: true }).click();

    await expect(page.getByText(text.manual.saved(text.source.pastedTitle))).toBeVisible();
    await expect(page.getByText(text.manual.savedCount(1))).toBeVisible();

    // Una frase inventada no se guarda
    await page
      .getByRole('button', { name: text.passages.makeCardFor(origin), exact: true })
      .click();
    await form
      .getByLabel(text.manual.quoteLabel, { exact: true })
      .fill('La glucólisis ocurre en la mitocondria');
    await form.getByLabel(text.manual.front, { exact: true }).fill('Frente');
    await form.getByLabel(text.manual.back, { exact: true }).fill('Reverso');
    await form.getByRole('button', { name: text.manual.save, exact: true }).click();
    await expect(form.getByRole('alert')).toHaveText(text.manual.quoteNotLiteral);
  });

  test('sin el alcance ai ve el candado de la IA y no se manda nada', async ({ page }) => {
    const aiCalls: string[] = [];
    page.on('request', (request) => {
      // Solo las llamadas a un motor, que van por POST. La revisión de salud de la IA es un GET y no lleva texto
      if (request.method() === 'POST' && request.url().includes('/ai-proxy')) {
        aiCalls.push(request.url());
      }
    });
    await page.goto(text.paths.index);
    await page.getByText(text.source.pasteOpen, { exact: true }).click();
    await page.getByLabel(text.source.pasteLabel, { exact: true }).fill(MATERIAL);
    await page.getByRole('button', { name: text.source.usePasted, exact: true }).click();
    await expect(
      page.getByRole('heading', { name: text.ai.locked.title, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: text.ai.locked.cta, exact: true })).toHaveAttribute(
      'href',
      '/cursos',
    );
    await expect(page.getByRole('button', { name: text.ai.propose, exact: true })).toHaveCount(0);
    expect(aiCalls).toEqual([]);
  });
});

test.describe('tarjetas desde tus archivos con la bandera apagada', () => {
  test('no hay pestaña y la dirección lleva a Repasar', async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/repasar');
    await expect(page.getByRole('link', { name: text.tab, exact: true })).toHaveCount(0);
    await page.goto(text.paths.index);
    await expect(page).toHaveURL(/\/repasar$/);
  });
});
