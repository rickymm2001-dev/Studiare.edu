// Pregrado, panel del administrador. Una acción por sección de /admin/cursos y la pestaña Devoluciones (/admin/cursos/devoluciones), contra el
// servidor simulado, que revisa el rol en cada llamada como el real. Una alumna que entra a esas direcciones no ve el
// panel y no se le hace ninguna llamada de administración
import { t } from '@/i18n/es-MX';
import { IDS } from './support/courseWorld';
import { pushAlert } from './support/courseServer';
import { ADMIN, expect, signIn, STUDENT, test } from './support/fixtures';

const admin = t.lanes.panels.courseAdmin;
const refunds = t.lanes.commerce.refunds.admin;

test.describe('panel de cursos', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  test('accesos, quita un acceso dado a mano con su motivo', async ({ page, courses }) => {
    const grant = courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'manual',
    });
    await page.goto('/admin/cursos/accesos');
    await page.getByRole('textbox', { name: admin.access.searchLabel }).fill(STUDENT.email);
    await page.getByRole('button', { name: admin.access.searchButton }).click();
    await page.getByRole('button', { name: admin.access.choose }).click();
    await page.getByRole('button', { name: new RegExp(`^${admin.access.revoke}`) }).click();
    await page
      .getByRole('textbox', { name: admin.access.revokeReasonLabel })
      .fill('Prueba del panel');
    await page.getByRole('button', { name: admin.access.revokeConfirm }).click();
    await expect(page.getByText(admin.access.revoked)).toBeVisible();
    expect(courses.grants.find((row) => row.id === grant.id)?.revokedAt).not.toBeNull();
  });

  test('compras, lista la orden de la alumna y filtra por estado', async ({ page, courses }) => {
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
    await page.goto('/admin/cursos/compras');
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

  test('productos, agrega un precio nuevo y queda como el vigente de la tienda', async ({
    page,
    courses,
  }) => {
    await page.goto('/admin/cursos/productos');
    // Dentro del contenido, porque el botón de tema de la barra también empieza con Cambiar
    await page
      .getByRole('main')
      .getByRole('button', { name: new RegExp(`^${admin.products.manage}`) })
      .first()
      .click();
    await page.getByRole('textbox', { name: admin.products.priceAmountLabel }).fill('1234.5');
    await page.getByRole('button', { name: admin.products.priceButton }).click();
    await page.getByRole('button', { name: admin.products.priceConfirm }).click();
    await expect(page.getByText(admin.products.priceSaved)).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_product_price')).toHaveLength(1);
  });

  test('instructores, da el rol a una alumna por su correo', async ({ page, courses }) => {
    await page.goto('/admin/cursos/instructores');
    await page.getByRole('textbox', { name: admin.access.searchLabel }).fill(STUDENT.email);
    await page.getByRole('button', { name: admin.access.searchButton }).click();
    await page.getByRole('button', { name: new RegExp(`^${admin.instructors.addButton}`) }).click();
    await expect(page.getByText(admin.instructors.added)).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_instructor_role')).toHaveLength(1);
  });

  test('invitaciones, muestra la tarjeta de promotores', async ({ page, courses }) => {
    await page.goto('/admin/cursos/invitaciones');
    await expect(page.getByRole('heading', { level: 1, name: admin.title })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: t.lanes.referrals.admin.promotersTitle, exact: true }),
    ).toBeVisible();
    // La tarjeta pinta su título antes de pedir la lista, así que la llamada se espera
    await expect
      .poll(() => courses.callsTo('rpc', 'admin_list_promoters').length)
      .toBeGreaterThan(0);
  });

  test('avisos, marca un aviso como atendido', async ({ page, courses }) => {
    const alert = pushAlert(courses, 'device_switching');
    await page.goto('/admin/cursos/avisos');
    await page
      .getByRole('button', {
        name: admin.alerts.attendFor(admin.alerts.kinds.device_switching ?? ''),
      })
      .click();
    await expect(page.getByText(admin.alerts.attended)).toBeVisible();
    expect(courses.alerts.find((row) => row.id === alert.id)?.resolvedAt).not.toBeNull();
  });

  test('devoluciones, aprueba una solicitud pendiente', async ({ page, cloud, courses }) => {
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
    await page.goto('/admin/cursos/devoluciones');
    await expect(page.getByRole('heading', { name: refunds.pendingTitle })).toBeVisible();
    await page.getByRole('button', { name: refunds.approve }).click();
    await expect.poll(() => courses.refunds[0]?.status).toBe('approved');
  });
});

test.describe('una alumna en las direcciones del panel', () => {
  for (const path of [
    '/admin/cursos/accesos',
    '/admin/cursos/compras',
    '/admin/cursos/devoluciones',
  ]) {
    test(`no ve el panel de ${path}`, async ({ page, cloud, courses }) => {
      await signIn(page, cloud, courses, STUDENT);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: t.access.adminTitle })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: admin.title })).toHaveCount(0);
      expect(courses.calls.filter((call) => call.name.startsWith('admin_'))).toEqual([]);
    });
  }
});
