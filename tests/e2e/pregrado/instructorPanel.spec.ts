// Pregrado, el panel del instructor con su menú y la página de un curso, con la clase que se abre ahí mismo.
// El servidor simulado guarda lo que se crea, así que cada paso se comprueba en pantalla y en lo que recibió
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { installContentServer, type ContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { chooseSection } from './support/panelMenu';
import { expect, INSTRUCTOR, setFlags, signIn, test as base } from './support/fixtures';

const test = base.extend<{ content: ContentServer }>({
  content: [
    // Pide courses para instalarse después del servidor de cursos y atender antes que él
    async ({ context, courses }, use) => {
      await use(await installContentServer(context, courses));
    },
    { auto: true },
  ],
});

const text = t.lanes.panels.instructor;
const board = boardsText.instructor;
const coursePath = text.subjectPath(IDS.subjectOne);

test.describe('panel del instructor', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
  });

  test('abre en Resumen con sus cursos, y alumnos y ventas se abren desde el menú', async ({
    page,
  }) => {
    await page.goto(panelsNav.paths.instructor);
    await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
    // Con menos de cinco alumnos la gráfica dice qué falta, y los productos sí se ven
    const activity = panelHomeText.instructor.activity;
    await expect(page.getByText(activity.calibrating(5))).toBeVisible();
    await page.getByRole('button', { name: activity.orders }).click();
    await expect(page.getByRole('img', { name: new RegExp(`^${activity.title}`) })).toBeVisible();
    await chooseSection(page, board.panelsLabel, board.sections.students.title);
    await expect(page).toHaveURL(/\/instructor\/alumnos$/);
    await expect(page.getByText('Alumna Prueba').first()).toBeVisible();
    await chooseSection(page, board.panelsLabel, board.sections.sales.title);
    await expect(page).toHaveURL(/\/instructor\/ventas$/);
    await expect(
      page.getByRole('heading', { level: 1, name: board.sections.sales.title }),
    ).toBeVisible();
  });

  test('con algo escrito en Citas, cambiar de pestaña pregunta antes de perderlo', async ({
    page,
    cloud,
  }) => {
    await setFlags(page, cloud, {
      courseBooking: true,
      instructorProfiles: true,
      courseSupport: true,
    });
    await page.goto(`${panelsNav.paths.instructor}/perfil?tab=citas`);
    const field = page.getByLabel(text.booking.urlLabel);
    await field.fill('https://citas.prueba/yo');
    const support = page.getByRole('tab', { name: board.tabs.support });
    await support.click();
    const alert = page.getByRole('alertdialog');
    await alert.getByRole('button', { name: text.unsaved.stay }).click();
    await expect(alert).toHaveCount(0);
    await expect(page).toHaveURL(/\?tab=citas$/);
    await expect(field).toHaveValue('https://citas.prueba/yo');
    await support.click();
    await alert.getByRole('button', { name: text.unsaved.leave }).click();
    await expect(page).toHaveURL(/\?tab=seguimiento$/);
    await expect(support).toHaveAttribute('aria-selected', 'true');
  });

  test('de cero a un curso con su unidad, su clase y su cuestionario', async ({
    page,
    content,
  }) => {
    await page.goto(panelsNav.paths.instructorCourses);
    // Ya tiene cursos, así que el formulario espera detrás de su botón
    await page.getByRole('button', { name: text.subjects.newButton }).click();
    await page.getByRole('textbox', { name: text.subjects.createTitle }).fill('Curso de prueba');
    await page.getByRole('button', { name: text.subjects.createButton }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Curso de prueba' })).toBeVisible();

    await page.getByRole('textbox', { name: text.subject.newBlockTitle }).fill('Unidad de prueba');
    await page.getByRole('button', { name: text.subject.newBlockButton }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'Unidad de prueba' })).toBeVisible();

    await page
      .getByRole('textbox', { name: text.subject.newLessonLabel('Unidad de prueba') })
      .fill('Clase de prueba');
    await page.getByRole('button', { name: text.subject.newLessonButton }).click();
    // La clase se abre en su pantalla, y su cuestionario en la suya
    await page
      .getByRole('region', { name: text.subject.structureTitle })
      .getByRole('link', { name: /^Clase de prueba/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Clase de prueba' })).toBeVisible();
    await expect(page.getByText(text.lesson.videoEmpty)).toBeVisible();
    await page.getByRole('tab', { name: text.lessonScreen.tabs.quizzes }).click();
    await page
      .getByRole('textbox', { name: text.quizzes.createTitle })
      .fill('Cuestionario nuevo de prueba');
    await page.getByRole('button', { name: text.quizzes.createButton }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cuestionario nuevo de prueba' }),
    ).toBeVisible();
    expect(content.callsTo('instr_create_quiz')[0]?.args).toMatchObject({ p_scope: 'lesson' });
  });

  test('la clase se abre por su dirección, también por la que tenía antes', async ({ page }) => {
    const lessonPath = `${coursePath}/clases/${IDS.lessonMain}`;
    for (const address of [lessonPath, `${coursePath}#clase-${IDS.lessonMain}`]) {
      await page.goto(address);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Clase principal de prueba' }),
      ).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${lessonPath}$`));
      await expect(page.getByRole('list', { name: text.lesson.filesListLabel })).toBeVisible();
    }
  });

  test('esconde una clase desde su renglón', async ({ page, courses }) => {
    await page.goto(coursePath);
    await page
      .getByRole('button', { name: text.subject.lessonMenuFor('Clase principal de prueba') })
      .click();
    await page.getByRole('menuitem', { name: text.hide, exact: true }).click();
    // Esconder una clase publicada pregunta antes, porque la saca de la vitrina
    await expect(page.getByText(text.hideLessonConfirmTitle)).toBeVisible();
    await page.getByRole('button', { name: text.hideConfirm, exact: true }).click();
    await expect(page.getByText(text.statusSaid.lesson.hidden)).toBeVisible();
    expect(courses.world.lessons.find((row) => row.id === IDS.lessonMain)?.status).toBe('hidden');
  });
});
