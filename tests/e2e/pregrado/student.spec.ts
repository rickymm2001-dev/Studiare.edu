// Pregrado, alumna con sesión simulada y un acceso. Mis cursos con avance y vencimiento, la clase con el reproductor
// simulado y su archivo, un cuestionario completo, la solicitud de devolución y la pantalla de Invitar. El servidor
// simulado decide quién tiene acceso, y la prueba solo le da o le quita accesos como lo haría una compra o el admin
import { t } from '@/i18n/es-MX';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { nextQuestion, openSummary, submitAttempt } from './support/attempt';
import { IDS } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const my = t.lanes.content.myCourses;
const lesson = t.lanes.content.lesson;
const quiz = t.lanes.content.quiz;
const refunds = t.lanes.commerce.refunds;
const purchases = t.lanes.commerce.myPurchases;
const { invite, credits } = t.lanes.referrals;
const home = t.lanes.homeStudent;

const DAY = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString();

test.describe('Mis cursos', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('sin compras invita a la tienda', async ({ page }) => {
    await page.goto('/mis-cursos');
    await expect(page.getByText(my.emptyTitle)).toBeVisible();
    await page.getByRole('link', { name: my.goToStore }).click();
    await expect(page).toHaveURL(/\/cursos$/);
  });

  test('con un bloque muestra el avance de cada clase y hasta cuándo la tiene', async ({
    page,
    courses,
  }) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    // Medio video visto de la clase principal. La duración la pone el servidor
    const duration = courses.world.lessons.find(
      (row) => row.id === IDS.lessonMain,
    )?.durationSeconds;
    expect(duration).toBeTruthy();
    courses.setWatched(STUDENT.email, IDS.lessonMain, (duration ?? 0) / 2);

    await page.goto('/mis-cursos');
    await expect(page.getByRole('heading', { level: 1, name: my.title })).toBeVisible();
    await expect(page.getByRole('region', { name: my.subjectsRegion })).toContainText(
      'Materia de prueba Uno',
    );
    // Lámina 10. El curso dice cuántas clases tiene y hasta cuándo, con su anillo de avance y la lista de clases
    await expect(page.getByText(/Tienes acceso a 2 de 3 clases\. Vence el /)).toBeVisible();
    // Tiene una unidad, así que el avance se mide sobre lo comprado. Media clase de las dos suyas es el 25 %
    await expect(
      page.getByRole('img', { name: my.ringLabelOwned('Materia de prueba Uno', 25) }),
    ).toBeVisible();
    await expect(page.getByText(my.ringBottomOwned, { exact: true })).toBeVisible();
    const lessons = page.getByRole('region', { name: myCoursesText.lessons.title });
    await expect(lessons.getByRole('link', { name: 'Clase principal de prueba' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: my.continueFor('Materia de prueba Uno') }),
    ).toBeVisible();
    // Lo que no es suyo no aparece
    await expect(page.getByText('Clase del bloque B de prueba')).toHaveCount(0);
  });

  test('un acceso por vencer lo avisa con los días que quedan', async ({ page, courses }) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'lesson',
      targetId: IDS.lessonMain,
      source: 'purchase',
      endsAt: inDays(5),
    });
    await page.goto('/mis-cursos');
    await expect(page.getByText(my.soonBadge).first()).toBeVisible();
    await expect(page.getByText(/Tu acceso vence en \d+ días?, el /)).toBeVisible();
  });

  test('un pago en espera aparece con su forma de pago y lleva a ver su estado', async ({
    page,
    courses,
  }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'pending',
      method: 'oxxo',
    });
    await page.goto('/mis-cursos');
    await expect(page.getByRole('heading', { name: my.pendingTitle })).toBeVisible();
    await page.getByRole('link', { name: my.pendingSeeStatusFor('Bloque de prueba A') }).click();
    await expect(page).toHaveURL(new RegExp(`/compra/resultado\\?orden=${order.id}`));
    await expect(page.getByText(t.lanes.commerce.result.pendingOxxo)).toBeVisible();
  });

  test('pide la devolución de una compra pagada, con su motivo', async ({ page, courses }) => {
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    // La devolución ya no vive en Mis cursos. Desde ahí se llega a Mis compras, donde se pide
    await page.goto('/mis-cursos');
    await page.getByRole('button', { name: myCoursesText.moreOptions }).click();
    await page.getByRole('menuitem', { name: my.refundsLink }).click();
    await expect(page).toHaveURL(/\/cuenta\/compras$/);
    // Se pide desde el renglón de la compra. La sección de devoluciones solo sale cuando hay algo más que decir
    await page.getByRole('button', { name: purchases.refundAvailable }).click();
    await expect(page.getByRole('heading', { name: refunds.title, exact: true })).toHaveCount(0);
    const form = page.getByRole('form', { name: refunds.confirmTitle });
    // Sin motivo no se envía
    await form.getByRole('button', { name: refunds.send }).click();
    await expect(form).toContainText(refunds.failures.invalid_reason);
    await form
      .getByRole('textbox', { name: refunds.reasonLabel })
      .fill('Me equivoqué de bloque, es una prueba.');
    await form.getByRole('button', { name: refunds.send }).click();
    await expect(page.getByRole('status').filter({ hasText: refunds.sent })).toBeVisible();
    expect(courses.refunds).toHaveLength(1);
    expect(courses.refunds[0]).toMatchObject({
      status: 'requested',
      reason: 'Me equivoqué de bloque, es una prueba.',
    });

    // Al volver a abrir la pantalla la solicitud sigue en revisión y ya no se puede pedir otra vez
    await page.reload();
    await expect(page.getByText(refunds.status.requested)).toBeVisible();
    await expect(page.getByRole('button', { name: purchases.refundAvailable })).toHaveCount(0);
  });
});

test.describe('Inicio del alumno', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('sin cursos invita al catálogo y deja el repaso a la mano', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByText(home.classes.emptyTitle)).toBeVisible();
    await expect(page.getByRole('link', { name: home.study.review.start })).toBeVisible();
    await page.getByRole('link', { name: home.classes.emptyCta }).first().click();
    await expect(page).toHaveURL(/\/cursos$/);
  });

  test('con un bloque y medio video visto continúa en esa clase, con su vencimiento y su curso', async ({
    page,
    courses,
  }) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
      endsAt: inDays(10),
    });
    courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // El vencimiento va en Lo que sigue, y al abrirlo dice cuánto falta
    const dates = page.getByRole('region', { name: home.dates.title });
    await dates.getByText(/Vence tu acceso a /).click();
    await expect(dates.getByText(/[Ff]altan \d+ días/)).toBeVisible();
    // Una tarjeta por curso
    const classes = page.getByRole('region', { name: home.classes.title });
    await expect(classes.getByRole('article')).toHaveCount(1);
    await expect(classes.getByText('Materia de prueba Uno')).toBeVisible();
    await classes.getByRole('link', { name: new RegExp(home.classes.cta) }).click();
    await expect(page).toHaveURL(/\/clase\//);
  });
});

test.describe('clase de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('con acceso muestra el reproductor con la marca de agua y guarda lo visto', async ({
    page,
    courses,
  }, testInfo) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clase principal de prueba' }),
    ).toBeVisible();
    const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
    await expect(player.locator('iframe')).toHaveAttribute(
      'title',
      t.lanes.content.video.frameTitle,
    );
    await expect(player.frameLocator('iframe').getByText('Reproductor simulado')).toBeVisible();
    await expect(player.getByText(new RegExp(STUDENT.email)).first()).toBeVisible();
    if (testInfo.project.name === 'pregrado-mobile') {
      // En teléfono el video va arriba y todo lo demás en pestañas debajo, y abre en Apuntes
      const sections = page.getByRole('tablist', { name: t.lanes.lesson.sectionsLabel });
      await expect(sections.getByRole('tab')).toHaveText([
        t.lanes.lesson.tabs.notes,
        t.lanes.lesson.tabs.cards,
        t.lanes.lesson.tabs.doubts,
        t.lanes.lesson.tabs.quiz,
        t.lanes.lesson.tabs.materials,
        t.lanes.lesson.tabs.syllabus,
      ]);
      await expect(sections.getByRole('tab', { name: t.lanes.lesson.tabs.notes })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    } else {
      // En computadora el video va a la izquierda y a su derecha el panel con Apuntes, Tarjetas y Mis dudas (lámina
      // 11 del PPT de vistas)
      const panel = page.getByRole('complementary', { name: t.lanes.lesson.panelLabel });
      await expect(panel.getByRole('tab')).toHaveText([
        t.lanes.lesson.tabs.notes,
        t.lanes.lesson.tabs.cards,
        t.lanes.lesson.tabs.doubts,
      ]);
      // En Esquema, Crear tarjeta y Guardar duda van juntos debajo del recuadro de apuntes
      await panel
        .getByRole('button', { name: lessonStudyPanelText.view.outline, exact: true })
        .click();
      await expect(
        panel.getByRole('button', { name: t.lanes.lesson.notes.saveDoubt }),
      ).toBeVisible();
      await expect(panel.getByText(t.lanes.lesson.notes.createCard, { exact: true })).toBeVisible();
      // El video lleva las mismas esquinas redondeadas que el recuadro que lo rodea (pedido de Ricardo)
      const frame = page.locator('[data-lesson-video]');
      const radius = await frame.evaluate((node) => getComputedStyle(node).borderTopLeftRadius);
      expect(radius).not.toBe('0px');
      await expect(player.locator('> .bg-black')).toHaveCSS('border-radius', radius);
      // En pantalla completa va a escuadra
      await player.getByRole('button', { name: t.lanes.content.video.fullscreen.enter }).click();
      await expect(player.locator('> .bg-black')).toHaveCSS('border-radius', '0px');
      await player.getByRole('button', { name: t.lanes.content.video.fullscreen.exit }).click();
      await expect(player.locator('> .bg-black')).toHaveCSS('border-radius', radius);
    }
    // Con acceso la clase ya no lleva migas
    await expect(
      page.getByRole('navigation', { name: t.lanes.content.lesson.breadcrumbLabel }),
    ).toHaveCount(0);
    if (testInfo.project.name !== 'pregrado-mobile') {
      // En computadora el temario va debajo, a la derecha de los cuestionarios, sin el enlace a todos los mazos
      await expect(page.getByRole('link', { name: t.lanes.lesson.reviewCards })).toHaveCount(0);
      await expect(
        page.getByRole('list', { name: t.lanes.lesson.syllabus.listLabel('Bloque de prueba A') }),
      ).toBeVisible();
    }
    // El reproductor simulado reproduce unos segundos y el progreso se manda al servidor, que lo topa
    await expect.poll(() => courses.progressCalls().length, { timeout: 15_000 }).toBeGreaterThan(0);
    const first = courses.progressCalls()[0]?.body as { lessonId: string; delta: number };
    expect(first.lessonId).toBe(IDS.lessonMain);
    expect(first.delta).toBeGreaterThan(0);
  });

  test('con el video de respaldo en YouTube guarda la duda con su minuto y la deja en Mis dudas', async ({
    page,
    courses,
  }, testInfo) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    courses.useYoutube(IDS.lessonMain);
    await page.goto(`/clase/${IDS.lessonMain}`);
    const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
    await expect(player.frameLocator('iframe').getByText('YouTube simulado')).toBeVisible();
    await expect(player.locator('iframe')).toHaveAttribute('src', /enablejsapi=1/);
    await page
      .getByRole('button', { name: lessonStudyPanelText.view.outline, exact: true })
      .click();
    // El reloj de la clase se enciende con los avisos de YouTube, así la duda se guarda con su minuto
    const editor = page.getByRole('textbox', { name: t.outlines.editor.label });
    await editor.click();
    await page.keyboard.type('No entendí la glucólisis en el citosol');
    await page.getByRole('button', { name: t.lanes.lesson.notes.saveDoubt }).click();
    await expect(page.getByText(t.lanes.lesson.notes.doubtSavedAt('0:12'))).toBeVisible();
    if (testInfo.project.name !== 'pregrado-mobile') {
      // Lo visto queda en este dispositivo y el temario lo cuenta
      await expect(
        page
          .getByRole('list', { name: t.lanes.lesson.syllabus.listLabel('Bloque de prueba A') })
          .getByText(/Visto \d+ %/),
      ).toBeVisible();
    }
    // La duda quedó en la carpeta Mis dudas
    await page.getByRole('tab', { name: t.lanes.lesson.tabs.doubts }).click();
    await expect(
      page
        .getByRole('tabpanel', { name: t.lanes.lesson.tabs.doubts })
        .getByText('No entendí la glucólisis en el citosol'),
    ).toBeVisible();
  });

  test('baja el archivo de la clase con la dirección firmada del servidor', async ({
    page,
    courses,
  }, testInfo) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'lesson',
      targetId: IDS.lessonMain,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    if (testInfo.project.name === 'pregrado-mobile') {
      // En teléfono los materiales viven en su propia pestaña
      await page
        .getByRole('tablist', { name: t.lanes.lesson.sectionsLabel })
        .getByRole('tab', { name: t.lanes.lesson.tabs.materials })
        .click();
    }
    const materials = page.getByRole('heading', { name: lesson.materialsTitle });
    await expect(materials).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: lesson.download('Apuntes de prueba') }).click();
    expect((await download).suggestedFilename()).toBe('Apuntes de prueba.pdf');
    expect(courses.callsTo('function', 'lesson-file')).toHaveLength(1);
  });

  test('sin acceso lo dice y no pide el video ni el archivo', async ({ page, courses }) => {
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(page.getByText(lesson.noAccessTitle).first()).toBeVisible();
    // Sin acceso quedan la compra de la clase y los enlaces de regreso a la materia y al bloque (lámina 52)
    await expect(
      page.getByRole('link', {
        name: t.lanes.content.block.backToSubject('Materia de prueba Uno'),
      }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: lesson.backToBlock })).toBeVisible();
    expect(courses.callsTo('function', 'lesson-playback')).toHaveLength(0);
    expect(courses.callsTo('function', 'lesson-file')).toHaveLength(0);
  });

  test('la clase de muestra se ve sin comprar', async ({ page }) => {
    await page.goto(`/clase/${IDS.lessonSample}`);
    await expect(page.getByText(lesson.sampleNotice)).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: t.lanes.content.video.regionLabel })
        .frameLocator('iframe')
        .getByText('Reproductor simulado'),
    ).toBeVisible();
  });
});

test.describe('cuestionario de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }, testInfo) => {
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    if (testInfo.project.name === 'pregrado-mobile') {
      // En teléfono el cuestionario de la clase vive en su pestaña
      await page.getByRole('tab', { name: t.lanes.lesson.tabs.quiz }).click();
    }
    await page.getByRole('link', { name: quiz.startFor('Cuestionario de prueba') }).click();
    await expect(page).toHaveURL(
      new RegExp(`/cuestionario/${IDS.quiz}(\\?clase=${IDS.lessonMain})?$`),
    );
    // La pantalla de inicio dice cuántas preguntas hay. El intento empieza al dar Empezar
    await expect(page.getByText(quiz.questions(4), { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: flow.navigation.next })).toHaveCount(0);
    await page.getByRole('button', { name: quiz.intro.start }).click();
  });

  test('se contesta completo, se envía y muestra el resultado con su explicación', async ({
    page,
    courses,
  }) => {
    await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
    await nextQuestion(page);
    await page.getByRole('checkbox', { name: /Casilla de prueba uno/ }).check();
    await page.getByRole('checkbox', { name: /Casilla de prueba tres/ }).check();
    await nextQuestion(page);
    await page.getByRole('radio', { name: /Verdadero/ }).check();
    await nextQuestion(page);
    await page.getByRole('textbox', { name: quiz.fillLabel }).fill('Respuesta de prueba');
    await openSummary(page);
    await expect(page.getByText(flow.summary.allAnswered)).toBeVisible();
    await submitAttempt(page, 0);

    await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
    await expect(page.getByText(quiz.scoreSummary(4, 4))).toBeVisible();
    // Lo que salió bien llega cerrado. Al tocar el enunciado se abre con su explicación
    await page.getByText('Pregunta de prueba de una sola respuesta').click();
    await expect(
      page.getByText('Explicación de prueba de la pregunta de una sola respuesta.'),
    ).toBeVisible();
    const [submit] = courses.callsTo('rpc', 'submit_quiz_attempt');
    expect(submit?.body).toMatchObject({ p_quiz: IDS.quiz });
  });

  test('con una respuesta mala marca la pregunta y enseña la correcta', async ({ page }) => {
    await page.getByRole('radio', { name: /Opción de prueba uno/ }).check();
    await submitAttempt(page, 3);
    await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
    await expect(page.getByText(quiz.statusIncorrect).first()).toBeVisible();
    await expect(page.getByText(flow.review.unanswered).first()).toBeVisible();
    await expect(page.getByText(quiz.correctAnswer).first()).toBeVisible();
    // Se puede volver a intentar. Regresa a la pantalla de inicio, que ya trae el intento enviado
    await page.getByRole('button', { name: quiz.retryQuiz }).click();
    await expect(page.getByRole('heading', { name: quiz.history.title })).toBeVisible();
    await expect(page.getByText(quiz.history.row(0, 4))).toBeVisible();
    await page.getByRole('button', { name: quiz.intro.start }).click();
    await expect(page.getByRole('button', { name: flow.navigation.next })).toBeVisible();
  });

  test('si el envío falla avisa y conserva las respuestas', async ({ page, courses }) => {
    courses.failNext('submit_quiz_attempt', {
      status: 500,
      body: { code: 'XX000', message: 'falla simulada' },
    });
    await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
    await submitAttempt(page);
    // El aviso sale en el resumen. De regreso en el intento, lo contestado sigue ahí
    await expect(page.getByText(quiz.submitErrorFailed)).toBeVisible();
    await page.getByRole('button', { name: flow.summary.back }).click();
    const previous = page.getByRole('button', { name: flow.navigation.previous });
    while (await previous.isVisible()) await previous.click();
    await expect(page.getByRole('radio', { name: /Opción de prueba dos/ })).toBeChecked();
    await submitAttempt(page);
    await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
  });
});

test.describe('Invitar', () => {
  test('muestra el enlace personal y cuántas personas se registraron, y lo copia', async ({
    page,
    cloud,
    courses,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/invitar');
    await expect(page.getByRole('heading', { level: 1, name: invite.title })).toBeVisible();
    const link = page.getByTestId('invite-link');
    await expect(link).toHaveText(/\/i\/[0-9a-f]{32}$/);
    await expect(page.getByTestId('invite-count')).toHaveText(invite.registered(3));
    // Solo cuenta personas: ningún nombre ni correo de quien se registra
    await expect(page.getByText(invite.privacy)).toBeVisible();

    await page.getByRole('button', { name: invite.copy }).click();
    await expect(page.getByText(invite.copied)).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(await link.innerText());
  });

  test('con los créditos prendidos muestra el saldo, lo que está por llegar y los movimientos', async ({
    page,
    cloud,
    courses,
  }) => {
    courses.setCredits(80);
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/invitar');
    await expect(page.getByTestId('credits-available')).toHaveText(
      credits.available('80 créditos'),
    );
    await expect(page.getByText(credits.pending('25 créditos'))).toBeVisible();
    await page.getByRole('button', { name: credits.historyTitle }).click();
    await expect(page.getByText(credits.concept.earn).filter({ visible: true })).toHaveCount(2);
  });
});
