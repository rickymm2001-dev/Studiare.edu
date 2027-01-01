// Pregrado, Administración con su menú a la izquierda. Se abre cada apartado y se hace ahí lo suyo, contra el servidor
// simulado, que revisa el rol en cada llamada como el real. Las direcciones que había antes llevan a su apartado. Una alumna que entra a esas direcciones no ve el tablero y no se le hace ninguna llamada de administración
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { FAILED_EMAILS_PATH } from '@/features/admin/adminPlaces';
import { adminEngagementText as emails } from '@/i18n/adminEngagement';
import { t } from '@/i18n/es-MX';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { cartLaneText } from '@/i18n/lanes/cart';
import { panelDataText } from '@/i18n/lanes/panelData';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText as people } from '@/i18n/lanes/people';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { uiText } from '@/i18n/lanes/ui';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { installContentServer } from './support/contentServer';
import { IDS, type CourseWorld, type ProductKind } from './support/courseWorld';
import { pushAlert } from './support/courseServer';
import { ADMIN, expect, setFlags, signIn, STUDENT, test } from './support/fixtures';
import type { MoneyServer } from './support/moneyServer';
import { chooseSection } from './support/panelMenu';
import { TEST_PEOPLE } from './support/peopleServer';

const admin = t.lanes.panels.courseAdmin;
const refunds = t.lanes.commerce.refunds.admin;
const board = boardsText.admin;
const { sales, byInstructor, royalty, settings, alerts } = adminBoardText;
const { prices, commissions } = admin;
const coupons = cartLaneText.admin;
const surveys = waitlistLaneText.admin;
const { registration } = t.accounts.admin.invitations;
const { paths, adminPanels } = panelsNav;

function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error('Falta un dato de prueba');
  return item;
}
const TEACHER = at(TEST_PEOPLE, 0);
/** Cualquier JPEG del repositorio, que aquí hace de foto */
const PHOTO = new URL('../../../public/demo-media/paco-gyo/m-0010.jpg', import.meta.url);
const PUPIL = at(TEST_PEOPLE, 1);
const nameOf = (person: { full_name: string | null; alias: string | null }) =>
  person.full_name ?? person.alias ?? '';

/** Lo que se ve de un apartado. Los que ya se abrieron siguen puestos, escondidos */
const section = (page: Page, id: string) => page.locator(`[data-panel-section="${id}"]`);

/**
 * Deja a Inicio sin nada que atender. Con precio todo lo publicado que se cobra, y a los promotores sin saldo. Cuesta uno
 * cada cosa, porque aquí solo cuenta que haya precio
 */
function settleHome(world: CourseWorld, money: MoneyServer): void {
  for (const row of money.state.promoters) row.paidMxn = row.earnedMxn;
  const targets: [ProductKind, { id: string }[]][] = [
    ['subject', world.subjects.filter((row) => row.status === 'published')],
    ['block', world.blocks.filter((row) => row.status === 'published')],
    ['lesson', world.lessons.filter((row) => row.status === 'published' && !row.isFreeSample)],
  ];
  const since = '2026-01-01T12:00:00.000Z';
  let n = 0;
  const next = (group: string) => {
    n += 1;
    return `${group}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  };
  for (const [kind, rows] of targets)
    for (const { id: targetId } of rows) {
      let product = world.products.find((row) => row.targetId === targetId);
      if (!product) {
        product = {
          id: next('00000a01'),
          kind,
          targetId,
          plan: null,
          accessMonths: 12,
          visible: false,
          createdAt: since,
        };
        world.products.push(product);
      }
      const { id: productId } = product;
      if (world.prices.some((row) => row.productId === productId)) continue;
      world.prices.push({
        id: next('00000a02'),
        productId,
        amountMxn: 1,
        billing: 'one_time',
        validFrom: since,
      });
    }
}

/** Abre una unidad de la tabla de precios. En el teléfono empiezan cerradas */
async function openUnit(page: Page, unit: string): Promise<void> {
  const toggle = page.getByRole('button', { name: prices.units.toggle(unit) });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}

/** Cuántos pixeles se sale la página a lo ancho */
const overflowOf = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

/** Busca a alguien por su correo y abre su ficha completa desde la tabla */
const openPerson = async (page: Page, email: string, name: string) => {
  await page.goto(paths.adminPeople);
  await page.getByRole('textbox', { name: people.search.label }).fill(email);
  await page.getByRole('button', { name: people.search.button, exact: true }).click();
  await page.getByRole('button', { name: people.table.open(name) }).click();
  await page.getByRole('button', { name: people.drawer.openFile }).click();
  await expect(page.getByRole('heading', { level: 3, name })).toBeFocused();
};

test.describe('tablero de administración', () => {
  test.beforeEach(async ({ page, cloud, courses, adminServers }) => {
    // Los cupones van con la bandera del carrito
    cloud.setFeatureFlags({ courseCart: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ courseCart: true }));
      },
      [FLAGS_KEY],
    );
    cloud.createUser({ email: STUDENT.email, alias: STUDENT.alias, role: 'student' });
    courses.know(STUDENT.email);
    adminServers.people.know(STUDENT.email);
    await signIn(page, cloud, courses, ADMIN, 'admin');
  });

  test('abre en Inicio, sin nada que atender, y el menú se queda al cambiar de apartado', async ({
    page,
    courses,
    adminServers: { money },
  }) => {
    settleHome(courses.world, money);
    await page.goto(paths.admin);
    await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    await expect(page.getByText(board.nothing)).toBeVisible();
    for (const [panel, path] of [
      [board.sections.sales, paths.adminSales],
      [board.sections.settings, paths.adminSettings],
      [board.sections.people, paths.adminPeople],
    ] as const) {
      await chooseSection(page, board.panelsLabel, panel.title);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: panel.title })).toBeVisible();
    }
    // Recargar se queda ahí y atrás regresa al anterior
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: board.sections.people.title }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${paths.adminSettings}$`));
    await chooseSection(page, board.panelsLabel, panelFrameText.home);
    await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
  });

  test('las pestañas de un apartado viven en la dirección, se abren con el teclado y atrás regresa', async ({
    page,
  }) => {
    await page.goto(paths.adminSales);
    // El nombre de la primera lleva detrás cuántas esperan, si espera alguna
    const first = page.getByRole('tab', { name: admin.salesDesk.tabs.toSolve });
    const payments = page.getByRole('tab', { name: board.tabs.payments, exact: true });
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await first.focus();
    // Una por una. Radix mueve el foco después de la tecla, y cuatro seguidas se adelantan y se saltan una
    for (const next of [
      page.getByRole('tab', { name: admin.orders.title, exact: true }),
      page.getByRole('tab', { name: admin.salesDesk.tabs.refunds, exact: true }),
      page.getByRole('tab', { name: admin.salesDesk.tabs.invoices }),
      payments,
    ]) {
      await page.keyboard.press('ArrowRight');
      await expect(next).toBeFocused();
    }
    // Las flechas solo mueven el foco. Nada se abre hasta Enter
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL((url) => url.href.endsWith(paths.adminCommissions));
    await expect(payments).toBeFocused();
    await page.getByRole('button', { name: admin.payments.promoters, exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: board.panels.commissions.title }),
    ).toBeVisible();
    await expect(page).toHaveURL((url) => url.href.endsWith(paths.adminPromoters));
    await page.reload();
    await expect(payments).toHaveAttribute('aria-selected', 'true');
    await page.goBack();
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(new RegExp(`${paths.adminSales}$`));
  });

  test('el buscador lleva a un apartado y a una pestaña del panel', async ({
    page,
    courses,
    adminServers: { money },
  }) => {
    settleHome(courses.world, money);
    await page.goto(paths.admin);
    await expect(page.getByText(board.nothing)).toBeVisible();
    const open = page.getByRole('button', { name: shellNavText.search.title });
    // El teléfono no lleva la barra del título
    test.skip(!(await open.isVisible()), 'Sin buscador en el teléfono');
    await open.click();
    await page.getByRole('combobox', { name: shellNavText.search.title }).fill('bitacora');
    // Los apartados de los paneles bajan al abrir el buscador
    await expect(
      page.getByRole('option', { name: `${board.panelsName}, ${board.tabs.log}` }),
    ).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/ajustes\?tab=bitacora$/);
    await expect(page.getByRole('tab', { name: board.tabs.log })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('Inicio en el teléfono más angosto y Cursos en computadora no se salen de la pantalla', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(paths.admin);
    await expect(page.getByRole('img', { name: new RegExp(`^${sales.title}`) })).toBeVisible();
    await expect(
      page.getByRole('region', { name: byInstructor.title }).getByText(/^Instructora de prueba/),
    ).toBeVisible();
    expect(await overflowOf(page)).toBe(0);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(paths.adminCourses);
    await expect(
      page.getByRole('textbox', { name: prices.priceFor(prices.wholeCourse) }),
    ).toBeVisible();
    expect(await overflowOf(page)).toBe(0);
  });

  test('las ventas por instructor van apiladas si con el menú abierto la tabla no cabe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto(paths.admin);
    await expect(page.getByRole('navigation', { name: board.panelsLabel })).toBeVisible();
    const region = page.getByRole('region', { name: byInstructor.title });
    await expect(region.getByRole('table')).toBeVisible();
    // Lo que se recorre de lado adentro de la caja. La página mide bien y no lo delata
    const sideways = () =>
      region.evaluate((node) =>
        Math.max(
          ...[node, ...node.querySelectorAll('*')].map((one) =>
            getComputedStyle(one).overflowX === 'auto' ? one.scrollWidth - one.clientWidth : 0,
          ),
        ),
      );
    expect(await sideways()).toBe(0);
    await page.evaluate(() => {
      document.documentElement.dataset.size = 'xl';
    });
    await expect(region.getByRole('table')).toHaveCount(0);
    await expect(region.getByText(/^Instructora de prueba/)).toBeVisible();
    await expect(
      region.getByText(byInstructor.columns.balance, { exact: true }).first(),
    ).toBeVisible();
    expect(await sideways()).toBe(0);
    expect(await overflowOf(page)).toBe(0);
    // Con más lugar vuelve la tabla, sin recargar
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect(region.getByRole('table')).toBeVisible();
    expect(await sideways()).toBe(0);
  });

  test('en computadora el menú no se mueve al bajar por el contenido', async ({
    page,
    courses,
    adminServers: { money },
  }) => {
    settleHome(courses.world, money);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(paths.admin);
    const menu = page.getByRole('navigation', { name: board.panelsLabel });
    await expect(page.getByText(board.nothing)).toBeVisible();
    const before = await menu.boundingBox();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    // El navegador puede redondear la posición a fracciones de pixel al desplazarse. Medio pixel no es moverse, un pixel sí
    const after = await menu.boundingBox();
    expect(Math.abs((after?.y ?? -1) - (before?.y ?? -100))).toBeLessThan(1);
  });

  test('en el teléfono el menú es un cajón que se cierra con Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(paths.admin);
    const button = page.getByRole('button', { name: panelFrameText.menu, exact: true });
    await button.click();
    await expect(page.getByRole('dialog', { name: board.panelsLabel })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('la gráfica y la tabla de instructores cambian juntas de periodo', async ({
    page,
    adminServers: { money },
  }) => {
    await page.goto(paths.admin);
    const ranges = page.getByRole('group', { name: uiText.chart.ranges });
    const half = ranges.getByRole('radio', { name: `6M, ${uiText.chart.rangeNames['6M']}` });
    await expect(page.getByRole('img', { name: new RegExp(`^${sales.title}`) })).toBeVisible();
    await half.check();
    await expect(half).toBeChecked();
    await expect
      .poll(() => money.callsTo('admin_sales_series_detail').at(-1)?.args.p_range)
      .toBe('6M');
    // Con la función nueva la de antes ya no se pide
    expect(money.callsTo('admin_sales_series')).toHaveLength(0);
    await expect
      .poll(() => money.callsTo('admin_sales_by_instructor').at(-1)?.args.p_range)
      .toBe('6M');
    // Tabla en pantalla ancha y lista de tarjetas en el teléfono, las dos adentro de su tarjeta
    await expect(
      page.getByRole('region', { name: byInstructor.title }).getByText(/^Instructora de prueba/),
    ).toBeVisible();
  });

  test('si a la base le faltan las funciones nuevas, las ventas y Personas siguen como antes', async ({
    page,
    adminServers: { money, people: directory },
  }) => {
    money.fail('admin_sales_series_detail', { code: 'PGRST202', message: 'panel simulado' });
    directory.forget('admin_list_people_state');
    await page.goto(paths.admin);
    await expect(page.getByRole('img', { name: new RegExp(`^${sales.title}`) })).toBeVisible();
    await expect.poll(() => money.callsTo('admin_sales_series').at(-1)?.args.p_range).toBe('1M');
    await page.goto(paths.adminPeople);
    await expect(
      page.getByRole('button', { name: people.table.open(nameOf(PUPIL)) }),
    ).toBeVisible();
    await expect(page.getByText(panelDataText.people.state.active)).toHaveCount(0);
    expect(directory.callsTo('admin_list_people').length).toBeGreaterThan(0);
  });

  test('configuración tiene su apartado y guarda el registro al final', async ({ page }) => {
    await page.goto(paths.admin);
    await chooseSection(page, board.panelsLabel, board.sections.settings.title);
    await expect(page).toHaveURL(/\/admin\/ajustes$/);
    const screen = section(page, 'ajustes');
    await screen.getByRole('button', { name: registration.closeAction }).click();
    await expect(screen.getByText(settings.pending(1))).toBeVisible();
    await expect(screen.getByText(settings.willClose)).toBeVisible();
    // Antes de guardar no cambia nada
    await expect(screen.getByText(registration.open)).toBeVisible();
    await screen.getByRole('button', { name: settings.save }).click();
    await expect(screen.getByText(settings.saved)).toBeVisible();
    await expect(screen.getByText(registration.closed)).toBeVisible();
  });

  test('un correo fallido en Inicio lleva hasta la lista, no hasta arriba de Ajustes', async ({
    page,
    context,
  }) => {
    const failed = {
      id: '00000000-0000-4000-8000-0000000000f7',
      kind: 'course_purchase',
      created_at: '2026-12-01T15:00:00.000Z',
      attempts: 5,
      last_error: 'Falla de prueba',
      recipient: 'user',
      recipient_alias: STUDENT.alias,
      exhausted: true,
      total: 1,
    };
    await context.route('**/rest/v1/rpc/admin_failed_emails', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') {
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
        body: JSON.stringify([failed]),
      });
    });
    await page.goto(FAILED_EMAILS_PATH);
    const list = section(page, 'ajustes').getByRole('region', { name: emails.failedList.title });
    await expect(list).toBeFocused();
    await expect(list.getByText(emails.failedList.summary(1))).toBeInViewport();
    // Sin cambios no hay barra de guardar tapando la lista
    await expect(page.getByRole('button', { name: settings.save })).toHaveCount(0);
  });

  test('ajustes, Funciones y Reglas van en dos pestañas y la dirección dice cuál', async ({
    page,
  }) => {
    await page.goto(paths.adminSettings);
    await page.getByRole('tab', { name: board.tabs.features, exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/ajustes\?tab=funciones$/);
    const rules = page.getByRole('tab', { name: board.tabs.rules, exact: true });
    await rules.click();
    await expect(page).toHaveURL(/\/admin\/ajustes\?tab=reglas$/);
    await page.reload();
    await expect(rules).toHaveAttribute('aria-selected', 'true');
  });

  test('pagos, la regalía de la plataforma se cambia en su cajón y pide confirmar', async ({
    page,
    adminServers: { money },
  }) => {
    const { platform } = royaltyTaxesText;
    await page.goto(paths.adminCommissions);
    await page.getByRole('button', { name: platform.title }).click();
    const drawer = page.getByRole('dialog', { name: platform.title });
    await drawer.getByRole('textbox', { name: royalty.pctOf(1) }).fill('7');
    await expect(drawer.getByText(platform.unsaved)).toBeVisible();
    await drawer.getByRole('button', { name: platform.save }).click();
    // Antes de confirmar no cambia nada
    expect(money.callsTo('admin_set_royalty')).toHaveLength(0);
    await drawer.getByRole('button', { name: platform.confirm }).click();
    await expect(page.getByText(platform.saved)).toBeVisible();
    expect(money.state.royalty.at(-1)?.shares.map((share) => share.pct)).toEqual([7, 4]);
  });

  test('personas, quita un acceso dado a mano con su motivo', async ({ page, courses }) => {
    const grant = courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'manual',
    });
    // La ficha de una alumna ya trae sus cursos abiertos
    await openPerson(page, STUDENT.email, STUDENT.alias);
    await page.getByRole('button', { name: new RegExp(`^${admin.access.revoke} `) }).click();
    await page
      .getByRole('textbox', { name: admin.access.revokeReasonLabel })
      .fill('Prueba del panel');
    await page.getByRole('button', { name: admin.access.revokeConfirm }).click();
    await expect(page.getByText(admin.access.revoked)).toBeVisible();
    expect(courses.grants.find((row) => row.id === grant.id)?.revokedAt).not.toBeNull();
  });

  test('personas, le da el rol de instructor a una alumna desde su ficha', async ({
    page,
    courses,
  }) => {
    await openPerson(page, STUDENT.email, STUDENT.alias);
    const role = page.getByRole('combobox', { name: people.table.roleOf(STUDENT.alias) });
    await role.selectOption({ label: people.roleName('instructor') });
    await page.getByRole('button', { name: people.role.confirm }).click();
    await expect(
      page.getByText(people.role.changed(STUDENT.alias, people.roleName('instructor'))),
    ).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_instructor_role')).toHaveLength(1);
    await expect(role.locator('option:checked')).toHaveText(people.roleName('instructor'));
    // Ya se le puede dar un curso desde Cursos y precios
    const course = 'Materia de prueba Uno';
    await page.goto('/');
    await page.goto(paths.adminCourses);
    await page
      .getByRole('combobox', { name: admin.instructors.ownerLabelFor(course) })
      .selectOption({ label: STUDENT.alias });
    await page.getByRole('button', { name: admin.instructors.assignFor(course) }).click();
    await expect(page.getByText(admin.instructors.assigned)).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_assign_subject_instructor')).toHaveLength(1);
  });

  test('personas, marcar la casilla la nombra promotora con la comisión normal', async ({
    page,
    courses,
  }) => {
    await openPerson(page, STUDENT.email, STUDENT.alias);
    await page.getByRole('checkbox', { name: people.table.promoterOf(STUDENT.alias) }).click();
    await page.getByRole('button', { name: people.promoter.addConfirm }).click();
    await expect(page.getByText(people.promoter.added(STUDENT.alias))).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_promoter')).toHaveLength(1);
  });

  test('personas, libera un solo dispositivo', async ({ page, adminServers }) => {
    await openPerson(page, PUPIL.email ?? '', nameOf(PUPIL));
    await page.getByRole('tab', { name: people.card.tabs.account }).click();
    const [first, second] = adminServers.people.devices.get(PUPIL.user_id) ?? [];
    await page
      .getByRole('button', { name: people.device.releaseFor(first?.label ?? ''), exact: true })
      .click();
    await page.getByRole('button', { name: people.device.confirm }).click();
    await expect(page.getByText(people.device.released(first?.label ?? ''))).toBeVisible();
    expect(first?.removed_at).not.toBeNull();
    expect(second?.removed_at).toBeNull();
  });

  test('personas, la semblanza de un instructor se anuncia arriba, se autoriza y se pide otra foto', async ({
    page,
    adminServers,
  }) => {
    const file = adminServers.people.files.get(TEACHER.user_id);
    if (!file) throw new Error('Falta la ficha de prueba');
    file.bio_state = 'review';
    file.photo_path = '00000000-0000-4000-8000-00000000f070/photo.jpg';
    file.photo_state = 'approved';
    adminServers.people.photos.set(file.photo_path, await readFile(PHOTO));
    await page.goto(paths.admin);
    await page.getByRole('link', { name: board.profiles(1) }).click();
    await page.getByRole('button', { name: people.table.open(nameOf(TEACHER)) }).click();
    await page.getByRole('button', { name: people.drawer.openFile }).click();
    // La foto vive en otro sitio, que la política de la app no deja pintar. Se baja y se pinta desde la memoria
    const photo = page.locator('img[src^="blob:"]');
    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: people.file.bio.approve }).click();
    await expect(page.getByText(people.file.bio.approvedNote)).toBeVisible();
    expect(file.bio_state).toBe('approved');
    // Ya no espera nada, así que el menú deja de contarlo
    await expect(page.getByText(panelFrameText.pending(1))).toHaveCount(0);
    await page.getByRole('button', { name: people.file.photo.request }).click();
    await expect(page.getByText(people.file.photo.requestedNote)).toBeVisible();
    expect(adminServers.people.requests).toEqual([{ userId: TEACHER.user_id, part: 'photo' }]);
  });

  test('cursos, el enlace para dar el rol de instructor lleva a Personas y de regreso', async ({
    page,
    courses,
  }) => {
    await page.goto(paths.adminCourses);
    await page.getByRole('link', { name: prices.newCourseLink }).click();
    await expect(page).toHaveURL(/\/admin\/personas$/);
    await expect(page.getByText(people.naming.hint.instructor)).toBeVisible();
    // Al nombrar, el renglón abre la ficha directo
    await page.getByRole('button', { name: people.table.open(STUDENT.alias) }).click();
    await page
      .getByRole('combobox', { name: people.table.roleOf(STUDENT.alias) })
      .selectOption({ label: people.roleName('instructor') });
    await page.getByRole('button', { name: people.role.confirm }).click();
    await expect(
      page.getByText(people.role.changed(STUDENT.alias, people.roleName('instructor'))),
    ).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_instructor_role')).toHaveLength(1);
    await page.getByRole('link', { name: people.naming.back.instructor }).click();
    await expect(page).toHaveURL(/\/admin\/cursos$/);
  });

  test('cursos, un administrador queda como instructor sin dejar de administrar, y Crear perfil abre su ficha', async ({
    page,
    cloud,
    courses,
    adminServers,
  }) => {
    const owners = admin.instructors;
    const me = adminServers.people.know(ADMIN.email);
    const title = at(
      courses.world.subjects.filter((row) => row.id === IDS.subjectOne),
      0,
    ).title;
    await page.goto(paths.adminCourses);
    await page
      .getByRole('combobox', { name: owners.ownerLabelFor(title) })
      .selectOption({ label: ADMIN.alias });
    await page.getByRole('button', { name: owners.assignFor(title) }).click();
    await expect(page.getByText(owners.assigned)).toBeVisible();
    expect(courses.world.subjects.find((row) => row.id === IDS.subjectOne)?.instructorId).toBe(
      me.user_id,
    );
    expect(cloud.userByEmail(ADMIN.email)?.role).toBe('admin');
    await page.getByRole('button', { name: prices.courseMenu(title) }).click();
    await page.getByRole('menuitem', { name: owners.createProfile }).click();
    await expect(page).toHaveURL(/\/admin\/personas$/);
    await expect(page.getByRole('heading', { level: 3, name: ADMIN.alias })).toBeVisible();
    await expect(page.getByRole('tab', { name: people.card.staffFile })).toBeVisible();
    await expect(page.getByRole('region', { name: people.file.bio.title })).toBeVisible();
  });

  test('personas, desde su propio renglón un administrador va a nombrarse instructor en un curso', async ({
    page,
    adminServers,
  }) => {
    adminServers.people.know(ADMIN.email);
    await page.goto(paths.adminPeople);
    await page.getByRole('button', { name: people.table.open(ADMIN.alias) }).click();
    await page.getByRole('button', { name: people.drawer.openFile }).click();
    await page.getByRole('link', { name: people.role.teachFor(ADMIN.alias) }).click();
    await expect(page).toHaveURL(/\/admin\/cursos$/);
    await expect(page.getByRole('combobox', { name: /Instructor/ }).first()).toBeVisible();
  });

  test('cuenta, el menú de un administrador lleva al panel del instructor', async ({
    page,
    context,
    courses,
  }) => {
    await installContentServer(context, courses);
    await page.goto(paths.admin);
    await page.getByRole('button', { name: /^Cuenta( de .+)?$/ }).click();
    await page.getByRole('link', { name: panelsNav.instructor.nav }).click();
    await expect(page).toHaveURL(/\/instructor$/);
    await expect(
      page.getByRole('heading', { level: 1, name: boardsText.instructor.title }),
    ).toBeVisible();
  });

  test('cursos, un administrador crea un curso a su nombre desde el panel del instructor', async ({
    page,
    context,
    courses,
  }) => {
    const copy = t.lanes.panels.instructor.subjects;
    await installContentServer(context, courses);
    await page.goto(paths.adminCourses);
    await page.getByRole('link', { name: prices.newCourseOwnLink }).click();
    await expect(page).toHaveURL(/\/instructor\/cursos$/);
    const name = page.getByLabel(copy.createTitle);
    await expect(name.or(page.getByRole('button', { name: copy.newButton }))).toBeVisible();
    if (!(await name.isVisible())) await page.getByRole('button', { name: copy.newButton }).click();
    await name.fill('Curso de prueba del administrador');
    await page.getByRole('button', { name: copy.createButton }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Curso de prueba del administrador' }),
    ).toBeVisible();
  });

  test('cursos, escribe el precio del curso completo y queda como el vigente de la tienda', async ({
    page,
    courses,
  }) => {
    await page.goto(paths.adminCourses);
    await page.getByRole('textbox', { name: prices.priceFor(prices.wholeCourse) }).fill('1234.5');
    await page.getByRole('button', { name: prices.save(1) }).click();
    await page.getByRole('button', { name: prices.confirm }).click();
    await expect(page.getByText(prices.saved(1))).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_product_price')).toHaveLength(1);
  });

  test('cursos, la suma cuenta solo lo que se vende y dice qué clases deja fuera', async ({
    page,
    courses,
  }) => {
    // Una clase oculta que conserva su precio, junto a una de muestra y otra de paga
    const { lessons, products, prices: amounts, blocks } = courses.world;
    const main = lessons.find((row) => row.id === IDS.lessonMain);
    const unit = blocks.find((row) => row.id === main?.blockId);
    const sold = products.find((row) => row.id === IDS.productLessonMain);
    const amount = amounts.find((row) => row.productId === IDS.productLessonMain);
    if (!main || !unit || !sold || !amount) throw new Error('falta el catálogo de prueba');
    const hidden = '00000009-0000-4000-8000-000000000097';
    const product = '00000009-0000-4000-8000-000000000096';
    lessons.push({ ...main, id: hidden, title: 'Clase oculta de prueba', status: 'hidden' });
    products.push({ ...sold, id: product, targetId: hidden });
    amounts.push({ ...amount, id: '00000009-0000-4000-8000-000000000095', productId: product });

    await page.goto(paths.adminCourses);
    const left = prices.sum.note(1, 3, [prices.sum.samples(1), prices.sum.hidden(1)]);
    await expect(page.getByText(left)).toBeVisible();
    // En el teléfono la suma va en el menú del renglón
    const sum = page.getByRole('button', { name: prices.useSumFor(unit.title) });
    if (await sum.isVisible()) await sum.click();
    else {
      await page.getByRole('button', { name: prices.rowMenu(unit.title) }).click();
      await page.getByRole('menuitem', { name: prices.useSumFor(unit.title) }).click();
    }
    // En reposo el precio se lee con miles y centavos
    await expect(page.getByRole('textbox', { name: prices.priceFor(unit.title) })).toHaveValue(
      amount.amountMxn.toLocaleString('es-MX', { minimumFractionDigits: 2 }),
    );
    await openUnit(page, unit.title);
    await expect(
      page.getByRole('textbox', { name: prices.priceFor('Clase de muestra de prueba') }),
    ).toHaveAttribute('placeholder', prices.samplePrice);
  });

  test('cursos, un borrador de precios se guarda sin cambiar lo que se cobra', async ({
    page,
    courses,
    adminServers: { approval },
  }) => {
    await page.goto(paths.adminCourses);
    const price = page.getByRole('textbox', { name: prices.priceFor(prices.wholeCourse) });
    await price.fill('1234.5');
    await page.getByRole('button', { name: prices.draft.save }).click();
    await expect(page.getByText(prices.draft.saved)).toBeVisible();
    expect(courses.callsTo('rpc', 'admin_set_product_price')).toHaveLength(0);
    expect(approval.drafts.get(IDS.subjectOne)?.rows).toHaveLength(1);
    await page.reload();
    await expect(price).toHaveValue('1,234.50');
    await page.getByRole('button', { name: prices.draft.discard }).click();
    await expect(price).not.toHaveValue('1,234.50');
    expect(approval.drafts.size).toBe(0);
  });

  test('cursos, una clase nueva se anuncia arriba y se aprueba en la pestaña Por aprobar', async ({
    page,
    courses,
    adminServers: { approval, money },
  }) => {
    const title = 'Clase principal de prueba';
    settleHome(courses.world, money);
    approval.submit('lesson', IDS.lessonMain);
    await page.goto(paths.admin);
    await page.getByRole('link', { name: board.approvals(1) }).click();
    await expect(page).toHaveURL((url) => url.href.endsWith(paths.adminApprovals));
    // La pestaña dice cuántas esperan
    await expect(
      page.getByRole('tab', { name: `${board.tabs.approvals} 1`, exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: admin.approvals.approveFor(title) }).click();
    // Publica, así que antes dice qué es y cuánto cuesta
    const asked = page.getByRole('alertdialog', { name: admin.approvals.confirm.title(title) });
    await expect(asked.getByText('Materia de prueba Uno')).toBeVisible();
    expect(approval.statusOf('lesson', IDS.lessonMain)).toBe('pending');
    await asked.getByRole('button', { name: admin.approvals.confirm.yes }).click();
    await expect(page.getByText(prices.approved(title, 1))).toBeVisible();
    expect(approval.statusOf('lesson', IDS.lessonMain)).toBe('published');
    await chooseSection(page, board.panelsLabel, panelFrameText.home);
    await expect(page.getByText(board.nothing)).toBeVisible();
  });

  test('cursos, una clase sin precio no se aprueba y dice cuál falta, salvo que sea de muestra', async ({
    page,
    adminServers: { approval },
  }) => {
    const title = 'Clase del bloque B de prueba';
    approval.submit('lesson', IDS.lessonB);
    await page.goto(paths.adminCourses);
    await openUnit(page, 'Bloque de prueba B');
    const approve = page.getByRole('button', { name: prices.approveFor(title) });
    await approve.click();
    await expect(page.getByText(prices.approveMissing([title]))).toBeVisible();
    expect(approval.statusOf('lesson', IDS.lessonB)).toBe('pending');
    await page.getByRole('checkbox', { name: prices.sampleFor(title) }).click();
    await expect(page.getByText(prices.sampleOn(title))).toBeVisible();
    await approve.click();
    await expect(page.getByText(prices.approved(title, 1))).toBeVisible();
    expect(approval.statusOf('lesson', IDS.lessonB)).toBe('published');
  });

  test('cursos, ocultar un curso lo quita de la tienda y ponerlo público lo regresa', async ({
    page,
    context,
    courses,
  }) => {
    await installContentServer(context, courses);
    const course = courses.world.subjects.find((row) => row.id === IDS.subjectOne);
    if (!course) throw new Error('Falta el curso de prueba');
    const inStore = page.getByRole('link', { name: new RegExp(course.title) });
    await page.goto(paths.adminCourses);
    const open = page.getByRole('switch', { name: prices.visibility.public });
    await expect(open).toBeChecked();
    await open.click();
    await page.getByRole('button', { name: prices.visibility.hide }).click();
    await expect(page.getByText(prices.visibility.nowHidden(course.title))).toBeVisible();
    await expect(open).not.toBeChecked();
    expect(course.status).toBe('hidden');
    await page.goto(shellNavText.paths.catalog);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(inStore).toHaveCount(0);

    await page.goto(paths.adminCourses);
    await page
      .getByRole('navigation', { name: prices.coursesTitle })
      .getByRole('button', { name: new RegExp(course.title) })
      .click();
    await open.click();
    await expect(page.getByText(prices.visibility.nowPublic(course.title))).toBeVisible();
    expect(course.status).toBe('published');
    await page.goto(shellNavText.paths.catalog);
    await expect(inStore.first()).toBeVisible();
  });

  test('cursos, una clase se oculta desde su menú, queda marcada y se vuelve a mostrar igual', async ({
    page,
    context,
    courses,
  }) => {
    await installContentServer(context, courses);
    const title = 'Clase principal de prueba';
    const lesson = courses.world.lessons.find((row) => row.id === IDS.lessonMain);
    if (!lesson) throw new Error('Falta la clase de prueba');
    await page.goto(paths.adminCourses);
    await openUnit(page, 'Bloque de prueba A');
    const more = page.getByRole('button', { name: prices.rowMenu(title) });
    await more.click();
    await page.getByRole('menuitem', { name: prices.hiding.hideFor(title) }).click();
    await expect(page.getByText(prices.hiding.hidden(title))).toBeVisible();
    await expect(page.getByText(prices.hiding.badge, { exact: true })).toBeVisible();
    await expect(page.getByText(prices.hiding.alert(1))).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: prices.coursesTitle })
        .getByText(prices.status.hiddenLessons(1)),
    ).toBeVisible();
    expect(lesson.status).toBe('hidden');

    await more.click();
    await page.getByRole('menuitem', { name: prices.hiding.showFor(title) }).click();
    await expect(page.getByText(prices.hiding.shown(title))).toBeVisible();
    await expect(page.getByText(prices.hiding.badge, { exact: true })).toHaveCount(0);
    expect(lesson.status).toBe('published');
  });

  test('cursos, el nombre de una clase abre su contenido y se regresa al panel', async ({
    page,
    context,
    courses,
  }) => {
    await installContentServer(context, courses);
    await page.goto(paths.adminCourses);
    await openUnit(page, 'Bloque de prueba A');
    await page
      .getByRole('link', { name: prices.openContentFor('Clase principal de prueba') })
      .click();
    // La clase tiene su pantalla. De ahí se vuelve a su curso, y el curso sabe que se llegó desde el panel
    const { lessonScreen, subject } = t.lanes.panels.instructor;
    await expect(page).toHaveURL(/\/instructor\/materias\/[^/]+\/clases\/[^/]+$/);
    await page.getByRole('link', { name: lessonScreen.back('Materia de prueba Uno') }).click();
    await expect(page).toHaveURL(/\/instructor\/materias\/[^/]+$/);
    await page.getByRole('link', { name: subject.backToAdmin }).click();
    await expect(page).toHaveURL(/\/admin\/cursos$/);
    await expect(
      page.getByRole('heading', { level: 1, name: board.sections.courses.title }),
    ).toBeVisible();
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
    await page.goto(paths.adminOrders);
    // Tabla en pantalla ancha y lista de tarjetas en el teléfono, las dos con el mismo título
    const table = page
      .getByRole('table', { name: admin.orders.title })
      .or(page.getByRole('list', { name: admin.orders.title }));
    await expect(table.getByText(admin.orders.statuses.paid)).toBeVisible();
    await expect(table.getByText(admin.orders.statuses.pending)).toBeVisible();
    await page.getByRole('button', { name: admin.orders.search.more }).click();
    await page
      .getByRole('combobox', { name: admin.orders.search.statusLabel })
      .selectOption({ label: admin.orders.statuses.pending });
    await expect(table.getByText(admin.orders.statuses.paid)).toHaveCount(0);
    await expect(table.getByText(admin.orders.statuses.pending)).toBeVisible();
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
    const asked = page.getByRole('alertdialog', { name: admin.confirms.approveRefund.title });
    await expect(asked).toBeVisible();
    expect(courses.refunds[0]?.status).toBe('requested');
    await asked.getByRole('button', { name: admin.confirms.approveRefund.confirm }).click();
    await expect.poll(() => courses.refunds[0]?.status).toBe('approved');
  });

  test('cupones, edita los usos de un cupón y después lo elimina', async ({
    page,
    adminServers: { money },
  }) => {
    await page.goto(`${paths.admin}/${adminPanels.coupons}`);
    const more = page.getByRole('button', { name: admin.couponList.menuFor('PRUEBA10') });
    await more.click();
    await page.getByRole('menuitem', { name: coupons.editLabel('PRUEBA10') }).click();
    const form = page.getByRole('form', { name: coupons.form.editTitle('PRUEBA10') });
    // A qué se aplica se lee completo. Junto a los demás datos quedaba de unos 60 px
    const targets = form.getByRole('button', { name: new RegExp(`^${coupons.form.targets}`) });
    await expect.poll(async () => (await targets.boundingBox())?.width ?? 0).toBeGreaterThan(280);
    await form.getByRole('textbox', { name: coupons.form.uses, exact: true }).fill('250');
    await form.getByRole('button', { name: coupons.form.save }).click();
    await expect(page.getByText(coupons.updated('PRUEBA10'))).toBeVisible();
    expect(money.state.coupons[0]?.maxRedemptions).toBe(250);
    await more.click();
    await page.getByRole('menuitem', { name: coupons.removeLabel('PRUEBA10') }).click();
    await page.getByRole('button', { name: coupons.removeConfirm }).click();
    await expect(page.getByText(coupons.removed('PRUEBA10'))).toBeVisible();
    await expect(page.getByText(coupons.empty)).toBeVisible();
  });

  test('promotores, registra el pago de todo el saldo con su referencia', async ({
    page,
    adminServers: { money },
  }) => {
    const name = at(money.state.promoters, 0).alias;
    await page.goto(paths.adminPromoters);
    await page.getByRole('button', { name: commissions.payFor(name) }).click();
    await page.getByRole('button', { name: commissions.payConfirm }).click();
    await expect(page.getByText(commissions.referenceRequired)).toBeVisible();
    expect(money.callsTo('admin_pay_promoter')).toHaveLength(0);
    await page.getByRole('textbox', { name: commissions.referenceLabel }).fill('PRUEBA-001');
    await page.getByRole('button', { name: commissions.payConfirm }).click();
    await expect(page.getByText(commissions.paid)).toBeVisible();
    expect(money.callsTo('admin_pay_promoter')).toHaveLength(1);
    await expect(page.getByText(board.status.nothingToPay)).toBeVisible();
  });

  test('encuestas, abre la lista de registros y apaga la encuesta', async ({
    page,
    adminServers: { money },
  }) => {
    const title = 'Próximo curso de prueba';
    await page.goto(`${paths.admin}/${adminPanels.waitlist}`);
    await page.getByRole('button', { name: surveys.openEntries(2, title) }).click();
    const entries = page.getByRole('region', { name: surveys.entriesTitle(title) });
    await expect(entries.getByText('registro1@prueba.invalid')).toBeVisible();
    const download = page.waitForEvent('download');
    await entries.getByRole('button', { name: surveys.csv }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
    await page.getByRole('switch', { name: admin.surveys.activeFor(title) }).click();
    await expect(page.getByText(surveys.deactivated(title))).toBeVisible();
    expect(money.state.upcoming[0]?.active).toBe(false);
  });

  test('encuestas, una nueva nace apagada', async ({ page, adminServers: { money } }) => {
    const title = 'Otro curso de prueba';
    await page.goto(`${paths.admin}/${adminPanels.waitlist}`);
    await page.getByRole('button', { name: surveys.newSurvey }).click();
    const form = page.getByRole('form', { name: surveys.surveyForm.newTitle });
    await form.getByRole('textbox', { name: surveys.surveyForm.title }).fill(title);
    await form.getByRole('button', { name: surveys.surveyForm.save }).click();
    await expect(page.getByText(surveys.created(title))).toBeVisible();
    expect(money.state.upcoming.find((row) => row.title === title)?.active).toBe(false);
  });

  test('avisos, se anuncia arriba y al atenderlo deja de contar', async ({
    page,
    courses,
    adminServers: { money },
  }) => {
    settleHome(courses.world, money);
    const kind = admin.alerts.kinds.device_switching ?? '';
    const alert = pushAlert(courses, 'device_switching');
    await page.goto(paths.admin);
    // Con uno solo el enlace ya dice de qué es. Abre el apartado de Avisos
    await page.getByRole('link', { name: kind }).click();
    const list = section(page, 'avisos');
    await expect(list.getByRole('link', { name: alerts.fix.person })).toBeVisible();
    await list.getByRole('button', { name: admin.alerts.attendFor(kind) }).click();
    // Atender no se deshace, así que pide confirmar
    await list.getByRole('button', { name: admin.alerts.attendConfirm.confirm }).click();
    await expect(list.getByText(admin.alerts.attended)).toBeVisible();
    expect(courses.alerts.find((row) => row.id === alert.id)?.resolvedAt).not.toBeNull();
    await chooseSection(page, board.panelsLabel, panelFrameText.home);
    await expect(page.getByText(board.nothing)).toBeVisible();
  });

  test('las direcciones que había antes llevan a su apartado', async ({ page, cloud }) => {
    // Reseñas y Blog salen con su bandera, apagada en este build y en el servidor simulado. Apagada, el apartado no existe
    // y su dirección sigue a Inicio, así que se prenden para que cada dirección vieja tenga a dónde llegar
    await setFlags(page, cloud, { courseCart: true, courseReviews: true, blog: true });
    for (const [old, now] of Object.entries(MOVED_PANELS)) {
      if (!old.startsWith('/admin')) continue;
      await page.goto(old);
      await expect(page).toHaveURL((url) => url.href.endsWith(now));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // Con el título puesto el marco ya decidió a dónde va la dirección, así que se revisa otra vez después de pintarlo
      await expect(page).toHaveURL((url) => url.href.endsWith(now));
    }
  });

  test('la dirección vieja de un apartado apagado lleva a Inicio', async ({ page, cloud }) => {
    // Con courseReviews apagada en el servidor y en la copia del navegador, y sin las otras dos pestañas, Comunidad no existe
    await setFlags(page, cloud, {
      courseCart: true,
      courseReviews: false,
      courseSupport: false,
      alumniReviews: false,
    });
    await page.goto('/admin/cursos/resenas');
    await expect(page.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${paths.admin}$`));
  });
});

test.describe('una alumna en las direcciones de administración', () => {
  for (const path of ['/admin', '/admin/cursos/accesos', '/admin/cursos/devoluciones']) {
    test(`no ve el tablero en ${path}`, async ({ page, cloud, courses, adminServers }) => {
      await signIn(page, cloud, courses, STUDENT);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: t.access.adminTitle })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: board.title })).toHaveCount(0);
      const { approval, people: directory, money } = adminServers;
      const calls = [...courses.calls, ...approval.calls, ...directory.calls, ...money.calls];
      expect(calls.filter((call) => call.name.startsWith('admin_'))).toEqual([]);
    });
  }
});
