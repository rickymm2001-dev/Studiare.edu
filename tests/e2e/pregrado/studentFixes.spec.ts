// Lo que encontró la auditoría con alumnos simulados y que solo se puede medir en un navegador. Escribir apuntes con el
// teclado abierto, los botones de la clase en un renglón, el orden de Inicio en el teléfono, el paso del botón Repasar a la
// primera tarjeta, el enlace a las fallas de un cuestionario, y lo que se queda fijo en la tienda, el carrito y el recorrido
import type { Page } from '@playwright/test';
import { SCREENS } from '@/app/screens';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { assessmentText } from '@/i18n/lanes/assessment';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { tourTexts } from '@/i18n/tour';
import { FAKE_SUPABASE_URL } from '../support/fakeSupabaseConfig';
import { submitAttempt } from './support/attempt';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { expect, setFlags, signIn, STUDENT, test } from './support/fixtures';
import { installStudentDatesServer } from './support/studentDatesServer';

const SHOTS = process.env.AUDIT_SHOTS;
const editorText = t.outlines.editor;
const quiz = t.lanes.content.quiz;
const LIVE = 'https://meet.example/en-vivo';

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, scale: 'css' });
}

/** Los renglones del apunte que se leen completos, y si el del cursor es uno de ellos */
async function readableLines(page: Page) {
  return page.evaluate((toolbarName) => {
    const bar = document.querySelector(`[role="toolbar"][aria-label="${toolbarName}"]`);
    const nav = document.querySelector('#menu-principal')?.getBoundingClientRect();
    // El pie de los apuntes, con Tarjeta, Duda y Minuto, va fijo arriba del menú. Acostado se va con la página
    const foot = document.querySelector('.lesson-notes__feedback')?.parentElement;
    const footTop =
      foot && getComputedStyle(foot).position === 'sticky'
        ? foot.getBoundingClientRect().top
        : Infinity;
    const video = document.querySelector('[data-lesson-video]')?.getBoundingClientRect();
    const top = Math.max(bar?.getBoundingClientRect().bottom ?? 0, video?.bottom ?? 0);
    const bottom = Math.min(
      window.innerHeight,
      footTop,
      nav && nav.height > 0 ? nav.top : Infinity,
    );
    const range = window.getSelection()?.getRangeAt(0);
    const line = range?.startContainer.parentElement?.closest('p, li, div') ?? null;
    // La barra de arriba de la página es la que pone el logo. La del editor va completa debajo de ella
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const button = bar?.querySelector('button')?.getBoundingClientRect().top ?? 0;
    const lines = [...document.querySelectorAll<HTMLElement>('[role="textbox"] p')];
    const seen = lines.filter((one) => {
      const box = one.getBoundingClientRect();
      return box.height > 0 && box.top >= top - 1 && box.bottom <= bottom + 1;
    });
    return {
      count: seen.length,
      caret: seen.some((one) => one === line || line?.contains(one)),
      barClear: button >= header - 1,
    };
  }, editorText.toolbar);
}

async function openLesson(page: Page) {
  await page.goto(`/clase/${IDS.lessonMain}`);
  await page.getByRole('button', { name: lessonStudyPanelText.view.outline, exact: true }).click();
  const editor = page.getByRole('textbox', { name: editorText.label });
  await expect(editor).toBeVisible();
  return editor;
}

async function writeLines(page: Page, count: number) {
  for (let index = 1; index <= count; index += 1) {
    await page.keyboard.type(`Renglón ${String(index)} de prueba`);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('Aquí voy');
}

test.describe('apuntes de la clase en el teléfono', () => {
  test.beforeEach(async ({ page, cloud, courses }, testInfo) => {
    test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
  });

  test('con el teclado abierto se ve el renglón que escribes y al menos tres más', async ({
    page,
  }) => {
    const editor = await openLesson(page);
    await editor.click();
    // El teclado abierto deja unos 500 px a la vista
    await page.setViewportSize({ width: 390, height: 500 });
    await writeLines(page, 12);
    await shot(page, 'apuntes-390x500');
    await expect.poll(async () => (await readableLines(page)).caret).toBe(true);
    const reading = await readableLines(page);
    expect(reading.count).toBeGreaterThanOrEqual(4);
    expect(reading.barClear).toBe(true);
    // Subir por el texto tampoco deja el cursor detrás de la barra del editor
    for (let step = 0; step < 9; step += 1) await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await readableLines(page)).caret).toBe(true);
    // Al cerrar el teclado el video vuelve a quedarse fijo
    await page.setViewportSize({ width: 390, height: 844 });
    await editor.blur();
    await expect
      .poll(() =>
        page.locator('[data-lesson-video]').evaluate((video) => getComputedStyle(video).position),
      )
      .toBe('sticky');
  });

  test('acostado y con la letra muy grande también se puede escribir', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    const editor = await openLesson(page);
    await page.evaluate(() => {
      document.documentElement.dataset.size = 'xl';
    });
    await editor.click();
    await writeLines(page, 8);
    await shot(page, 'apuntes-640x400-xl');
    await expect.poll(async () => (await readableLines(page)).caret).toBe(true);
    expect((await readableLines(page)).count).toBeGreaterThanOrEqual(2);
  });

  for (const width of [390, 360]) {
    test(`a ${String(width)} px las herramientas del esquema y la barra de abajo van en un renglón cada una`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openLesson(page);
      const toolbar = page.getByRole('toolbar', { name: editorText.toolbar });
      const foot = page.locator('.lesson-notes__feedback').locator('..');
      await expect(
        foot.getByRole('button', { name: lessonLaneText.notes.saveDoubt }),
      ).toBeVisible();
      await expect(foot.getByText(editorText.card, { exact: true })).toBeVisible();
      const rows = (root: ReturnType<Page['locator']>, pick: string) =>
        root.evaluate((element, selector) => {
          const middles = [...element.querySelectorAll(selector)]
            .map((one) => one.getBoundingClientRect())
            .filter((box) => box.height > 0)
            .map((box) => box.top + box.height / 2);
          return Math.max(...middles) - Math.min(...middles);
        }, pick);
      expect(await rows(toolbar, 'button')).toBeLessThan(8);
      expect(await rows(foot, 'button')).toBeLessThan(8);
      await page.getByRole('button', { name: lessonLaneText.seenMark.mark }).click();
      await expect(
        page.getByRole('button', { name: lessonLaneText.seenMark.unmark }),
      ).toBeVisible();
      // Con la clase ya marcada sale además el botón de lo que sigue, y todo cabe en el mismo renglón
      const mark = page.getByRole('button', { name: lessonLaneText.seenMark.unmark });
      const next = page.getByRole('link', { name: lessonLaneText.afterUnit.review });
      const back = page.getByRole('link', { name: /^Clase anterior/ });
      const middles = await Promise.all(
        [back, mark, next].map(async (one) => {
          const box = await one.boundingBox();
          return box ? box.y + box.height / 2 : NaN;
        }),
      );
      expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(8);
      await shot(page, `clase-${String(width)}`);
      const widths = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    });
  }
});

test.describe('de Inicio a la primera tarjeta', () => {
  test('Repasar abre la sesión de una vez, y Atrás regresa a Inicio', async ({
    page,
    cloud,
    courses,
  }) => {
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, { scope: 'tools' });
    await page.goto('/mazos');
    await page.getByLabel(t.decks.nameLabel).fill('Mazo de prueba');
    await page.getByRole('button', { name: t.decks.createButton }).click();
    const form = reviewStudyText.editor;
    await page.getByLabel(form.question, { exact: true }).fill('Pregunta de prueba');
    await page.getByLabel(form.answer, { exact: true }).fill('Respuesta de prueba');
    await page.getByRole('button', { name: form.save, exact: true }).click();
    await expect(page).toHaveURL(/\/repasar$/);

    await page.goto(SCREENS.home.path);
    await page.getByRole('link', { name: 'Repasar 1 tarjeta' }).click();
    await expect(page).toHaveURL(new RegExp(`${shellNavText.paths.reviewSession}$`));
    await expect(page.getByText('Pregunta de prueba')).toBeVisible();

    // Cerrar el menú de la tarjeta deja el teclado listo para mostrar la respuesta
    await page.getByRole('button', { name: reviewStudyText.session.more }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(page.getByText('Respuesta de prueba')).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('link', { name: 'Repasar 1 tarjeta' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(SCREENS.home.path);
  });
});

test('Repasar las de la clase las practica en el panel, sin salir de la clase', async ({
  page,
  cloud,
  courses,
}) => {
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'purchase' });
  await openLesson(page);
  await page.getByRole('tab', { name: lessonLaneText.tabs.cards }).click();
  const quick = page.getByRole('form', { name: lessonLaneText.cards.quickTitle });
  await quick.getByLabel(t.decks.editor.front, { exact: true }).fill('Pregunta de la clase');
  await quick.getByLabel(t.decks.editor.back, { exact: true }).fill('Respuesta de la clase');
  await quick.getByRole('button', { name: lessonLaneText.cards.save }).click();
  await page.getByRole('button', { name: lessonLaneText.cards.review }).click();
  const practice = page.getByRole('region', { name: lessonStudyPanelText.practice.title });
  await expect(practice.getByText('Pregunta de la clase')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/clase/${IDS.lessonMain}`);
  await practice.getByRole('button', { name: lessonStudyPanelText.practice.close }).click();
  await expect(page.getByRole('tab', { name: lessonLaneText.tabs.cards })).toBeVisible();
});

test.describe('Inicio con sesión en vivo', () => {
  /** La sesión semanal, el día de la semana que se pida */
  async function withLive(page: Page, daysFromToday: number) {
    const day = addDays(studyDayOf(new Date(), 'America/Merida'), daysFromToday);
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_course_support*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            subject_id: IDS.subjectOne,
            subject_slug: 'materia-uno',
            subject_title: 'Materia de prueba Uno',
            instructor_name: 'Instructora de prueba',
            instructor_credential: null,
            coverage_pct: 100,
            live_threshold_pct: 50,
            tier: 'group',
            whatsapp_e164: '+520000000000',
            reply_hours_min: 4,
            reply_hours_max: 6,
            service_hours: null,
            live_url: LIVE,
            live_weekday: weekday,
            live_time: '20:00',
            live_minutes: 60,
            group_max: 8,
            group_id: null,
            group_name: null,
            group_code: null,
            group_live_url: null,
            group_live_weekday: null,
            group_live_time: null,
            group_live_minutes: null,
            group_members: null,
            group_is_mine: false,
          },
        ]),
      }),
    );
    await page.goto(SCREENS.home.path);
  }

  for (const [when, days, first] of [
    ['mañana', 1, true],
    ['en tres días', 3, false],
  ] as const) {
    test(`si es ${when} ${first ? 'va' : 'no va'} antes de Sigue donde te quedaste en el teléfono`, async ({
      page,
      cloud,
      courses,
    }, testInfo) => {
      cloud.setFeatureFlags({ courseSupport: true });
      await signIn(page, cloud, courses, STUDENT);
      courses.grantAccess(STUDENT.email, {
        scope: 'subject',
        targetId: IDS.subjectOne,
        source: 'purchase',
      });
      await withLive(page, days);
      const live = page.locator(`a[href="${LIVE}"]`).first();
      await expect(live).toBeVisible();
      const lesson = page.getByRole('link', { name: /(Empezar|Continuar) clase/ });
      await expect(lesson).toBeVisible();
      const tops = async () =>
        [await live.boundingBox(), await lesson.boundingBox()].map((box) => box?.y ?? NaN);
      const [liveTop = NaN, lessonTop = NaN] = await tops();
      const day = await page
        .getByRole('region', { name: homeStudentLaneText.today.label })
        .boundingBox();
      await shot(page, `inicio-vivo-${String(days)}-${testInfo.project.name}`);
      // En computadora el orden es el de siempre
      const raised = first && testInfo.project.name === 'pregrado-mobile';
      expect(liveTop < lessonTop).toBe(raised);
      expect(day?.y ?? NaN).toBeLessThan(Math.min(liveTop, lessonTop));
    });
  }
});

test('el parcial cercano va junto a la fecha de hoy, cabe a 320 px y lleva al Calendario', async ({
  page,
  context,
  cloud,
  courses,
}, testInfo) => {
  await installContentServer(context, courses);
  const dates = await installStudentDatesServer(context, cloud, courses, [STUDENT.email]);
  await setFlags(page, cloud, { studentDates: true });
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
  dates.dates.push({
    id: '00000099-0000-4000-8000-000000000001',
    email: STUDENT.email,
    subjectId: IDS.subjectOne,
    kind: 'partial',
    day: addDays(studyDayOf(new Date(), 'America/Merida'), 4),
    note: '',
    isPrivate: false,
  });
  const phone = testInfo.project.name === 'pregrado-mobile';
  if (phone) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(SCREENS.home.path);
  const day = page.getByRole('region', { name: homeStudentLaneText.today.label });
  const card = page.getByRole('region', { name: /^Parcial de Materia de prueba Uno$/ });
  const button = day.getByRole('link', { name: homeStudentLaneText.today.examCta });
  // En computadora el parcial es la tarjeta del siguiente evento, así que junto a la fecha no se repite
  if (!phone) {
    await expect(card).toBeVisible();
    await expect(button).toBeHidden();
    return;
  }
  await expect(day.getByText(/para tu parcial de Materia de prueba Uno/)).toBeVisible();
  await expect(card).toBeHidden();
  await shot(page, 'inicio-parcial-320');
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  await button.click();
  await expect(page).toHaveURL(/\/calendario$/);
});

test('el resultado del cuestionario lleva en el teléfono a la primera falla', async ({
  page,
  cloud,
  courses,
}, testInfo) => {
  await signIn(page, cloud, courses, STUDENT);
  courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'purchase' });
  await page.goto(`/cuestionario/${IDS.quiz}?clase=${IDS.lessonMain}`);
  await page.getByRole('button', { name: quiz.intro.start }).click();
  await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
  await submitAttempt(page, 3);
  await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
  const link = page.getByRole('button', { name: assessmentText.review.seeMistakes(3) });
  if (testInfo.project.name !== 'pregrado-mobile') {
    await expect(link).toBeHidden();
    return;
  }
  await shot(page, 'resultado');
  await link.click();
  const focused = page.locator('summary:focus');
  await expect(focused).toHaveCount(1);
  // La primera salió bien, así que llega a la segunda, debajo de la barra de arriba y a la vista
  await expect(focused).toContainText(quiz.questionNumber(2));
  await expect(focused).toBeInViewport();
  await shot(page, 'resultado-falla');
});

test.describe('lo que se queda fijo en el teléfono', () => {
  const XL = () => {
    document.documentElement.dataset.size = 'xl';
  };
  const rect = (page: Page, selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top, bottom };
    });

  test.beforeEach(async ({ page, cloud, courses }, testInfo) => {
    test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
    await setFlags(page, cloud, {
      courseCart: true,
      courseStripeHosted: true,
      courseMercadoPago: true,
      courseWallets: true,
    });
    await signIn(page, cloud, courses, STUDENT);
  });

  async function addUnit(page: Page) {
    await page.goto('/cursos/materia-uno?unidad=bloque-a');
    await page
      .getByRole('button', {
        name: courseDetailLaneText.units.addUnitLabel('Bloque de prueba A'),
      })
      .click();
    await expect(page.getByText(courseDetailLaneText.units.inCart).first()).toBeVisible();
  }

  test('en el carrito las tres formas de pago y el botón se ven juntos, y con letra muy grande el botón va debajo', async ({
    page,
  }) => {
    await addUnit(page);
    await page.goto('/carrito');
    const pay = page.getByRole('button', { name: t.lanes.cart.pay.submit });
    await expect(pay).toBeEnabled();
    const radios = page.getByRole('radio');
    await expect(radios).toHaveCount(3);
    await shot(page, 'carrito-390');
    const places = async () => {
      const boxes = await Promise.all((await radios.all()).map((radio) => radio.boundingBox()));
      const button = await pay.boundingBox();
      return {
        methodsEnd: Math.max(...boxes.map((box) => (box?.y ?? 0) + (box?.height ?? 0))),
        payTop: button?.y ?? 0,
        payEnd: (button?.y ?? 0) + (button?.height ?? 0),
      };
    };
    const first = await places();
    expect(first.methodsEnd).toBeLessThanOrEqual(first.payTop);
    expect(first.payEnd).toBeLessThanOrEqual((await rect(page, '#menu-principal')).top);
    // Con letra muy grande ya no caben. El botón va debajo de ellas y nunca encima
    await page.evaluate(XL);
    const large = await places();
    expect(large.methodsEnd).toBeGreaterThan(first.methodsEnd);
    expect(large.methodsEnd).toBeLessThanOrEqual(large.payTop);
  });

  test('acostado y con letra muy grande la barra del total no tapa la ficha, y el pago queda en su caja', async ({
    page,
  }) => {
    await addUnit(page);
    const bar = page.locator('[data-course-cart-bar]');
    await expect(bar).toBeVisible();
    await page.setViewportSize({ width: 640, height: 400 });
    await page.evaluate(XL);
    await shot(page, 'ficha-640x400-xl');
    await expect(bar).toBeHidden();
    const free =
      (await rect(page, '#menu-principal')).top - (await rect(page, 'header >> nth=0')).bottom;
    expect(free).toBeGreaterThan(220);
    await expect(
      page.locator('[data-course-cart]').getByRole('link', { name: courseDetailLaneText.cart.pay }),
    ).toBeVisible();
  });

  test('en el recorrido los botones se ven sin bajar, acostado y con letra muy grande', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    await page.goto('/ayuda');
    const opener = page.getByRole('button', { name: tourTexts.settings.button });
    await opener.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.evaluate(XL);
    const inside = async (name: string) => {
      const box = await dialog.getByRole('button', { name, exact: true }).boundingBox();
      const frame = await dialog.boundingBox();
      expect(box?.y ?? -1, name).toBeGreaterThanOrEqual(frame?.y ?? 0);
      expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(
        (frame?.y ?? 0) + (frame?.height ?? 0),
      );
      expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(400);
    };
    await shot(page, 'recorrido-lista-640x400-xl');
    await inside(tourTexts.chapters.start);
    // Salir devuelve el foco al botón que lo abrió, que sigue en pantalla
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await opener.click();
    for (const chapter of ['lesson', 'basics'] as const) {
      await dialog
        .getByRole('button', { name: new RegExp(tourTexts.chapters.names[chapter].name) })
        .click();
      await expect(dialog.getByRole('button', { name: tourTexts.next, exact: true })).toBeVisible();
      await shot(page, `recorrido-${chapter}-640x400-xl`);
      await inside(tourTexts.next);
      await inside(tourTexts.chapters.skipChapter);
      if (chapter === 'basics') break;
      await page.keyboard.press('Escape');
      await expect(opener).toBeFocused();
      await opener.click();
    }
  });
});
