// Pregrado, simulador de parcial (docs/SIMULADOR_DE_PARCIAL.md). Con la bandera prendida, la alumna con el bloque A
// entra desde la pestaña Simulador de Estudio, arma el simulador, contesta sin ver si va bien, entrega con
// confirmación y ve el resultado de ese intento con el desglose por clase y la revisión. Con la bandera apagada no hay
// pestaña y /simulador lleva a Estudio
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { submitAttempt } from './support/attempt';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const text = t.lanes.exam;

test.describe('simulador de parcial con la bandera prendida', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    // La bandera se prende como lo hará Ricardo, en platform_settings del servidor, y además en la copia local
    // desde antes de abrir
    cloud.setFeatureFlags({ partialExam: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ partialExam: true }));
      },
      [FLAGS_KEY],
    );
    // La cuenta nace al entrar, y el acceso se da después
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
  });

  test('arma, contesta y entrega, y ve solo lo que pasó en el intento', async ({
    page,
    courses,
  }) => {
    await page.goto('/repasar');
    await page.getByRole('link', { name: text.tab }).click();
    await expect(page).toHaveURL(/\/simulador$/);
    await expect(page.getByRole('heading', { level: 1, name: text.index.title })).toBeVisible();
    const card = page.getByRole('listitem').filter({ hasText: 'Bloque de prueba A' });
    await expect(card).toContainText(text.index.available(4));
    await card.getByRole('link', { name: text.index.open }).click();
    await expect(page).toHaveURL(new RegExp(`/simulador/${IDS.blockA}$`));
    await expect(page.getByText(text.setup.timeRule(75))).toBeVisible();
    await page.getByRole('button', { name: text.setup.start }).click();

    await expect(page.getByRole('timer')).toBeVisible();
    const [start] = courses.callsTo('rpc', 'start_partial_exam');
    expect(start?.body).toMatchObject({ p_block: IDS.blockA });
    await page.getByRole('radio', { name: /Opción de prueba dos/ }).click();
    await expect(page.getByText(text.result.statusCorrect)).toHaveCount(0);
    await page.getByRole('button', { name: flow.question.flag }).click();
    await submitAttempt(page, 3);

    await expect(page.getByRole('heading', { name: text.result.title })).toBeVisible();
    await expect(page.getByText(text.result.score(1, 4))).toBeVisible();
    await expect(page.getByText(text.result.percent(25))).toBeVisible();
    await expect(page.getByRole('heading', { name: text.result.byLessonTitle })).toBeVisible();
    await expect(
      page.getByText('Explicación de prueba de la pregunta de varias respuestas.'),
    ).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/estimad|probabilidad de aprobar/i);

    // Volver a armar trae el intento en el historial
    await page.getByRole('button', { name: text.result.again }).click();
    await expect(page.getByText(text.history.row(1, 4))).toBeVisible();
  });

  test('Mis cursos lleva al simulador del bloque', async ({ page }) => {
    await page.goto('/mis-cursos');
    await page
      .getByRole('button', { name: myCoursesText.card.moreOptionsFor('Materia de prueba Uno') })
      .click();
    await page.getByRole('menuitem', { name: text.blockLink }).first().click();
    await expect(page).toHaveURL(new RegExp(`/simulador/${IDS.blockA}$`));
  });
});

test.describe('simulador de parcial con la bandera apagada', () => {
  test('no hay pestaña y la dirección lleva a Estudio', async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/repasar');
    await expect(page.getByRole('link', { name: text.tab })).toHaveCount(0);
    await page.goto('/simulador');
    await expect(page).toHaveURL(/\/repasar$/);
    expect(courses.callsTo('rpc', 'partial_exam_blocks')).toHaveLength(0);
  });
});
