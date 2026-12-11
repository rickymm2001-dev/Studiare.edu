// @vitest-environment jsdom
// La pantalla de resultado de una compra con carrito (?carrito=), con my_checkout_status simulado
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckoutStatus, CheckoutStatusResult } from '@/data/commerce/cartCheckout';
import { addToCart, readCart, resetCartMemory } from '@/data/commerce/cartStore';
import { PurchaseResultScreen } from '@/features/purchase/PurchaseResultScreen';
import { t } from '@/i18n/es-MX';
import { CartResultView } from './CartResultView';
import { A, B, CHECKOUT } from './cartTestKit';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
  addToCart(A);
  addToCart(B);
});

const result = t.lanes.commerce.result;
const copy = t.lanes.cart.result;
const price = (mxn: number): string => t.billing.price(mxn);

const item = (productId: string, title: string, hasAccess: boolean, status = 'paid') => ({
  orderId: `5f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e${productId.slice(-2)}`,
  productId,
  title,
  status,
  chargedMxn: 50,
  discountMxn: 0,
  hasAccess,
});

const checkout = (patch: Partial<CheckoutStatus> = {}): CheckoutStatus => ({
  id: CHECKOUT,
  status: 'paid',
  method: 'card',
  listMxn: 110,
  discountMxn: 10,
  chargedMxn: 100,
  couponCode: 'PRUEBA',
  paidAt: '2027-01-02T10:00:00Z',
  expiresAt: null,
  items: [item(A, 'Anatomía del tórax', true), item(B, 'Fisiología renal', true)],
  ...patch,
});

const loader = (value: CheckoutStatusResult | CheckoutStatusResult[]) => {
  const list = Array.isArray(value) ? [...value] : [value];
  return vi.fn(() => Promise.resolve(list.length > 1 ? (list.shift() as CheckoutStatusResult) : list[0] as CheckoutStatusResult));
};
const view = (props: Partial<React.ComponentProps<typeof CartResultView>> = {}) =>
  render(
    <MemoryRouter>
      <CartResultView checkoutId={CHECKOUT} intervalMs={5} {...props} />
    </MemoryRouter>,
  );

describe('compra con carrito pagada', () => {
  it('dice que llegó el pago, lista los cursos con su acceso y el total, y vacía el carrito', async () => {
    view({ load: loader({ ok: true, checkout: checkout() }) });
    expect(await screen.findByText(result.paidTitle)).toBeVisible();
    expect(screen.getByText(copy.paidBody)).toBeVisible();
    expect(screen.getByText('Anatomía del tórax')).toBeVisible();
    expect(screen.getAllByText(copy.itemActive)).toHaveLength(2);
    expect(screen.getByText(copy.couponLine('PRUEBA'))).toBeVisible();
    expect(screen.getByText(price(100))).toBeVisible();
    expect(screen.getByRole('link', { name: result.goToCourses })).toBeVisible();
    expect(readCart()).toEqual([]);
  });

  it('si falta activar algún curso sigue preguntando hasta que el acceso llega', async () => {
    const load = loader([
      { ok: true, checkout: checkout({ items: [item(A, 'Anatomía del tórax', false)] }) },
      { ok: true, checkout: checkout({ items: [item(A, 'Anatomía del tórax', true)] }) },
    ]);
    view({ load });
    expect(await screen.findByText(copy.paidWaitingAccess)).toBeVisible();
    expect(await screen.findByText(copy.paidBody)).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('compra con carrito en espera', () => {
  it.each([
    ['oxxo', result.pendingOxxo],
    ['spei', result.pendingSpei],
    ['card', result.pendingCard],
  ] as const)('con %s explica la espera y vacía el carrito', async (method, body) => {
    view({
      load: loader({
        ok: true,
        checkout: checkout({
          status: 'pending',
          method,
          paidAt: null,
          expiresAt: '2027-02-01T10:00:00Z',
          items: [item(A, 'Anatomía del tórax', false, 'pending')],
        }),
      }),
    });
    expect(await screen.findByText(result.pendingTitle)).toBeVisible();
    expect(screen.getByText(body)).toBeVisible();
    expect(screen.getByText(copy.itemWaiting)).toBeVisible();
    await waitFor(() => {
      expect(readCart()).toEqual([]);
    });
  });

  it('si Stripe regresó con el pago cancelado el carrito se queda y se ofrece volver a él', async () => {
    view({
      canceled: true,
      load: loader({
        ok: true,
        checkout: checkout({ status: 'pending', paidAt: null, items: [item(A, 'Anatomía del tórax', false, 'pending')] }),
      }),
    });
    expect(await screen.findByText(result.canceledTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.backToCart })).toHaveAttribute(
      'href',
      t.lanes.cart.paths.cart,
    );
    expect(readCart()).toEqual([A, B]);
  });
});

describe('compra con carrito que no se pagó', () => {
  it.each([
    ['failed', result.failedTitle],
    ['expired', result.expiredTitle],
    ['canceled', result.canceledTitle],
  ] as const)('%s dice qué pasó, deja el carrito y ofrece volver a él', async (status, title) => {
    view({
      load: loader({
        ok: true,
        checkout: checkout({ status, paidAt: null, items: [item(A, 'Anatomía del tórax', false, status)] }),
      }),
    });
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.backToCart })).toBeVisible();
    expect(readCart()).toEqual([A, B]);
  });

  it('un curso devuelto se marca como devuelto', async () => {
    view({
      load: loader({
        ok: true,
        checkout: checkout({ items: [item(A, 'Anatomía del tórax', false, 'refunded')] }),
      }),
    });
    expect(await screen.findByText(copy.itemRefunded)).toBeVisible();
  });
});

describe('errores de la lectura', () => {
  it('una compra que no es tuya o no existe', async () => {
    view({ load: loader({ ok: false, reason: 'not_found' }) });
    expect(await screen.findByText(result.notFoundTitle)).toBeVisible();
  });

  it('una dirección sin id válido no pregunta nada', () => {
    const load = vi.fn();
    view({ checkoutId: 'x', load });
    expect(screen.getByText(result.notFoundTitle)).toBeVisible();
    expect(load).not.toHaveBeenCalled();
  });

  it('otro dispositivo activo', async () => {
    view({ load: loader({ ok: false, reason: 'device' }) });
    expect(await screen.findByText(result.deviceTitle)).toBeVisible();
  });

  it('un fallo ofrece volver a revisar', async () => {
    view({ load: loader([{ ok: false, reason: 'failed' }, { ok: true, checkout: checkout() }]) });
    expect(await screen.findByText(result.errorTitle)).toBeVisible();
    screen.getByRole('button', { name: result.retry }).click();
    expect(await screen.findByText(result.paidTitle)).toBeVisible();
  });
});

describe('la ruta de resultado entiende las dos compras', () => {
  it('con ?carrito= usa la compra con carrito y con ?orden= sigue la de un curso', async () => {
    render(
      <MemoryRouter initialEntries={[`/compra/resultado?carrito=${CHECKOUT}`]}>
        <Routes>
          <Route path="/compra/resultado" element={<PurchaseResultScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    // Sin nube configurada la lectura falla, pero es la pantalla del carrito la que la intenta
    expect(await screen.findByText(result.errorTitle)).toBeVisible();
    cleanup();
    render(
      <MemoryRouter initialEntries={['/compra/resultado?orden=x']}>
        <Routes>
          <Route path="/compra/resultado" element={<PurchaseResultScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(result.notFoundTitle)).toBeVisible();
    expect(screen.queryByText(copy.itemsLabel)).toBeNull();
  });
});
