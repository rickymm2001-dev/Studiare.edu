// Capturas de página completa de cada pantalla principal de pregrado, en escritorio (1280) y teléfono (390). Usan el mismo
// ayudante de sesión, rol y nube simulados de tests/e2e/pregrado y datos inventados. Quedan en capturas-pregrado/ con un
// index.html que las muestra en orden (ver indice.ts). Uso, npm run capturas:pregrado
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import type { FakeSupabaseServer } from '../../e2e/support/fakeSupabase';
import { FLAGS_KEY } from '@/config/featureFlags';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { SCREENS } from '@/app/screens';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { assessmentText as flow } from '@/i18n/lanes/assessment';
import { boardsText } from '@/i18n/lanes/boards';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { PENDING_INVITE_KEY } from '@/data/attribution/pendingInvite';
import { installBlogServer, seedPost } from '../../e2e/pregrado/support/blogServer';
import { nextQuestion, openSummary, submitAttempt } from '../../e2e/pregrado/support/attempt';
import { addExampleSubject, IDS } from '../../e2e/pregrado/support/courseWorld';
import { installContentServer } from '../../e2e/pregrado/support/contentServer';
import { pushAlert, type CourseServer } from '../../e2e/pregrado/support/courseServer';
import {
  ADMIN,
  expect,
  INSTRUCTOR,
  setFlags,
  signIn,
  STUDENT,
  test,
} from '../../e2e/pregrado/support/fixtures';
import {
  installInstructorServer,
  TEST_INSTRUCTOR,
} from '../../e2e/pregrado/support/instructorServer';
import { installStudentDatesServer } from '../../e2e/pregrado/support/studentDatesServer';
import { CAPTURAS_DIR } from './indice';

const purchase = t.lanes.commerce.purchase;
const result = t.lanes.commerce.result;
const my = t.lanes.content.myCourses;
const lesson = t.lanes.content.lesson;
const quiz = t.lanes.content.quiz;
const refunds = t.lanes.commerce.refunds;
const invite = t.lanes.referrals.invite;
const board = boardsText.admin;
const people = peopleLaneText;
const home = t.lanes.homeStudent;

const DAY = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString();

/** Guarda la captura de página completa y su ficha para el índice */
async function shot(
  page: Page,
  info: TestInfo,
  number: number,
  slug: string,
  title: string,
): Promise<void> {
  const device = info.project.name === 'pregrado-mobile' ? 'telefono' : 'escritorio';
  const name = `${String(number).padStart(2, '0')}-${slug}-${device}`;
  mkdirSync(join(CAPTURAS_DIR, '.fichas'), { recursive: true });
  const file = join(CAPTURAS_DIR, `${name}.png`);
  try {
    await page.screenshot({ path: file, fullPage: true });
  } catch {
    // Una página muy larga en teléfono pasa el tamaño máximo de imagen del navegador a doble densidad. Se toma a
    // densidad sencilla, que se ve menos nítida pero completa
    await page.screenshot({ path: file, fullPage: true, scale: 'css' });
  }
  writeFileSync(
    join(CAPTURAS_DIR, '.fichas', `${name}.json`),
    JSON.stringify({ number, slug, title, device, file: `${name}.png` }),
  );
}

interface Args {
  page: Page;
  cloud: FakeSupabaseServer;
  courses: CourseServer;
}

const capture = (
  number: number,
  slug: string,
  title: string,
  run: (args: Args, snap: () => Promise<void>) => Promise<void>,
): void => {
  test(`${String(number).padStart(2, '0')} ${title}`, async ({ page, cloud, courses }, info) => {
    addExampleSubject(courses.world);
    await run({ page, cloud, courses }, () => shot(page, info, number, slug, title));
  });
};

test.describe('capturas públicas', () => {
  capture(1, 'portada', 'Portada', async ({ page }, snap) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Las imágenes de más abajo cargan al acercarse. Se recorre la página para que salgan en la captura completa
    // Solo las visibles. En teléfono la captura de computadora está oculta y nunca carga
    for (const image of await page.locator('img[loading="lazy"]:visible').all()) {
      await image.scrollIntoViewIfNeeded();
    }
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.images]
            .filter((image) => image.offsetParent !== null)
            .every((image) => image.complete && image.naturalWidth > 0),
        ),
      )
      .toBe(true);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await snap();
  });
  capture(2, 'privacidad', 'Aviso de privacidad', async ({ page }, snap) => {
    await page.goto('/privacidad');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(3, 'terminos', 'Términos y condiciones', async ({ page }, snap) => {
    await page.goto('/terminos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(4, 'devoluciones', 'Política de devoluciones', async ({ page }, snap) => {
    await page.goto('/devoluciones');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await snap();
  });
  capture(
    5,
    'invitacion',
    'Enlace de invitación, llega a crear la cuenta',
    async ({ page }, snap) => {
      await page.goto('/i/0123456789abcdef0123456789abcdef');
      await expect(page).toHaveURL(/\/acceso\/registro/);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(
        await page.evaluate((key) => localStorage.getItem(key), PENDING_INVITE_KEY),
      ).toBeTruthy();
      await snap();
    },
  );
});

test.describe('capturas de la alumna', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  capture(6, 'tienda', 'Tienda', async ({ page }, snap) => {
    await page.goto('/cursos');
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.catalog.catalog.title }),
    ).toBeVisible();
    await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
    await snap();
  });
  capture(7, 'ficha-materia', 'Ficha de una materia', async ({ page }, snap) => {
    await page.goto('/cursos?materia=materia-uno');
    await expect(
      page.getByRole('button', { name: t.lanes.catalog.catalog.wholeSubject.buy }),
    ).toBeVisible();
    await snap();
  });
  capture(8, 'ficha-bloque', 'Ficha de un bloque', async ({ page }, snap) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba A' })).toBeVisible();
    await snap();
  });
  // Un curso que todavía no tiene precio. No debe ofrecer comprar, ni en la barra lateral ni en la barra del teléfono
  capture(38, 'ficha-sin-venta', 'Ficha de un curso sin venta', async ({ page }, snap) => {
    await page.goto('/cursos/materia-uno/bloque-b');
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba B' })).toBeVisible();
    await snap();
  });
  capture(9, 'compra-oxxo', 'Compra con OXXO elegida', async ({ page }, snap) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await panel.getByRole('radio', { name: new RegExp(purchase.methods.oxxo.label) }).check();
    await snap();
  });
  capture(10, 'resultado-pagada', 'Resultado, pagada', async ({ page, courses }, snap) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.paidTitle })).toBeVisible();
    await snap();
  });
  capture(
    11,
    'resultado-pendiente',
    'Resultado, pendiente con ficha de OXXO',
    async ({ page, courses }, snap) => {
      const order = courses.createOrder(STUDENT.email, {
        productId: IDS.productBlockA,
        status: 'pending',
        method: 'oxxo',
      });
      await page.goto(`/compra/resultado?orden=${order.id}`);
      await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
      await snap();
    },
  );
  capture(12, 'resultado-fallida', 'Resultado, pago fallido', async ({ page, courses }, snap) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'failed',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.failedTitle })).toBeVisible();
    await snap();
  });
  capture(
    13,
    'mis-cursos',
    'Mis cursos con avance y vencimiento',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
        endsAt: inDays(40),
      });
      courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
      await page.goto('/mis-cursos');
      await expect(page.getByRole('heading', { level: 1, name: my.title })).toBeVisible();
      // Mis cursos agrupa por materia y ya no nombra la unidad
      await expect(page.getByText('Materia de prueba Uno').first()).toBeVisible();
      await snap();
    },
  );
  capture(14, 'clase', 'Página de clase con video y archivo', async ({ page, courses }, snap) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
    await expect(player.frameLocator('iframe').getByText('Reproductor simulado')).toBeVisible();
    // En teléfono los materiales viven en una pestaña, así que ahí basta con el reproductor
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(page.getByRole('heading', { name: lesson.materialsTitle })).toBeVisible();
    }
    await snap();
  });
  capture(
    14,
    'clase-apuntes',
    'Página de clase con Apuntes abierto',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/clase/${IDS.lessonMain}`);
      const player = page.getByRole('region', { name: t.lanes.content.video.regionLabel });
      await expect(player.frameLocator('iframe').getByText('Reproductor simulado')).toBeVisible();
      await page.getByRole('tab', { name: t.lanes.lesson.tabs.notes }).click();
      await expect(page.getByRole('textbox', { name: t.outlines.editor.label })).toBeVisible();
      await snap();
    },
  );
  capture(
    15,
    'cuestionario-antes',
    'Cuestionario antes de enviar',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/cuestionario/${IDS.quiz}`);
      await page.getByRole('button', { name: quiz.intro.start }).click();
      await expect(page.getByRole('button', { name: flow.navigation.next })).toBeVisible();
      await snap();
    },
  );
  capture(
    16,
    'cuestionario-despues',
    'Cuestionario después de enviar',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/cuestionario/${IDS.quiz}`);
      await page.getByRole('button', { name: quiz.intro.start }).click();
      await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
      await nextQuestion(page);
      await page.getByRole('checkbox', { name: /Casilla de prueba uno/ }).check();
      await page.getByRole('checkbox', { name: /Casilla de prueba tres/ }).check();
      await nextQuestion(page);
      await page.getByRole('radio', { name: /Verdadero/ }).check();
      await nextQuestion(page);
      await page.getByRole('textbox', { name: quiz.fillLabel }).fill('Respuesta de prueba');
      await submitAttempt(page);
      await expect(page.getByRole('heading', { name: quiz.resultTitle })).toBeVisible();
      await snap();
    },
  );
  capture(
    60,
    'cuestionario-resumen',
    'Resumen del intento, antes de enviar',
    async ({ page, courses }, snap) => {
      courses.grantAccess(STUDENT.email, {
        scope: 'block',
        targetId: IDS.blockA,
        source: 'purchase',
      });
      await page.goto(`/cuestionario/${IDS.quiz}`);
      await page.getByRole('button', { name: quiz.intro.start }).click();
      await page.getByRole('radio', { name: /Opción de prueba dos/ }).check();
      await openSummary(page);
      await snap();
    },
  );
  for (const [number, tab] of [
    [61, 'perfil'],
    [62, 'apariencia'],
    [63, 'privacidad'],
  ] as const) {
    const name = settingsTabsText.tabs[tab];
    capture(number, `configuracion-${tab}`, `Configuración, ${name}`, async ({ page }, snap) => {
      await page.goto(`${SCREENS.settings.path}#${tab}`);
      await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      await page.waitForLoadState('networkidle');
      await snap();
    });
  }
  capture(17, 'devolucion', 'Pedir una devolución', async ({ page, courses }, snap) => {
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    // Las devoluciones se piden desde Mis compras
    await page.goto('/cuenta/compras');
    await page.getByRole('button', { name: refunds.askFor('Bloque de prueba A') }).click();
    await expect(page.getByRole('form', { name: refunds.confirmTitle })).toBeVisible();
    await snap();
  });
  // Con los créditos prendidos en el servidor, que es lo que ve el alumno. Una con saldo y otra en cero
  for (const [number, slug, title, credits] of [
    [18, 'invitar', 'Invitar, con créditos', 120],
    [64, 'invitar-sin-saldo', 'Invitar, todavía sin créditos', 0],
  ] as const) {
    capture(number, slug, title, async ({ page, courses }, snap) => {
      courses.setCredits(credits);
      await page.goto('/invitar');
      await expect(page.getByRole('heading', { level: 1, name: invite.title })).toBeVisible();
      await expect(page.getByTestId('invite-link')).toBeVisible();
      await expect(
        page.getByRole('heading', { name: t.lanes.referrals.nudge.title }),
      ).toBeVisible();
      await expect(page.getByTestId('credits-available')).toBeVisible();
      await snap();
    });
  }
  capture(27, 'inicio-alumno', 'Inicio del alumno', async ({ page, courses }, snap) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
      endsAt: inDays(40),
    });
    courses.setWatched(STUDENT.email, IDS.lessonMain, 600);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(home.classes.cta) })).toBeVisible();
    await expect(page.getByRole('region', { name: home.dates.title })).toBeVisible();
    await expect(page.getByRole('region', { name: home.courses.title })).toBeVisible();
    await snap();
  });
});

test.describe('capturas del alumno migrado', () => {
  capture(19, 'crear-contrasena', 'Crear contraseña del alumno migrado', async ({ page }, snap) => {
    await page.goto('/bienvenida/crear-contrasena?token_hash=tokenDePrueba12345678');
    await expect(page.getByLabel(t.lanes.migration.createPassword.password).first()).toBeVisible();
    await expect(page).not.toHaveURL(/token_hash/);
    await snap();
  });
});

test.describe('capturas del panel de administración', () => {
  test.beforeEach(async ({ page, cloud, courses, adminServers }) => {
    const other = cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    adminServers.people.know(STUDENT.email);
    // Una clase nueva que espera aprobación, para ver el panel en amarillo
    adminServers.approval.submit('lesson', IDS.lessonMain);
    const paid = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockB,
      status: 'pending',
      method: 'oxxo',
    });
    courses.grantAccess(STUDENT.email, { scope: 'block', targetId: IDS.blockA, source: 'manual' });
    courses.refunds.push({
      id: '00000000-0000-4000-8000-0000000000f1',
      orderId: paid.id,
      userId: other.id,
      status: 'requested',
      reason: 'Me equivoqué de bloque, es una prueba.',
      note: null,
      requestedAt: new Date().toISOString(),
    });
    pushAlert(courses, 'device_switching', { detalle: 'Aviso de prueba' });
    // Con el carrito apagado no hay pestaña de Cupones y su dirección lleva a Precios
    await setFlags(page, cloud, { courseCart: true });
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  // Inicio, cada apartado del menú y las pestañas que tienen su propia dirección
  const { admin } = panelsNav.paths;
  const sections = [
    [20, 'admin-tablero', admin, 'Inicio'],
    [21, 'admin-ventas', panelsNav.paths.adminSales, board.panels.sales.title],
    [22, 'admin-cursos', panelsNav.paths.adminCourses, board.panels.courses.title],
    [23, 'admin-cupones', `${admin}/${panelsNav.adminPanels.coupons}`, board.panels.coupons.title],
    [24, 'admin-comisiones', panelsNav.paths.adminPromoters, board.panels.commissions.title],
    [25, 'admin-avisos', panelsNav.paths.adminAlerts, adminBoardText.alerts.title],
    [26, 'admin-ajustes', panelsNav.paths.adminSettings, adminBoardText.settings.title],
    [
      44,
      'admin-encuestas',
      `${admin}/${panelsNav.adminPanels.waitlist}`,
      board.panels.waitlist.title,
    ],
    [45, 'admin-compras', panelsNav.paths.adminOrders, 'Ventas, Compras'],
    [46, 'admin-devoluciones', `${admin}/ventas?ver=devoluciones`, 'Ventas, Devoluciones'],
    [47, 'admin-facturas', panelsNav.paths.adminInvoices, 'Ventas, Facturas'],
    [48, 'admin-aprobar', panelsNav.paths.adminApprovals, 'Cursos, Por aprobar'],
    [
      49,
      'admin-reglas',
      `${admin}/ajustes?tab=${panelsNav.adminTabs.settings.rules}`,
      'Ajustes, Reglas',
    ],
  ] as const;
  for (const [number, slug, address, label] of sections) {
    capture(number, slug, `Administración, ${label}`, async ({ page }, snap) => {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap();
    });
  }

  // Personas. Busca a la alumna por su correo y abre su ficha con sus cursos, sus dispositivos y su bitácora
  capture(
    27,
    'admin-personas',
    'Personas del administrador',
    async ({ page, cloud, courses }, snap) => {
      const studentId = cloud.userByEmail(STUDENT.email)?.id;
      if (!studentId) throw new Error('La cuenta de prueba no existe');
      courses.promoters.push({
        userId: studentId,
        directPct: 20,
        secondPct: 10,
        since: inDays(-3),
        revokedAt: null,
      });
      courses.personLog.push(
        {
          userId: studentId,
          at: inDays(-3),
          source: 'promoter',
          action: 'add',
          actorAlias: ADMIN.alias,
          detail: { direct_pct: 20, second_pct: 10 },
          note: 'Trae a su grupo de estudio',
        },
        {
          userId: studentId,
          at: inDays(-1),
          source: 'course',
          action: 'access_granted',
          actorAlias: ADMIN.alias,
          detail: { scope: 'tools' },
          note: null,
        },
      );
      await page.goto(panelsNav.paths.adminPeople);
      await page.getByRole('textbox', { name: people.search.label }).fill(STUDENT.email);
      await page.getByRole('button', { name: people.search.button, exact: true }).click();
      await page.getByRole('button', { name: people.table.open(STUDENT.alias) }).click();
      await page.getByRole('button', { name: people.drawer.openFile }).click();
      await page.getByRole('tab', { name: people.card.tabs.log }).click();
      await expect(page.getByText(people.log.promoterAdd(ADMIN.alias, 20, 10))).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap();
    },
  );
});

test.describe('capturas del carrito', () => {
  capture(28, 'carrito', 'Carrito con cupón', async ({ page, cloud, courses }, snap) => {
    cloud.setFeatureFlags({ courseCart: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ courseCart: true }));
      },
      [FLAGS_KEY],
    );
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page.getByRole('button', { name: t.lanes.cart.add.add }).click();
    await page.goto('/carrito');
    await page.getByLabel(t.lanes.cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: t.lanes.cart.coupon.apply }).click();
    await expect(
      page
        .getByRole('complementary', { name: t.lanes.cart.screen.summaryLabel })
        .getByText(t.lanes.cart.coupon.applied('PRUEBA10')),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });
});

// Lo nuevo del replanteo que vive tras una bandera. Cada captura prende la suya como lo hará Ricardo, en el servidor,
// y además en la copia local desde antes de abrir
const withFlags = async (
  page: Page,
  cloud: FakeSupabaseServer,
  flags: Record<string, boolean>,
): Promise<void> => {
  cloud.setFeatureFlags(flags);
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key as string, value as string);
    },
    [FLAGS_KEY, JSON.stringify(flags)],
  );
};

test.describe('capturas del simulador de parcial', () => {
  const exam = t.lanes.exam;
  test.beforeEach(async ({ page, cloud, courses }) => {
    await withFlags(page, cloud, { partialExam: true });
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
  });

  capture(
    29,
    'simulador-armar',
    'Simulador de parcial, antes de empezar',
    async ({ page }, snap) => {
      await page.goto(`/simulador/${IDS.blockA}`);
      await expect(page.getByRole('button', { name: exam.setup.start })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap();
    },
  );

  capture(30, 'simulador-en-curso', 'Simulador de parcial, contestando', async ({ page }, snap) => {
    await page.goto(`/simulador/${IDS.blockA}`);
    await page.getByRole('button', { name: exam.setup.start }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('radio', { name: /Opción de prueba dos/ }).click();
    await snap();
  });

  capture(31, 'simulador-resultado', 'Simulador de parcial, resultado', async ({ page }, snap) => {
    await page.goto(`/simulador/${IDS.blockA}`);
    await page.getByRole('button', { name: exam.setup.start }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('radio', { name: /Opción de prueba dos/ }).click();
    await submitAttempt(page);
    await expect(page.getByRole('heading', { name: exam.result.title })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });
});

test.describe('capturas de instructores y compras', () => {
  capture(
    32,
    'instructor-perfil',
    'Perfil público de instructor',
    async ({ page, cloud }, snap) => {
      await withFlags(page, cloud, { instructorProfiles: true });
      await installInstructorServer(page.context());
      await page.goto(`/instructores/${TEST_INSTRUCTOR.slug}`);
      await expect(
        page.getByRole('heading', { level: 1, name: TEST_INSTRUCTOR.display_name }),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap();
    },
  );

  // La captura 33, la portada con la sección de instructores, se quitó porque la portada ya no trae esa sección

  capture(34, 'mis-compras', 'Mis compras', async ({ page, cloud, courses }, snap) => {
    await signIn(page, cloud, courses, STUDENT);
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    courses.createOrder(STUDENT.email, {
      productId: IDS.productSubjectOne,
      status: 'pending',
      method: 'oxxo',
    });
    await page.goto('/cuenta/compras');
    await expect(
      page.getByRole('list', { name: t.lanes.commerce.myPurchases.listLabel }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });
});

test.describe('capturas del blog', () => {
  const posts = () => [
    seedPost(1),
    seedPost(2),
    seedPost(3, { status: 'draft', published_at: null }),
  ];

  capture(35, 'blog-lista', 'Blog, lista de entradas', async ({ page, cloud }, snap) => {
    await withFlags(page, cloud, { blog: true });
    await installBlogServer(page.context(), posts());
    await page.goto('/blog');
    await expect(page.getByText('Entrada de prueba 1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });

  capture(36, 'blog-entrada', 'Blog, una entrada', async ({ page, cloud }, snap) => {
    await withFlags(page, cloud, { blog: true });
    await installBlogServer(page.context(), posts());
    await page.goto('/blog/entrada-de-prueba-2');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Entrada de prueba 2' }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });

  capture(
    37,
    'blog-editor',
    'Editor del blog en el panel',
    async ({ page, cloud, courses }, snap) => {
      await withFlags(page, cloud, { blog: true });
      await signIn(page, cloud, courses, ADMIN, 'admin');
      await installBlogServer(page.context(), posts());
      await page.goto('/admin/cursos/blog');
      await page.getByRole('button', { name: t.lanes.blog.admin.newPost }).click();
      await page
        .getByRole('textbox', { name: t.lanes.blog.admin.form.title, exact: true })
        .fill('Entrada nueva de prueba');
      await page
        .getByLabel(t.lanes.blog.admin.form.body)
        .fill('## Subtítulo de prueba\n\nTexto de relleno, solo de **prueba**.');
      await page.waitForLoadState('networkidle');
      // La captura de página completa se toma desde arriba, para que el encabezado fijo no salga a media página
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await snap();
    },
  );
});

test.describe('capturas del panel del instructor', () => {
  test.beforeEach(async ({ page, context, cloud, courses }) => {
    await installContentServer(context, courses);
    await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
  });

  capture(41, 'instructor-panel', 'Panel del instructor, Inicio', async ({ page }, snap) => {
    await page.goto(panelsNav.paths.instructor);
    await expect(
      page.getByRole('heading', { level: 1, name: boardsText.instructor.title }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });

  capture(42, 'instructor-clase', 'La pantalla de una clase', async ({ page }, snap) => {
    await page.goto(t.lanes.panels.instructor.lessonScreenPath(IDS.subjectOne, IDS.lessonMain));
    await expect(
      page.getByRole('list', { name: t.lanes.panels.instructor.lesson.filesListLabel }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await snap();
  });
});

// El Calendario con las funciones nuevas de la base (20270215000001), con un examen, un pendiente y un grupo de estudio
test.describe('capturas del Calendario', () => {
  const dates = calendarDatesText;
  const EXAM = 'Parcial de la unidad A';
  const today = studyDayOf(new Date(), 'America/Merida');
  // En el teléfono el mes solo lleva la seña y el nombre queda oculto, así que se busca el que se ve
  const exam = (page: Page) => page.getByText(EXAM).filter({ visible: true }).first();
  const view = (page: Page, name: string) =>
    page
      .getByRole('group', { name: studentCalendarText.view.label })
      .getByRole('button', { name, exact: true })
      .click();

  test.beforeEach(async ({ page, context, cloud, courses }) => {
    await withFlags(page, cloud, { studentDates: true });
    const server = await installStudentDatesServer(context, cloud, courses, [STUDENT.email]);
    const base = { email: STUDENT.email, subjectId: IDS.subjectOne, note: '', isPrivate: true };
    server.dates.push(
      {
        ...base,
        id: 'd1000000-0000-4000-8000-000000000001',
        kind: 'partial',
        day: today,
        title: EXAM,
        note: 'Temas 1 a 4',
        startsAt: '09:00',
        endsAt: '11:00',
        color: 'aqua',
      },
      {
        ...base,
        id: 'd1000000-0000-4000-8000-000000000002',
        kind: 'pending',
        day: today,
        title: 'Entregar la práctica',
        startsAt: '16:00',
      },
      {
        ...base,
        id: 'd1000000-0000-4000-8000-000000000003',
        kind: 'other',
        subjectId: null,
        day: addDays(today, 1),
        title: 'Grupo de estudio',
      },
    );
    await signIn(page, cloud, courses, STUDENT);
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto('/calendario');
    await expect(exam(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
  });

  capture(50, 'calendario-mes', 'Calendario, mes', async (_, snap) => {
    await snap();
  });

  capture(51, 'calendario-semana', 'Calendario, semana con horas', async ({ page }, snap) => {
    await view(page, dates.week.view);
    await expect(page.getByLabel(dates.week.hours)).toBeVisible();
    await expect(exam(page)).toBeVisible();
    await snap();
  });

  capture(52, 'calendario-agenda', 'Calendario, agenda', async ({ page }, snap) => {
    await view(page, studentCalendarText.view.agenda);
    await expect(exam(page)).toBeVisible();
    await snap();
  });

  capture(53, 'calendario-alta', 'Calendario, agregar una fecha', async ({ page }, snap) => {
    await page.getByRole('button', { name: dates.add, exact: true }).click();
    await expect(
      page.getByRole('dialog', { name: studentDatesText.calendar.form.newTitle }),
    ).toBeVisible();
    await snap();
  });

  capture(54, 'calendario-cajon', 'Calendario, más opciones', async ({ page }, snap) => {
    await page.getByRole('button', { name: dates.add, exact: true }).click();
    await page
      .getByRole('dialog', { name: studentDatesText.calendar.form.newTitle })
      .getByRole('button', { name: dates.form.more })
      .click();
    await expect(page.getByLabel(studentDatesText.calendar.form.note)).toBeVisible();
    await snap();
  });

  capture(55, 'calendario-detalle', 'Calendario, detalle de una fecha', async ({ page }, snap) => {
    await view(page, studentCalendarText.view.agenda);
    await page
      .getByRole('button', { name: new RegExp(EXAM) })
      .first()
      .click();
    await expect(page.getByRole('dialog', { name: dates.detail.label })).toBeVisible();
    await snap();
  });
});
