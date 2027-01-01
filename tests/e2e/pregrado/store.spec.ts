// Pregrado, alumna con sesión simulada. El catálogo de cursos, la ficha de un curso, la compra por tarjeta, OXXO y
// SPEI, y la pantalla de resultado en sus estados. Los precios salen del servidor simulado, que es quien los decide.
// Ninguna prueba escribe un monto. Lo comparan con el que dio el servidor, ya con el formato de la app
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { addExampleSubject, IDS, WORLD_PRICES } from './support/courseWorld';
import { expect, setFlags, signIn, STUDENT, test } from './support/fixtures';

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

  test('en teléfono la fila de cursos trae a la vista el de la dirección, sin bajar la página', async ({
    page,
    cloud,
    courses,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'pregrado-mobile', 'Solo con el proyecto de teléfono');
    addExampleSubject(courses.world);
    // La lista de cursos junto a la ficha es la de la tienda con carrito, la que está prendida en producción
    await setFlags(page, cloud, { courseCart: true });
    await page.goto('/cursos/biologia-celular-y-molecular');
    const row = page.getByRole('navigation', { name: courseCatalogLaneText.treeTitle });
    const chosen = row.locator('[aria-current="page"]');
    await expect(chosen).toContainText('Biología celular y molecular');
    await expect(chosen).toBeInViewport({ ratio: 1 });
    expect(await row.locator('ul').evaluate((list) => list.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Al tocar uno que ya se ve cambia el curso y la página sigue arriba
    await row.getByRole('link', { name: /Materia de prueba Dos/ }).click();
    await expect(page).toHaveURL(/\/cursos\/materia-dos$/);
    await expect(row.locator('[aria-current="page"]')).toBeInViewport({ ratio: 1 });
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

// La página de pago de Stripe, que Studiare abre apagada (bandera courseStripeHosted)
test.describe('compra de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await setFlags(page, cloud, { courseStripeHosted: true });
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
    // El aviso de que ya lo tienes lleva a Mis cursos
    const alert = panel.getByRole('alert');
    await expect(alert).toContainText(purchase.failures.already_owned);
    await expect(
      alert.getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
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
    await setFlags(page, cloud, { courseCart: true, courseStripeHosted: true });
    await signIn(page, cloud, courses, STUDENT);
  });

  test('se agrega un curso desde su ficha, se aplica un cupón y se paga con el total del servidor', async ({
    page,
    courses,
  }) => {
    // Con el carrito prendido la ficha del bloque lleva a la ficha nueva del curso con esa unidad a la vista, cerrada
    // (láminas 20 y 23 del rediseño de Ricardo), y ahí la unidad se agrega con su propio botón
    await page.goto('/cursos/materia-uno/bloque-a');
    await expect(page).toHaveURL(/\/cursos\/materia-uno\?unidad=bloque-a$/);
    await expect(page.locator('[data-unit="bloque-a"] button[aria-expanded]')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const addUnit = page.getByRole('button', {
      name: detail.units.addUnitLabel('Bloque de prueba A'),
    });
    // La unidad dice su precio antes de agregarla
    await expect(page.locator('[data-unit="bloque-a"] [data-row-price]').first()).toHaveText(
      price(WORLD_PRICES.block),
    );
    await addUnit.click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    // Y ahí mismo se quita, sin ir al carrito
    await page
      .getByRole('button', { name: cart.screen.removeLabel('Bloque de prueba A') })
      .first()
      .click();
    await expect(addUnit).toBeVisible();
    await addUnit.click();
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

  test('el cupón y los créditos juntos dejan el total en 0 y dan el acceso sin abrir ninguna pasarela', async ({
    page,
    courses,
  }) => {
    courses.setCreditRules({ maxSharePercent: 100, minChargeMxn: 10 });
    courses.setCredits(WORLD_PRICES.block);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    const summary = page.getByRole('complementary', { name: cart.screen.summaryLabel });
    await page.getByLabel(cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    await expect(summary.getByText(cart.coupon.applied('PRUEBA10'))).toBeVisible();
    await summary.getByLabel(cart.credits.label).check();
    // Los dos descuentos salen en el resumen, y con el total en 0 ya no se elige forma de pago
    await expect(summary.getByText(cart.summary.discount('PRUEBA10'))).toBeVisible();
    await expect(summary.getByText(cart.summary.credits, { exact: true })).toBeVisible();
    await expect(summary.getByText(cart.pay.freeNote)).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(page.getByRole('button', { name: cart.pay.submit })).toHaveCount(0);
    await page.getByRole('button', { name: cart.pay.confirm }).click();
    await expect(page).toHaveURL(/\/compra\/resultado\?carrito=/);
    await expect(page.getByRole('heading', { name: cart.result.freeTitle })).toBeVisible();
    await expect(page.getByText(cart.result.itemActive)).toBeVisible();
    const sent = courses.callsTo('function', 'create-cart-checkout');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      productIds: [IDS.productBlockA],
      couponCode: 'PRUEBA10',
      useCredits: true,
      expectedTotalCents: 0,
    });
    expect(courses.callsTo('function', 'stripe-checkout')).toHaveLength(0);
    // Quedó pagada en 0 y con su acceso
    const order = courses.orders.at(-1);
    expect(order).toMatchObject({ status: 'paid', chargedMxn: 0 });
    expect(courses.grants.some((grant) => grant.orderId === order?.id)).toBe(true);
    await page.goto('/carrito');
    await expect(page.getByText(cart.screen.empty.title)).toBeVisible();
  });

  test('con sesión el resumen es la caja Tu carrito, con el cupón dentro y sin la nota de ahorro (lámina 8)', async ({
    page,
  }) => {
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    const panel = page.getByRole('heading', { name: detail.cart.title, level: 2 });
    await expect(panel).toBeVisible();
    await expect(page.getByText(cart.pay.refundNote)).toBeVisible();
    await expect(page.getByRole('region', { name: cart.savings.label })).toHaveCount(0);
    await page.getByLabel(cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    // El servidor de prueba redondea el descuento a pesos
    const coupon = Math.round(WORLD_PRICES.block * 0.1);
    await expect(page.getByText(price(WORLD_PRICES.block - coupon)).first()).toBeVisible();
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

// Como abre Studiare. Se cobra con Mercado Pago, y Stripe solo por los botones de Apple Pay y Google Pay
test.describe('pagar, regresar y cambiar el carrito con Mercado Pago', () => {
  const cart = t.lanes.cart;
  const detail = courseDetailLaneText;
  const waiting = purchase.waitingVoucher;

  test.beforeEach(async ({ page, cloud, courses }) => {
    await setFlags(page, cloud, { courseCart: true, courseMercadoPago: true, courseWallets: true });
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/cursos/materia-uno/bloque-a');
    await page
      .getByRole('button', { name: detail.units.addUnitLabel('Bloque de prueba A') })
      .click();
    await expect(page.getByText(detail.units.inCart).first()).toBeVisible();
    await page.goto('/carrito');
    await expect(page.getByRole('button', { name: cart.pay.submit })).toBeEnabled();
  });

  test('no ofrece la tarjeta, el OXXO ni el SPEI de Stripe', async ({ page }) => {
    // Sin la llave publicable de Stripe tampoco salen Apple Pay y Google Pay. Queda Mercado Pago
    await expect(page.getByRole('radio')).toHaveCount(1);
    await expect(
      page.getByRole('radio', { name: new RegExp(purchase.methods.mercadopago.label) }),
    ).toBeChecked();
  });

  test('abre el pago, regresa, pone un cupón y vuelve a pagar. La compra anterior queda cerrada', async ({
    page,
    courses,
  }) => {
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    await page.goBack();
    await expect(page).toHaveURL(/\/carrito$/);
    await page.getByLabel(cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    await expect(page.getByText(cart.coupon.applied('PRUEBA10')).first()).toBeVisible();
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    const calls = courses.callsTo('function', 'create-cart-checkout');
    expect(calls).toHaveLength(2);
    expect(calls[1]?.body).toMatchObject({ method: 'mercadopago', couponCode: 'PRUEBA10' });
    // Una sola compra sigue abierta, la nueva
    expect(courses.orders.map((order) => order.status)).toEqual(['canceled', 'pending']);
  });

  test('una ficha sin pagar no se cancela sola. La alumna la descarta y sigue con la compra nueva', async ({
    page,
    courses,
  }) => {
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    // En Mercado Pago eligió OXXO y sacó su ficha
    const first = courses.checkouts.at(-1);
    if (!first) throw new Error('No se creó la compra');
    first.voucher = true;
    await page.goBack();
    await page.getByLabel(cart.coupon.label).fill('PRUEBA10');
    await page.getByRole('button', { name: cart.coupon.apply }).click();
    await expect(page.getByText(cart.coupon.applied('PRUEBA10')).first()).toBeVisible();
    await page.getByRole('button', { name: cart.pay.submit }).click();
    const notice = page.getByRole('group', { name: waiting.title });
    await expect(notice).toBeVisible();
    await expect(notice.getByText(waiting.paidAlready)).toBeVisible();
    await expect(notice.getByRole('link', { name: waiting.follow })).toHaveAttribute(
      'href',
      `/compra/resultado?carrito=${first.id}`,
    );
    expect(courses.orders.map((order) => order.status)).toEqual(['pending']);
    await notice.getByRole('button', { name: waiting.discard }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    expect(courses.orders.map((order) => order.status)).toEqual(['canceled', 'pending']);
  });

  test('después de Ver ese pago, la ficha se cancela desde la espera o desde Mis compras sin buscar el curso', async ({
    page,
    courses,
  }) => {
    await page.getByRole('button', { name: cart.pay.submit }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    const first = courses.checkouts.at(-1);
    if (!first) throw new Error('No se creó la compra');
    first.voucher = true;

    // Mientras el servidor no haya contestado que sabe cancelar, Mis compras solo lleva a ver el pago
    await page.goto('/cuenta/compras');
    const follow = page.getByRole('link', { name: waiting.follow });
    await expect(follow).toHaveAttribute('href', `/compra/resultado?carrito=${first.id}`);
    await expect(page.getByRole('button', { name: waiting.discard })).toHaveCount(0);

    // En el carrito sale el aviso y la alumna va a ver ese pago
    await page.goto('/carrito');
    await page.getByRole('button', { name: cart.pay.submit }).click();
    const notice = page.getByRole('group', { name: waiting.title });
    await notice.getByRole('link', { name: waiting.follow }).click();
    await expect(page.getByRole('heading', { name: result.pendingTitle })).toBeVisible();
    await expect(page.getByText(waiting.paidAlready)).toBeVisible();

    // Desde la espera regresa al aviso con su curso. Nada se cancela todavía
    await page.getByRole('button', { name: waiting.discard }).click();
    await expect(page).toHaveURL(/\/carrito$/);
    await expect(notice).toBeVisible();
    expect(courses.orders.map((order) => order.status)).toEqual(['pending']);

    // Lo mismo desde Mis compras, y ahí sí la cancela
    await page.goto('/cuenta/compras');
    await page.getByRole('button', { name: waiting.discard }).click();
    await expect(page).toHaveURL(/\/carrito$/);
    await notice.getByRole('button', { name: waiting.discard }).click();
    await expect(page).toHaveURL(/^https:\/\/www\.mercadopago\.com\.mx\//);
    expect(courses.orders.map((order) => order.status)).toEqual(['canceled', 'pending']);
  });
});
