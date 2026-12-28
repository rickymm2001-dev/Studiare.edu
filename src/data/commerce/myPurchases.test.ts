// Mis compras en una sola lista. Que cada orden salga una vez, suelta o dentro de su carrito, y que lo que no cuenta
// no salga. Los montos son valores de prueba, no precios de ningún producto
import { describe, expect, it } from 'vitest';
import type { MyOrder } from '@/data/catalog/myCourses';
import type { MyCheckout } from './myCheckouts';
import { buildPurchases, isShownOrder } from './myPurchases';

const U = (n: number) => {
  const d = n.toString(16);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
};
const NOW = new Date('2027-01-16T12:00:00Z');
const CART_AT = '2027-01-14T12:00:00.123456+00:00';

const order = (patch: Partial<MyOrder> = {}): MyOrder => ({
  id: U(1),
  productId: U(9),
  kind: 'lesson',
  title: 'Clase uno',
  listPriceMxn: 3,
  creditsAppliedMxn: 0,
  chargedMxn: 3,
  method: 'card',
  status: 'paid',
  createdAt: '2027-01-10T12:00:00Z',
  paidAt: '2027-01-10T12:01:00Z',
  expiresAt: null,
  ...patch,
});
const cart = (patch: Partial<MyCheckout> = {}): MyCheckout => ({
  id: U(7),
  status: 'paid',
  method: 'card',
  chargedMxn: 5,
  discountMxn: 1,
  itemCount: 2,
  createdAt: CART_AT,
  paidAt: '2027-01-14T12:02:00Z',
  ...patch,
});

describe('buildPurchases', () => {
  it('sin carritos cada orden que cuenta es una compra suelta, de la más nueva a la más vieja', () => {
    const purchases = buildPurchases(
      [
        order({ id: U(1), createdAt: '2027-01-10T12:00:00Z' }),
        order({ id: U(2), title: 'Clase dos', createdAt: '2027-01-12T12:00:00Z' }),
        order({ id: U(3), status: 'canceled' }),
      ],
      [],
      NOW,
    );
    expect(purchases.map((purchase) => purchase.id)).toEqual([U(2), U(1)]);
    expect(purchases[0]).toEqual({
      id: U(2),
      source: 'order',
      items: [
        {
          orderId: U(2),
          productId: U(9),
          kind: 'lesson',
          title: 'Clase dos',
          listPriceMxn: 3,
          creditsAppliedMxn: 0,
          chargedMxn: 3,
          status: 'paid',
        },
      ],
      itemCount: 1,
      chargedMxn: 3,
      discountMxn: null,
      method: 'card',
      wallet: null,
      status: 'paid',
      createdAt: '2027-01-12T12:00:00Z',
      paidAt: '2027-01-10T12:01:00Z',
      due: null,
    });
  });

  it('las órdenes de un carrito salen una sola vez, dentro de su compra, con lo que se compró', () => {
    const purchases = buildPurchases(
      [
        order({ id: U(1), title: 'Suelta' }),
        order({ id: U(2), kind: 'block', title: 'Unidad dos', createdAt: CART_AT, chargedMxn: 2 }),
        order({ id: U(3), kind: 'subject', title: 'Curso tres', createdAt: CART_AT }),
      ],
      [cart()],
      NOW,
    );
    expect(purchases).toHaveLength(2);
    const [first, second] = purchases;
    expect(first).toMatchObject({
      id: U(7),
      source: 'cart',
      itemCount: 2,
      // El total y el descuento son los del carrito, no una suma de aquí
      chargedMxn: 5,
      discountMxn: 1,
      method: 'card',
      status: 'paid',
      paidAt: '2027-01-14T12:02:00Z',
    });
    expect(first?.items.map((item) => [item.kind, item.title, item.chargedMxn])).toEqual([
      ['block', 'Unidad dos', 2],
      ['subject', 'Curso tres', 3],
    ]);
    expect(second).toMatchObject({ id: U(1), source: 'order' });
    // Ninguna orden se repite entre las dos compras
    const all = purchases.flatMap((purchase) => purchase.items.map((item) => item.orderId));
    expect(new Set(all).size).toBe(all.length);
  });

  it('lo que los créditos cubrieron completo dice credits, suelto o en carrito, y sin pagar no', () => {
    const covered = { chargedMxn: 0, creditsAppliedMxn: 3 };
    const methods = (orders: MyOrder[], carts: MyCheckout[] = []) =>
      buildPurchases(orders, carts, NOW).map((purchase) => purchase.method);
    expect(methods([order(covered)])).toEqual(['credits']);
    expect(methods([], [cart({ chargedMxn: 0 })])).toEqual(['credits']);
    expect(methods([order({ ...covered, paidAt: null })])).toEqual(['card']);
  });

  it('lo pagado con Apple Pay o Google Pay lleva su billetera, suelto o en carrito', () => {
    const wallets = new Map([
      [U(1), 'google_pay' as const],
      [U(7), 'apple_pay' as const],
    ]);
    const purchases = buildPurchases(
      [order({ id: U(1) }), order({ id: U(2), createdAt: CART_AT })],
      [cart({ itemCount: 1 })],
      NOW,
      wallets,
    );
    expect(purchases.map((purchase) => [purchase.id, purchase.method, purchase.wallet])).toEqual([
      [U(7), 'card', 'apple_pay'],
      [U(1), 'card', 'google_pay'],
    ]);
    // Un carrito sin su billetera toma la de sus órdenes
    const fromChild = buildPurchases(
      [order({ id: U(2), createdAt: CART_AT })],
      [cart({ itemCount: 1 })],
      NOW,
      new Map([[U(2), 'apple_pay' as const]]),
    );
    expect(fromChild[0]?.wallet).toBe('apple_pay');
  });

  it('sin billetera, o con otra forma de pago, la billetera es null', () => {
    const wallets = new Map([
      [U(1), 'apple_pay' as const],
      [U(2), 'apple_pay' as const],
    ]);
    const purchases = buildPurchases(
      [
        order({ id: U(1), method: 'oxxo' }),
        order({ id: U(2), chargedMxn: 0, creditsAppliedMxn: 3 }),
        order({ id: U(3) }),
      ],
      [],
      NOW,
      wallets,
    );
    expect(purchases.map((purchase) => purchase.wallet)).toEqual([null, null, null]);
    expect(buildPurchases([order()], [], NOW)[0]?.wallet).toBeNull();
  });

  it('el instante se compara aunque el servidor lo escriba con otra forma', () => {
    const purchases = buildPurchases(
      [order({ createdAt: '2027-01-14T12:00:00.123Z' })],
      [cart({ createdAt: '2027-01-14T06:00:00.123-06:00', itemCount: 1 })],
      NOW,
    );
    expect(purchases).toHaveLength(1);
    expect(purchases[0]).toMatchObject({ source: 'cart', itemCount: 1 });
  });

  it('un carrito pendiente sale solo si alguna de sus órdenes de verdad espera un pago', () => {
    const waiting = order({
      id: U(2),
      status: 'pending',
      method: 'oxxo',
      paidAt: null,
      createdAt: CART_AT,
      expiresAt: '2027-01-20T12:00:00Z',
    });
    const [purchase] = buildPurchases(
      [waiting],
      [cart({ status: 'pending', method: 'oxxo', paidAt: null, itemCount: 1 })],
      NOW,
    );
    expect(purchase).toMatchObject({
      source: 'cart',
      status: 'pending',
      paidAt: null,
      due: '2027-01-20T12:00:00Z',
    });
    // Con tarjeta a medias no hay nada que pagar después, y no sale ni el carrito ni su orden
    expect(
      buildPurchases(
        [{ ...waiting, method: 'card', expiresAt: null }],
        [cart({ status: 'pending', paidAt: null, itemCount: 1 })],
        NOW,
      ),
    ).toEqual([]);
  });

  it('los carritos cancelados, vencidos o fallidos no salen, ni sus órdenes sueltas', () => {
    for (const status of ['canceled', 'expired', 'failed'] as const) {
      expect(
        buildPurchases(
          [order({ status, createdAt: CART_AT, paidAt: null })],
          [cart({ status, paidAt: null })],
          NOW,
        ),
      ).toEqual([]);
    }
  });

  it('un carrito pagado sale aunque sus órdenes no se hayan encontrado, con lo que dice el carrito', () => {
    const [purchase] = buildPurchases([], [cart({ itemCount: 3 })], NOW);
    expect(purchase).toMatchObject({ source: 'cart', items: [], itemCount: 3, chargedMxn: 5 });
    expect(buildPurchases([], [cart({ status: 'pending', paidAt: null })], NOW)).toEqual([]);
  });

  it('si se devolvió una parte del carrito, la compra sigue pagada y cada cosa dice su estado', () => {
    const [purchase] = buildPurchases(
      [
        order({ id: U(2), createdAt: CART_AT }),
        order({ id: U(3), createdAt: CART_AT, status: 'refunded' }),
      ],
      [cart()],
      NOW,
    );
    expect(purchase?.status).toBe('paid');
    expect(purchase?.items.map((item) => item.status)).toEqual(['paid', 'refunded']);
    // Si se devolvió todo, la compra dice devuelta
    const [all] = buildPurchases(
      [
        order({ id: U(2), createdAt: CART_AT, status: 'refunded' }),
        order({ id: U(3), createdAt: CART_AT, status: 'refunded' }),
      ],
      [cart()],
      NOW,
    );
    expect(all?.status).toBe('refunded');
  });

  it('una fecha de vencimiento que ya pasó no se dice', () => {
    const [purchase] = buildPurchases(
      [
        order({
          status: 'pending',
          method: 'spei',
          paidAt: null,
          expiresAt: '2027-01-15T12:00:00Z',
        }),
      ],
      [],
      NOW,
    );
    expect(purchase).toMatchObject({ status: 'pending', due: null });
  });
});

describe('isShownOrder', () => {
  it('cuenta lo pagado, lo devuelto, lo que está en aclaración y lo que espera un pago', () => {
    const wait = { method: 'oxxo', createdAt: null, expiresAt: null };
    expect(isShownOrder({ ...wait, status: 'paid' }, NOW)).toBe(true);
    expect(isShownOrder({ ...wait, status: 'refunded' }, NOW)).toBe(true);
    expect(isShownOrder({ ...wait, status: 'disputed' }, NOW)).toBe(true);
    expect(isShownOrder({ ...wait, status: 'pending' }, NOW)).toBe(true);
    expect(isShownOrder({ ...wait, status: 'pending', method: 'card' }, NOW)).toBe(false);
    expect(isShownOrder({ ...wait, status: 'canceled' }, NOW)).toBe(false);
    expect(isShownOrder({ ...wait, status: 'expired' }, NOW)).toBe(false);
  });
});
