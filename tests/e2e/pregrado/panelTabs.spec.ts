// Las pestañas de los paneles de instructor y administración. Cada una era un apartado o un pedazo de otro, y varias solo
// se abren con su dirección, así que a11y.spec.ts no llega a ellas. Aquí se abre cada una con sus banderas prendidas y con
// algo adentro, y se revisa que axe no encuentre violaciones serias y que nada se salga de la pantalla a lo ancho, en el
// teléfono, la tableta y la computadora
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { ADMIN, expect, INSTRUCTOR, setFlags, signIn, STUDENT, test } from './support/fixtures';
import { FAKE_SUPABASE_URL } from '../support/fakeSupabaseConfig';
import { installInstructorServer } from './support/instructorServer';
import { installStudentDatesServer } from './support/studentDatesServer';

const { paths, adminPanels, adminTabs, instructorPanels, instructorTabs } = panelsNav;
const admin = boardsText.admin.tabs;
const instructor = boardsText.instructor.tabs;
const desk = t.lanes.panels.courseAdmin;
const money = t.lanes.panels.instructor.sales;

interface Tab {
  path: string;
  /** El nombre de la pestaña que debe quedar abierta. Un apartado sin pestañas no lo lleva */
  label?: string;
}

const tab = (path: string, id: string, label: string): Tab => ({
  path: `${path}?tab=${id}`,
  label,
});
const community = `${paths.admin}/${adminPanels.community}`;
const students = `${paths.instructor}/${instructorPanels.students}`;
const sales = `${paths.instructor}/${instructorPanels.sales}`;
const profile = `${paths.instructor}/${instructorPanels.profile}`;

const ADMIN_TABS: Readonly<Record<string, readonly Tab[]>> = {
  cursos: [
    { path: paths.adminCourses, label: admin.prices },
    { path: paths.adminApprovals, label: admin.approvals },
    tab(paths.adminCourses, adminTabs.courses.waitlist, admin.waitlist),
    tab(paths.adminCourses, adminTabs.courses.coupons, admin.coupons),
  ],
  ventas: [
    { path: paths.adminSales, label: desk.salesDesk.tabs.toSolve },
    { path: paths.adminOrders, label: desk.orders.title },
    { path: `${paths.adminSales}?ver=devoluciones`, label: desk.salesDesk.tabs.refunds },
    { path: paths.adminInvoices, label: desk.salesDesk.tabs.invoices },
    { path: paths.adminCommissions, label: admin.payments },
    { path: paths.adminPromoters, label: admin.payments },
  ],
  comunidad: [
    { path: community, label: admin.support },
    tab(community, adminTabs.community.reviews, admin.reviews),
    tab(community, adminTabs.community.alumni, admin.alumni),
  ],
  'por revisar': [
    { path: paths.adminAlerts, label: desk.alerts.tabs.alerts },
    tab(paths.adminAlerts, 'aviso', desk.alerts.tabs.notice),
  ],
  ajustes: [
    { path: paths.adminSettings, label: admin.general },
    tab(paths.adminSettings, adminTabs.settings.features, admin.features),
    tab(paths.adminSettings, adminTabs.settings.rules, admin.rules),
    tab(paths.adminSettings, adminTabs.settings.log, admin.log),
    { path: paths.adminSite, label: admin.site },
  ],
};

const INSTRUCTOR_TABS: Readonly<Record<string, readonly Tab[]>> = {
  'resumen y mis cursos': [{ path: paths.instructor }, { path: paths.instructorCourses }],
  alumnos: [
    { path: students, label: instructor.list },
    tab(students, instructorTabs.students.results, instructor.results),
    tab(students, instructorTabs.students.dates, instructor.dates),
  ],
  ventas: [
    { path: sales, label: money.tabMonths },
    tab(sales, 'compras', money.tabPurchases),
    tab(sales, 'pagos', money.tabPayouts),
  ],
  'perfil y contacto': [
    { path: profile, label: instructor.profile },
    tab(profile, instructorTabs.profile.support, instructor.support),
    tab(profile, instructorTabs.profile.booking, instructor.booking),
  ],
};

const SINCE = '2026-12-01T15:00:00.000Z';
const COURSE = 'Materia de prueba Uno';

/** Lo que leen las pestañas y los servidores simulados de siempre no contestan. Sin esto se revisaría su aviso de error */
const READS: Readonly<Record<string, unknown>> = {
  staff_subject_support: [
    {
      active: true,
      whatsapp_e164: '+525500000000',
      reply_hours_min: 2,
      reply_hours_max: 5,
      service_hours: 'De lunes a viernes, horario de prueba',
      live_threshold_pct: 40,
      live_url: 'https://sesion.prueba/sala',
      live_weekday: 3,
      live_time: '19:00',
      live_minutes: 60,
      group_max: 5,
      instructor_credential: 'Persona de relleno para las pruebas',
    },
  ],
  staff_study_groups: [
    {
      id: '00000000-0000-4000-8000-0000000000e1',
      name: 'Grupo de prueba',
      join_code: 'PRUEBA1',
      created_at: SINCE,
      live_url: null,
      live_weekday: null,
      live_time: null,
      members: [STUDENT.alias],
    },
  ],
  admin_list_reviews: [
    {
      id: '00000000-0000-4000-8000-0000000000c1',
      subject_id: IDS.subjectOne,
      subject_title: COURSE,
      rating: 4,
      body: 'Reseña de relleno para la prueba.',
      author_alias: STUDENT.alias,
      created_at: SINCE,
      updated_at: SINCE,
      hidden_at: null,
      hidden_reason: null,
      total: 1,
    },
  ],
  admin_list_alumni_reviews: [
    {
      id: '00000000-0000-4000-8000-0000000000c2',
      display_name: 'Exalumna de prueba',
      email: 'exalumna@prueba.invalid',
      teachers: ['paco_aviles'],
      subjects: [COURSE],
      rating: 5,
      body: 'Reseña de exalumna de relleno para la prueba.',
      research: false,
      status: 'pending',
      created_at: SINCE,
      total: 1,
    },
  ],
  admin_action_log: [
    {
      at: SINCE,
      source: 'panel',
      action: 'coupon_created',
      action_group: 'coupons',
      actor_alias: ADMIN.alias,
      actor_role: 'admin',
      target_alias: null,
      target_label: 'PRUEBA10',
      target_id: null,
      detail: {},
      total: 1,
    },
  ],
  admin_instructor_balance: {
    current_month: '2026-12-01',
    closed_through: '2026-11-01',
    next_month: '2026-12-01',
    closes: [
      {
        month: '2026-11-01',
        closed_at: SINCE,
        closed_by: ADMIN.alias,
        owed_mxn: 12345.67,
        adjustments_mxn: 0,
      },
    ],
    rows: [
      {
        instructor_id: '00000000-0000-4000-8000-0000000000a1',
        name: 'Instructora de prueba con un nombre largo',
        owed_mxn: 12345.67,
        paid_mxn: 2345.67,
        pending_mxn: 10000,
      },
    ],
    unassigned_mxn: 0,
    payouts: [],
  },
  instr_royalty_by_month: ['2026-12-01', '2026-11-01'].map((month) => ({
    month,
    orders: 12,
    gross_mxn: 23200,
    iva_mxn: 3200,
    net_of_iva_mxn: 20000,
    refunded_mxn: 0,
    commission_mxn: 1000,
    royalty_base_mxn: 19000,
    royalty_mxn: 1900,
    balance_mxn: 17100,
    iva_pct: 16,
    iva_since: null,
    royalty_pcts: [10],
  })),
  instr_royalty_now: 10,
  instr_my_payouts: {
    closed_through: '2026-11-01',
    owed_mxn: 17100,
    paid_mxn: 7100,
    pending_mxn: 10000,
    months: [{ month: '2026-11-01', owed_mxn: 17100, adjustments_mxn: 0, paid_mxn: 7100 }],
    payouts: [
      {
        month: '2026-11-01',
        amount_mxn: 7100,
        paid_on: '2026-12-05',
        reference: 'Transferencia de prueba 0001',
        voids: false,
      },
    ],
  },
  public_reviews: [
    {
      rating: 5,
      body: 'Reseña de relleno para la prueba.',
      created_at: SINCE,
      updated_at: SINCE,
      display_name: STUDENT.alias,
      average_rating: 4.5,
      review_count: 2,
    },
  ],
  instr_quiz_results: {
    min_attempts: 5,
    quizzes: [
      {
        id: IDS.quiz,
        title: 'Cuestionario de prueba',
        status: 'published',
        scope: 'lesson',
        question_count: 3,
        subject_id: IDS.subjectOne,
        subject_title: COURSE,
        block_title: 'Bloque de prueba A',
        lesson_title: 'Clase principal de prueba',
        attempts: 8,
        students: 6,
        late_attempts: 1,
        calibrating: false,
        average: 72,
      },
    ],
  },
};

/** Va al final. Playwright atiende primero la última ruta registrada, y lo que no es suyo sigue a las demás */
async function serveReads(context: BrowserContext): Promise<void> {
  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (!(name in READS) || request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
        'content-type': 'application/json',
        vary: 'origin',
      },
      body: JSON.stringify(READS[name]),
    });
  });
}

/** Cuántos pixeles se sale la página a lo ancho */
const overflowOf = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

async function checkTabs(page: Page, tabs: readonly Tab[]): Promise<void> {
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  // El teléfono del proyecto más el más angosto y una tableta, o la computadora del proyecto más una angosta
  const widths = size.width < 600 ? [320, 768, size.width] : [1024, size.width];
  for (const { path, label } of tabs) {
    await test.step(path, async () => {
      await page.goto(path);
      // El nombre lleva detrás cuántas cosas esperan, si espera alguna
      await expect(
        label === undefined
          ? page.getByRole('heading', { level: 1 })
          : page.getByRole('tab', { name: new RegExp(`^${label}( \\d+)?$`), selected: true }),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      // Un aviso de error querría decir que se revisa la falla y no la pantalla
      await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
      for (const width of widths) {
        await page.setViewportSize({ ...size, width });
        await expect
          .poll(() => overflowOf(page), { message: `se sale a ${String(width)} px en ${path}` })
          .toBe(0);
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(
        results.violations
          .filter(({ impact }) => impact === 'serious' || impact === 'critical')
          .map(
            ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`,
          ),
        `violaciones serias o críticas de axe en ${path}`,
      ).toEqual([]);
    });
  }
}

test.describe('pestañas de Administración', () => {
  test.beforeEach(async ({ page, context, cloud, courses, adminServers }) => {
    await installContentServer(context, courses);
    await setFlags(page, cloud, {
      courseCart: true,
      courseSupport: true,
      courseReviews: true,
      alumniReviews: true,
    });
    const student = cloud.createUser({
      email: STUDENT.email,
      alias: STUDENT.alias,
      role: 'student',
    });
    courses.know(STUDENT.email);
    adminServers.people.know(STUDENT.email);
    await serveReads(context);
    await signIn(page, cloud, courses, ADMIN, 'admin');
    // Algo en cada cola. Una clase por aprobar, una compra pagada que pide devolución y otra en espera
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
    courses.refunds.push({
      id: '00000000-0000-4000-8000-0000000000f1',
      orderId: paid.id,
      userId: student.id,
      status: 'requested',
      reason: 'Me equivoqué de bloque, es una prueba.',
      note: null,
      requestedAt: new Date().toISOString(),
    });
  });

  for (const [name, tabs] of Object.entries(ADMIN_TABS)) {
    test(`${name}, sin violaciones serias y sin salirse de la pantalla`, async ({ page }) => {
      await checkTabs(page, tabs);
    });
  }
});

test.describe('pestañas del instructor', () => {
  test.beforeEach(async ({ page, context, cloud, courses, adminServers }) => {
    await installContentServer(context, courses);
    await installInstructorServer(context);
    const dates = await installStudentDatesServer(context, cloud, courses, [
      STUDENT.email,
      INSTRUCTOR.email,
    ]);
    await serveReads(context);
    await setFlags(page, cloud, {
      studentDates: true,
      instructorProfiles: true,
      courseSupport: true,
      courseBooking: true,
    });
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    courses.grantAccess(STUDENT.email, { scope: 'subject', targetId: IDS.subjectOne });
    dates.instructorSubjects = [IDS.subjectOne];
    dates.dates.push({
      id: '00000000-0000-4000-8000-0000000000d1',
      email: STUDENT.email,
      kind: 'partial',
      subjectId: IDS.subjectOne,
      day: addDays(studyDayOf(new Date(), 'America/Mexico_City'), 10),
      note: '',
      isPrivate: false,
    });
    await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
    // Su ficha la contesta el servidor de personas
    adminServers.people.know(INSTRUCTOR.email);
  });

  for (const [name, tabs] of Object.entries(INSTRUCTOR_TABS)) {
    test(`${name}, sin violaciones serias y sin salirse de la pantalla`, async ({ page }) => {
      await checkTabs(page, tabs);
    });
  }
});
