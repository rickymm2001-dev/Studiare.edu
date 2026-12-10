// Pregrado, alumna con sesión simulada. La tienda, la ficha de una materia y de un bloque, la compra por tarjeta, OXXO y
// SPEI, y la pantalla de resultado en sus estados. Los precios salen del servidor simulado, que es quien los decide.
// Ninguna prueba escribe un monto. Lo comparan con el que dio el servidor, ya con el formato de la app
import { t } from '@/i18n/es-MX';
import { IDS, WORLD_PRICES } from './support/courseWorld';
import { expect, signIn, STUDENT, test } from './support/fixtures';

const store = t.lanes.content.store;
const purchase = t.lanes.commerce.purchase;
const result = t.lanes.commerce.result;
const price = (amount: number): string => t.billing.price(amount);

test.describe('tienda de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('la tienda muestra lo publicado, con el precio que dio el servidor', async ({ page }) => {
    await page.goto('/tienda');
    await expect(page.getByRole('heading', { level: 1, name: store.title })).toBeVisible();
    const one = page.getByRole('listitem').filter({ hasText: 'Materia de prueba Uno' });
    await expect(one).toContainText(price(WORLD_PRICES.subject));
    await expect(one).toContainText(store.counts(2, 3));
    // Una materia sin oferta dice que no se vende, y lo escondido o en borrador no sale
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Materia de prueba Dos' }),
    ).toContainText(store.notForSale);
    await expect(page.getByText('Materia escondida de prueba')).toHaveCount(0);
    await expect(page.getByText('Bloque borrador de prueba')).toHaveCount(0);
  });

  test('si el admin cambia el precio, la tienda muestra el nuevo', async ({ page, courses }) => {
    const changed = 4321.5;
    courses.setPrice(IDS.productSubjectOne, changed);
    await page.goto('/tienda');
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Materia de prueba Uno' }),
    ).toContainText(price(changed));
  });

  test('la ficha de la materia lista sus bloques y la compra de la materia completa', async ({
    page,
  }) => {
    await page.goto('/tienda');
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Materia de prueba Uno' })
      .getByRole('link', { name: store.seeDetails })
      .click();
    await expect(page).toHaveURL(/\/tienda\/materia-uno$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Materia de prueba Uno' }),
    ).toBeVisible();
    const panel = page.getByRole('region', { name: purchase.regionLabel });
    await expect(panel).toContainText(price(WORLD_PRICES.subject));
    await expect(
      page.getByRole('heading', { name: t.lanes.content.subject.blocksTitle }),
    ).toBeVisible();
    await expect(page.getByText('Clase de muestra').first()).toBeVisible();
    // El bloque sin oferta lo dice
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Bloque de prueba B' }),
    ).toContainText(store.notForSale);
  });

  test('la ficha del bloque muestra el precio del bloque', async ({ page }) => {
    await page.goto('/tienda/materia-uno/bloque-a');
    await expect(page.getByRole('heading', { level: 1, name: 'Bloque de prueba A' })).toBeVisible();
    await expect(page.getByRole('region', { name: purchase.regionLabel })).toContainText(
      price(WORLD_PRICES.block),
    );
  });

  test('una materia que no existe dice que no se encontró', async ({ page }) => {
    await page.goto('/tienda/no-existe');
    await expect(
      page.getByRole('heading', { level: 1, name: t.lanes.content.subject.notFoundTitle }),
    ).toBeVisible();
  });
});

test.describe('compra de pregrado', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
    await page.goto('/tienda/materia-uno');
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
    await expect(page).toHaveURL(/\/tienda\/materia-uno$/);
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
    await expect(page).toHaveURL(/\/tienda$/);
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
