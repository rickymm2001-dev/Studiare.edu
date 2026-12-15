// Pregrado, Administración en una sola pantalla. Se abre cada panel y se hace ahí lo suyo, contra el servidor simulado,
// que revisa el rol en cada llamada como el real. Las direcciones que había antes llevan a su panel. Una alumna que
// entra a esas direcciones no ve el tablero y no se le hace ninguna llamada de administración
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText as people } from '@/i18n/lanes/people';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { pushAlert } from './support/courseServer';
import { ADMIN, expect, signIn, STUDENT, test } from './support/fixtures';

const admin = t.lanes.panels.courseAdmin;
const refunds = t.lanes.commerce.refunds.admin;
const board = boardsText.admin;
const { paths } = panelsNav;

/** El botón que abre y cierra un panel */
const panelButton = (page: Page, title: string) =>
  page.getByRole('heading', { level: 2 }).getByRole('button', { name: new RegExp(`^${title}`) });

/** El renglón de una sección plegable, que es un summary y no un botón */
const fold = (page: Page, title: string) => page.locator('summary').filter({ hasText: title });

const openPerson = async (page: Page) => {
  await page.goto(paths.adminPeople);
  await page.getByRole('textbox', { name: people.search.label }).fill(STUDENT.email);
  await page.getByRole('button', { name: people.search.button, exact: true }).click();
  await page.getByRole('button', { name: people.search.openLabel(STUDENT.alias) }).click();
};

test.describe('tablero de administración', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  test('es una sola pantalla, con los paneles cerrados y sin nada que atender', async ({
    page,
  }) => {
    await page.goto(paths.admin);
    await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    for (const panel of [
      board.panels.courses,
      board.panels.people,
      board.panels.sales,
      board.panels.commissions,
      board.panels.alerts,
      board.panels.settings,
    ]) {
      await expect(panelButton(page, panel.title)).toHaveAttribute('aria-expanded', 'false');
    }
    await expect(page.getByText(board.nothing)).toBeVisible();
    // Cada uno dice cómo va sin abrirse
    await expect(panelButton(page, board.panels.sales.title)).toHaveAccessibleDescription(
      board.status.nothingToSolve,
    );
    await expect(panelButton(page, board.panels.courses.title)).not.toHaveAccessibleDescription(
      board.panels.courses.hint,
    );
  });

  test('personas, quita un acceso dado a mano con su motivo', async ({ page, courses }) => {
    const grant = courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'manual',
    });
    await openPerson(page);
    await fold(page, people.card.access).click();
    await page.getByRole('button', { name: new RegExp(`^${admin.access.revoke} `) }).click();
    await page
      .getByRole('textbox', { name: admin.access.revokeReasonLabel })
      .fill('Prueba del panel');
    await page.getByRole('button', { name: admin.access.revokeConfirm }).click();
    await expect(page.getByText(admin.access.revoked)).toBeVisible();
    expect(courses.grants.find((row) => row.id === grant.id)?.revokedAt).not.toBeNull();
  });

  test('personas, le da el rol de instructor a una alumna', async ({ page, courses }) => {
    await openPerson(page);
    await fold(page, people.role.legend).click();
    await page.getByRole('radio', { name: people.roleName('instructor') }).check();
    await page.getByRole('button', { name: people.role.saveLabel(STUDENT.alias) }).click();
    await page.getByRole('button', { name: people.role.confirm }).click();
    await expect(
      page.getByText(people.role.changed(STUDENT.alias, people.roleName('instructor'))),
    ).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_instructor_role')).toHaveLength(1);
  });

  test('cursos, el botón de nombrar instructor lleva a la persona con su rol ya elegido', async ({
    page,
    courses,
  }) => {
    await page.goto(paths.adminCourses);
    await page.getByRole('link', { name: admin.instructors.name }).click();
    await expect(page).toHaveURL(/\/admin#personas$/);
    await expect(page.getByText(people.naming.hint.instructor)).toBeVisible();
    await page.getByRole('textbox', { name: people.search.label }).fill(STUDENT.email);
    await page.getByRole('button', { name: people.search.button, exact: true }).click();
    await page.getByRole('button', { name: people.search.openLabel(STUDENT.alias) }).click();
    await expect(page.getByRole('radio', { name: people.roleName('instructor') })).toBeChecked();
    await page.getByRole('button', { name: people.role.saveLabel(STUDENT.alias) }).click();
    await page.getByRole('button', { name: people.role.confirm }).click();
    await expect(
      page.getByText(people.role.changed(STUDENT.alias, people.roleName('instructor'))),
    ).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_instructor_role')).toHaveLength(1);
    await page.getByRole('link', { name: people.naming.back.instructor }).click();
    await expect(page).toHaveURL(/\/admin#cursos$/);
  });

  test('ventas, lista la compra de la alumna y filtra por estado', async ({ page, courses }) => {
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockB,
      status: 'pending',
      method: 'oxxo',
    });
    await page.goto(paths.adminSales);
    // Tabla en pantalla ancha y lista de tarjetas en el teléfono, las dos con el mismo título
    const table = page
      .getByRole('table', { name: admin.orders.title })
      .or(page.getByRole('list', { name: admin.orders.title }));
    await expect(table.getByText(admin.orders.statuses.paid)).toBeVisible();
    await expect(table.getByText(admin.orders.statuses.pending)).toBeVisible();
    await page
      .getByRole('combobox', { name: admin.orders.filterLabel })
      .selectOption({ label: admin.orders.statuses.pending });
    await expect(table.getByText(admin.orders.statuses.paid)).toHaveCount(0);
    await expect(table.getByText(admin.orders.statuses.pending)).toBeVisible();
  });

  test('cursos, escribe el precio del curso completo y queda como el vigente de la tienda', async ({
    page,
    courses,
  }) => {
    await page.goto(paths.adminCourses);
    const prices = admin.prices;
    await page.getByRole('textbox', { name: prices.priceFor(prices.wholeCourse) }).fill('1234.5');
    await page.getByRole('button', { name: prices.save(1) }).click();
    await page.getByRole('button', { name: prices.confirm }).click();
    await expect(page.getByText(prices.saved(1))).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_product_price')).toHaveLength(1);
  });

  test('cursos, de la hoja del curso pasa a su contenido y regresa', async ({
    page,
    context,
    courses,
  }) => {
    await installContentServer(context, courses);
    await page.goto(paths.adminCourses);
    await page
      .getByRole('link', {
        name: /^Editar el contenido de/,
      })
      .first()
      .click();
    await expect(page).toHaveURL(/\/instructor\/materias\//);
    await page.getByRole('link', { name: t.lanes.panels.instructor.subject.backToAdmin }).click();
    await expect(page).toHaveURL(/\/admin#cursos$/);
    await expect(panelButton(page, board.panels.courses.title)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  test('promotores, muestra la lista y las comisiones', async ({ page, courses }) => {
    await page.goto('/admin#comisiones');
    await expect(panelButton(page, board.panels.commissions.title)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    // El panel pinta su título antes de pedir la lista, así que la llamada se espera
    await expect
      .poll(() => courses.callsTo('rpc', 'admin_list_promoters').length)
      .toBeGreaterThan(0);
  });

  test('avisos, se anuncia arriba y al atenderlo deja de contar', async ({ page, courses }) => {
    const alert = pushAlert(courses, 'device_switching');
    await page.goto(paths.admin);
    // Con uno solo el enlace ya dice de qué es
    await page.getByRole('link', { name: admin.alerts.kinds.device_switching ?? '' }).click();
    await page
      .getByRole('button', {
        name: admin.alerts.attendFor(admin.alerts.kinds.device_switching ?? ''),
      })
      .click();
    await expect(page.getByText(admin.alerts.attended)).toBeVisible();
    expect(courses.alerts.find((row) => row.id === alert.id)?.resolvedAt).not.toBeNull();
    await expect(page.getByText(board.nothing)).toBeVisible();
  });

  test('ventas, aprueba una devolución pendiente', async ({ page, cloud, courses }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    const user = cloud.userByEmail(STUDENT.email);
    courses.refunds.push({
      id: '00000000-0000-4000-8000-0000000000f1',
      orderId: order.id,
      userId: user?.id ?? '',
      status: 'requested',
      reason: 'Me equivoqué de bloque, es una prueba.',
      note: null,
      requestedAt: new Date().toISOString(),
    });
    await page.goto(paths.admin);
    await page.getByRole('link', { name: board.refunds(1) }).click();
    await expect(page.getByRole('heading', { name: refunds.pendingTitle })).toBeVisible();
    await page.getByRole('button', { name: refunds.approve }).click();
    await expect.poll(() => courses.refunds[0]?.status).toBe('approved');
  });

  test('las direcciones que había antes llevan a su panel', async ({ page }) => {
    for (const [old, now] of Object.entries(MOVED_PANELS)) {
      if (!old.startsWith('/admin')) continue;
      await page.goto(old);
      await expect(page).toHaveURL(new RegExp(`${now}$`));
      await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    }
  });
});

test.describe('una alumna en las direcciones de administración', () => {
  for (const path of ['/admin', '/admin/cursos/accesos', '/admin/cursos/devoluciones']) {
    test(`no ve el tablero en ${path}`, async ({ page, cloud, courses }) => {
      await signIn(page, cloud, courses, STUDENT);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: t.access.adminTitle })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: board.title })).toHaveCount(0);
      expect(courses.calls.filter((call) => call.name.startsWith('admin_'))).toEqual([]);
    });
  }
});
