// Pregrado, alumna con sesión simulada. El catálogo de cursos, la ficha de un curso, la compra por tarjeta, OXXO y
// SPEI, y la pantalla de resultado en sus estados. Los precios salen del servidor simulado, que es quien los decide.
// Ninguna prueba escribe un monto. Lo comparan con el que dio el servidor, ya con el formato de la app
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { IDS, WORLD_PRICES } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const catalog = t.lanes.catalog.catalog;
const purchase = t.lanes.commerce.purchase;
const result = t.lanes.commerce.result;
const price = (amount: number): string => t.billing.price(amount);

test.describe('catálogo de cursos de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('el catálogo muestra los cursos publicados, con el precio que dio el servidor', async ({
    page,
  }) => {
    await page.goto('/cursos');
    await expect(page.getByRole('heading', { level: 1, name: catalog.title })).toBeVisible();
    const list = page.getByRole('list', { name: catalog.regionLabel });
    const a = list.getByRole('listitem').filter({ hasText: 'Bloque de prueba A' });
    await expect(a).toContainText(price(WORLD_PRICES.block));
    await expect(a).toContainText('Materia de prueba Uno');
    // Un curso sin oferta dice que no se vende, y lo escondido o en borrador no sale
    await expect(
      list.getByRole('listitem').filter({ hasText: 'Bloque de prueba B' }),
    ).toContainText(t.lanes.catalog.card.notForSale);
    await expect(page.getByText('Materia escondida de prueba')).toHaveCount(0);
    await expect(page.getByText('Bloque borrador de prueba')).toHaveCount(0);
  });

  test('si el admin cambia el precio, el catálogo muestra el nuevo', async ({ page, courses }) => {
    const changed = 4321.5;
    courses.setPrice(IDS.productBlockA, changed);
    await page.goto('/cursos');
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Bloque de prueba A' }),
    ).toContainText(price(changed));
  });

  test('elegir una materia filtra el catálogo y la tarjeta lleva a la ficha del curso', async ({
    page,
  }) => {
    await page.goto('/cursos');
    await page
      .getByRole('navigation', { name: catalog.subjectsLabel })
      .getByRole('button', { name: /Materia de prueba Uno/ })
      .click();
    await expect(page).toHaveURL(/\/cursos\?materia=materia-uno$/);
    await page.getByRole('link', { name: 'Bloque de prueba A' }).click();
    await expect(page).toHaveURL(/\/cursos\/materia-uno\/bloque-a$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba A' })).toBeVisible();
  });

  test('la ficha del curso muestra el precio del curso y su temario', async ({ page }) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba A' })).toBeVisible();
    await expect(page.getByRole('region', { name: purchase.regionLabel })).toContainText(
      price(WORLD_PRICES.block),
    );
    await page.getByRole('tab', { name: t.lanes.catalog.detail.tabs.syllabus }).click();
    await expect(page).toHaveURL(/tab=syllabus/);
    await expect(page.getByText('Clase de muestra').first()).toBeVisible();
  });

  test('en teléfono el documento nunca es más ancho que la ventana, en el catálogo ni en la ficha', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
    for (const path of ['/cursos', '/cursos/materia-uno/bloque-a']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const widths = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(widths.scroll, path).toBeLessThanOrEqual(widths.client);
    }
  });

  test('la dirección vieja de la tienda lleva al catálogo nuevo', async ({ page }) => {
    await page.goto('/tienda/materia-uno/bloque-a');
    await expect(page).toHaveURL(/\/cursos\/materia-uno\/bloque-a$/);
    await page.goto('/tienda/materia-uno');
    await expect(page).toHaveURL(/\/cursos\?materia=materia-uno$/);
    await page.goto('/tienda');
    await expect(page).toHaveURL(/\/cursos$/);
  });

  test('un curso que no existe dice que no se encontró', async ({ page }) => {
    await page.goto('/cursos/materia-uno/no-existe');
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.catalog.detail.notFoundTitle }),
    ).toBeVisible();
  });
});

test.describe('compra de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    // La materia completa se compra desde la franja del catálogo
    await page.goto('/cursos?materia=materia-uno');
    await page.getByRole('button', { name: t.lanes.catalog.catalog.wholeSubject.buy }).click();
  });

  test('con tarjeta pide la sesión de pago y sale a la página de pago', async ({
    page,
    courses,
  }) => {
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await panel.getByRole('radio', { name: new RegExp(purchase.methods.card.label) }).check();
    await panel.getByRole('button', { name: purchase.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//);
    await expect(page.getByRole('heading', { name: 'Pago simulado' })).toBeVisible();
    const [call] = courses.callsTo('function', 'create-course-checkout');
    expect(call?.body).toEqual({ productId: IDS.productSubjectOne, method: 'card' });
  });

  for (const method of ['oxxo', 'spei'] as const) {
    test(`con ${method} pide la ficha y muestra la espera del pago`, async ({ page, courses }) => {
      const panel = page.getByRole('region', { name: purchase.regionLabel });
      await panel.getByRole('radio', { name: new RegExp(purchase.methods[method].label) }).check();
      await panel.getByRole('button', { name: purchase.submit }).click();
      await expect(page).toHaveURL(/\/compra\/resultado\?orden=/);
      await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
      await expect(
        page.getByText(method === 'oxxo' ? result.pendingOxxo : result.pendingSpei),
      ).toBeVisible();
      const [call] = courses.callsTo('function', 'create-course-checkout');
      expect(call?.body).toEqual({ productId: IDS.productSubjectOne, method });
    });
  }

  test('si la compra no procede, el aviso lo dice y no se sale a pagar', async ({
    page,
    courses,
  }) => {
    courses.failNext('create-course-checkout', { status: 409, body: { error: 'already_owned' } });
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await panel.getByRole('button', { name: purchase.submit }).click();
    await expect(panel.getByRole('alert')).toHaveText(purchase.failures.already_owned);
    await expect(page).toHaveURL(/\/cursos\?materia=materia-uno$/);
  });

  test('si el servidor se cae, la compra dice que no pudo preparar el pago', async ({
    page,
    courses,
  }) => {
    courses.failNext('create-course-checkout', { status: 500, body: { error: 'boom' } });
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await panel.getByRole('button', { name: purchase.submit }).click();
    await expect(panel.getByRole('alert')).toHaveText(purchase.failures.failed);
    // Y se puede volver a intentar
    await expect(panel.getByRole('button', { name: purchase.submit })).toBeEnabled();
  });
});

test.describe('resultado de la compra', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('pagada con acceso lleva a Mis cursos', async ({ page, courses }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'paid',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.paidTitle })).toBeVisible();
    await expect(page.getByText(result.paidBody)).toBeVisible();
    await page.getByRole('link', { name: result.goToCourses }).click();
    await expect(page).toHaveURL(/\/mis-cursos$/);
  });

  test('pendiente con ficha de OXXO dice hasta cuándo y se actualiza cuando llega el pago', async ({
    page,
    courses,
  }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'pending',
      method: 'oxxo',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
    await expect(page.getByText(result.pendingOxxo)).toBeVisible();
    await expect(page.getByText(result.pendingKeep)).toBeVisible();
    // Llega el pago y la pantalla, que consulta sola, cambia de estado
    courses.setOrderStatus(order.id, 'paid');
    await expect(page.getByRole('heading', { name: result.paidTitle })).toBeVisible({
      timeout: 20_000,
    });
  });

  test('fallida invita a intentar otra vez', async ({ page, courses }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'failed',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}`);
    await expect(page.getByRole('heading', { name: result.failedTitle })).toBeVisible();
    await page.getByRole('link', { name: result.tryAgain }).click();
    await expect(page).toHaveURL(/\/cursos$/);
  });

  test('una orden que no es de la cuenta dice que no se encontró', async ({ page }) => {
    await page.goto('/compra/resultado?orden=00000000-0000-4000-8000-000000000999');
    await expect(page.getByRole('heading', { name: result.notFoundTitle })).toBeVisible();
  });

  test('una compra cancelada desde la página de pago lo dice', async ({ page, courses }) => {
    const order = courses.createOrder(STUDENT.email, {
      productId: IDS.productBlockA,
      status: 'pending',
      method: 'card',
    });
    await page.goto(`/compra/resultado?orden=${order.id}&estado=cancelado`);
    await expect(page.getByRole('heading', { name: result.canceledTitle })).toBeVisible();
  });
});

// El carrito con cupones, detrás de la bandera courseCart. El servidor simulado decide precios y descuentos
test.describe('carrito de pregrado', () => {
  const cart = t.lanes.cart;
  const detail = courseDetailLaneText;

  test.beforeEach(async ({ page, cloud, courses }) => {
    // La bandera se prende como lo hará Ricardo, en platform_settings del servidor, y además en la copia local
    // desde antes de abrir, para que la app no tenga que avisar de una configuración nueva
    cloud.setFeatureFlags({ courseCart: true });
    await page.addInitScript(
      ([key]) => {
        window.localStorage.setItem(key as string, JSON.stringify({ courseCart: true }));
      },
      [FLAGS_KEY],
    );
    await signIn(page, cloud, courses, STUDENT);
  });

  test('se agrega un curso desde su ficha, se aplica un cupón y se paga con el total del servidor', async ({
    page,
    courses,
  }) => {
    // Con el carrito prendido la ficha del bloque lleva a la ficha nueva del curso con esa unidad abierta
    // (láminas 20 y 23 del rediseño de Ricardo), y ahí la unidad se agrega con su propio botón
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(page).toHaveURL(/\/cursos\/materia-uno\?unidad=bloque-a$/);
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page
      .getByRole('link', { name: shellNavText.cart.label(1) })
      .first()
      .click();
    await expect(page).toHaveURL(/\/carrito$/);
    await expect(page.getByRole('heading', { level: 1, name: cart.screen.title })).toBeVisible();
    const summary = page.getByRole('complementary', { name: cart.screen.summaryLabel });
    await expect(summary).toContainText(price(WORLD_PRICES.block));
    await page.getByLabel(cart.coupon.label).fill('prueba10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    await expect(summary.getByText(cart.coupon.applied('PRUEBA10'))).toBeVisible();
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//);
    const [call] = courses.callsTo('function', 'create-cart-checkout');
    expect(call?.body).toMatchObject({
      productIds: [IDS.productBlockA],
      method: 'card',
      couponCode: 'PRUEBA10',
    });
    const [quote] = courses.callsTo('rpc', 'quote_course_cart').slice(-1);
    expect(quote?.body).toMatchObject({ p_products: [IDS.productBlockA], p_coupon: 'PRUEBA10' });
  });

  test('usa sus créditos por invitar, baja el total y la compra los lleva', async ({
    page,
    courses,
  }) => {
    courses.setCredits(30);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await page
      .getByRole('link', { name: shellNavText.cart.label(1) })
      .first()
      .click();
    const summary = page.getByRole('complementary', { name: cart.screen.summaryLabel });
    const use = summary.getByLabel(cart.credits.label);
    await expect(use).not.toBeChecked();
    await expect(summary).toContainText(price(WORLD_PRICES.block));
    await use.check();
    await expect(summary.getByText(cart.summary.credits, { exact: true })).toBeVisible();
    await expect(summary).toContainText(price(WORLD_PRICES.block - 30));
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//);
    const [call] = courses.callsTo('function', 'create-cart-checkout');
    expect(call?.body).toMatchObject({
      useCredits: true,
      expectedTotalCents: (WORLD_PRICES.block - 30) * 100,
    });
  });

  test('debajo del total dice cuánto se ahorra por el paquete y el cupón, y a cuántas clases equivale', async ({
    page,
    courses,
  }) => {
    // La unidad queda con dos clases de pago que sueltas cuestan, cada una, lo mismo que la unidad
    const { lessons, products, prices } = courses.world;
    const sample = lessons.find((row) => row.id === IDS.lessonSample);
    const product = products.find((row) => row.id === IDS.productLessonMain);
    const loose = prices.find((row) => row.productId === IDS.productLessonMain);
    if (!sample || !product || !loose) throw new Error('Falta la clase de prueba');
    const saved = WORLD_PRICES.block;
    const twin = '00000009-0000-4000-8000-000000000099';
    sample.isFreeSample = false;
    loose.amountMxn = saved;
    products.push({ ...product, id: twin, targetId: IDS.lessonSample });
    prices.push({ ...loose, id: '00000009-0000-4000-8000-000000000098', productId: twin });
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    const note = page.getByRole('region', { name: cart.savings.label });
    await expect(note.getByText(cart.savings.total(price(saved)))).toBeVisible();
    await expect(note.getByText(cart.savings.bundle)).toBeVisible();
    await expect(note.getByText(cart.savings.equals(1), { exact: true })).toBeVisible();
    await page.getByLabel(cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    // El servidor de prueba redondea el descuento a pesos
    const coupon = Math.round(WORLD_PRICES.block * 0.1);
    await expect(note.getByText(cart.savings.total(price(saved + coupon)))).toBeVisible();
    await expect(note.getByText(cart.savings.both(price(saved), price(coupon)))).toBeVisible();
    await expect(note.getByText(cart.savings.equalsMore(1), { exact: true })).toBeVisible();
  });

  test('un código que el servidor rechaza se dice y el carrito sigue en pie', async ({ page }) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    await page.getByLabel(cart.coupon.label).fill('AGOTADO');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    await expect(page.getByText(cart.coupon.reasons.exhausted)).toBeVisible();
    await expect(page.getByRole('button', { name: cart.pay.submit })).toBeEnabled();
  });

  test('OXXO se apaga cuando el total pasa del tope del servidor', async ({ page, courses }) => {
    courses.setOxxoMax(1);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    await expect(
      page.getByRole('radio', { name: new RegExp(purchase.methods.oxxo.label) }),
    ).toBeDisabled();
  });

  test('con SPEI queda en espera y el resultado del carrito vacía el carrito cuando llega el pago', async ({
    page,
    courses,
  }) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    await page.getByRole('radio', { name: new RegExp(purchase.methods.spei.label) }).check();
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/\/compra\/resultado\?carrito=/);
    await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
    const order = courses.orders.at(-1);
    if (!order) throw new Error('No se creó la orden');
    courses.setOrderStatus(order.id, 'paid');
    await expect(page.getByRole('heading', { name: result.paidTitle })).toBeVisible({
      timeout: 15_000,
    });
    await page.goto('/carrito');
    await expect(page.getByText(cart.screen.empty.title)).toBeVisible();
  });
});
