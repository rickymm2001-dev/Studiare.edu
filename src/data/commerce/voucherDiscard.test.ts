// @vitest-environment jsdom
// Cuándo se puede ofrecer cancelar una ficha fuera del carrito. Solo si el servidor ya demostró que sabe hacerlo
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startCartCheckout } from './cartCheckout';
import { discardState, readDiscardState, serverDiscardsVouchers } from './voucherDiscard';

const A = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
const CHECKOUT = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const cloud = (reply: { data?: unknown; error?: unknown }) =>
  ({ functions: { invoke: vi.fn(() => Promise.resolve(reply)) } }) as unknown as SupabaseClient;
const overlap = (extra: Record<string, unknown>) =>
  cloud({
    error: {
      context: new Response(JSON.stringify({ error: 'pending_overlap', ...extra }), {
        status: 409,
      }),
    },
  });
const pending = (extra: Record<string, unknown> = {}) =>
  cloud({
    data: { status: 'pending_payment', checkoutId: CHECKOUT, method: 'mercadopago', ...extra },
  });
const pay = (server: SupabaseClient, discardCheckoutId?: string) =>
  startCartCheckout(server, {
    productIds: [A],
    method: 'mercadopago',
    couponCode: null,
    expectedTotalCents: 4000,
    ...(discardCheckoutId ? { discardCheckoutId } : {}),
  });

beforeEach(() => {
  localStorage.clear();
});

describe('si el servidor sabe cancelar una ficha', () => {
  it('con las funciones anteriores, que nunca contestan voucher, no se ofrece', async () => {
    expect(serverDiscardsVouchers()).toBe(false);
    await pay(overlap({}));
    await pay(pending());
    expect(serverDiscardsVouchers()).toBe(false);
  });

  it('con las funciones nuevas y la base de antes, que contesta voucher sin canReplace, tampoco', async () => {
    await pay(pending({ voucher: true }));
    expect(serverDiscardsVouchers()).toBe(false);
  });

  it('se ofrece desde que lo demuestra, en otra compra o en la misma', async () => {
    await pay(overlap({ checkoutId: CHECKOUT, voucher: true }));
    expect(serverDiscardsVouchers()).toBe(true);
    localStorage.clear();
    await pay(pending({ voucher: true, canReplace: true }));
    expect(serverDiscardsVouchers()).toBe(true);
  });

  it('si pide cancelar y el servidor no lo hace, deja de ofrecerse', async () => {
    for (const refused of [pending(), overlap({})]) {
      await pay(overlap({ checkoutId: CHECKOUT, voucher: true }));
      // Un pago en espera sin haber pedido cancelar no dice nada de lo que sabe el servidor
      await pay(overlap({}));
      expect(serverDiscardsVouchers()).toBe(true);
      await pay(refused, CHECKOUT);
      expect(serverDiscardsVouchers()).toBe(false);
    }
  });
});

describe('la ficha por la que se llega al carrito', () => {
  it('solo se acepta con un id válido', () => {
    expect(readDiscardState(discardState(CHECKOUT))).toEqual({ kind: 'checkout', id: CHECKOUT });
    for (const other of [null, undefined, 'x', {}, { from: '/carrito' }, discardState('x')]) {
      expect(readDiscardState(other)).toBeNull();
    }
  });
});
