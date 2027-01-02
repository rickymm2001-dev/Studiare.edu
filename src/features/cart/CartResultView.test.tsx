// @vitest-environment jsdom
// La pantalla de resultado de una compra con carrito (?carrito=), con my_checkout_status simulado
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { CheckoutStatus, CheckoutStatusResult } from '@/data/commerce/cartCheckout';
import { addToCart, readCart, resetCartMemory } from '@/data/commerce/cartStore';
import { discardState, rememberVoucherDiscard } from '@/data/commerce/voucherDiscard';
import { PurchaseResultScreen } from '@/features/purchase/PurchaseResultScreen';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { CartResultView } from './CartResultView';
import { A, B, C, CHECKOUT } from './cartTestKit';

// Qué dice la invitación se prueba en InviteNudge.test.tsx. Aquí solo importa si la pantalla la pone
vi.mock('@/features/invite/InviteNudge', () => ({
  InviteNudge: () => <p>Renglón para invitar</p>,
}));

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
  creditsMxn: 0,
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
  return vi.fn(() =>
    Promise.resolve(
      list.length > 1 ? (list.shift() as CheckoutStatusResult) : (list[0] as CheckoutStatusResult),
    ),
  );
};
/** Dos días antes de que venza la ficha de ejemplo */
const NOW = new Date('2027-01-30T10:00:00Z');
const now = () => NOW;
/** El servidor no guarda el enlace a la ficha de una compra con carrito */
const noSlips = () => Promise.resolve({ ok: true as const, instructions: [] });
const view = (props: Partial<React.ComponentProps<typeof CartResultView>> = {}) =>
  render(
    <MemoryRouter>
      <CartResultView
        checkoutId={CHECKOUT}
        intervalMs={5}
        now={now}
        loadInstructions={noSlips}
        {...props}
      />
    </MemoryRouter>,
  );

describe('compra con carrito pagada', () => {
  it('la compra de una sola clase no vacía el carrito, solo quita esa clase', async () => {
    // El alumno tenía dos cursos guardados y compró otra cosa, una clase suelta, desde su página
    view({
      load: loader({
        ok: true,
        checkout: checkout({ items: [item(C, 'Clase suelta', true)] }),
      }),
    });
    expect(await screen.findByText(result.paidTitle)).toBeVisible();
    expect(readCart()).toEqual([A, B]);
  });

  it('una compra que quedó en 0 dice que está lista y no habla de ningún pago', async () => {
    const free = (hasAccess: boolean) =>
      checkout({ chargedMxn: 0, items: [item(A, 'Anatomía del tórax', hasAccess)] });
    view({ load: loader({ ok: true, checkout: free(true) }) });
    expect(await screen.findByText(copy.freeTitle)).toBeVisible();
    expect(screen.getByText(copy.freeBody)).toBeVisible();
    expect(screen.queryByText(/pago/i)).toBeNull();
    cleanup();
    // Mientras se activa tampoco dice que espera un pago
    view({ load: loader({ ok: true, checkout: free(false) }) });
    expect(await screen.findByText(copy.itemActivating)).toBeVisible();
    expect(screen.queryByText(/pago/i)).toBeNull();
  });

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

  it('dice cuántos créditos se usaron', async () => {
    const used = { ...item(A, 'Anatomía del tórax', true), creditsMxn: 20 };
    view({ load: loader({ ok: true, checkout: checkout({ items: [used] }) }) });
    expect(await screen.findByText(copy.creditsLine)).toBeVisible();
    expect(screen.getByText(`−${price(20)}`)).toBeVisible();
    expect(screen.queryByText(copy.creditsBack)).toBeNull();
  });

  it('si la compra venció dice que los créditos regresaron', async () => {
    const used = { ...item(A, 'Anatomía del tórax', false, 'expired'), creditsMxn: 20 };
    view({
      load: loader({
        ok: true,
        checkout: checkout({ status: 'expired', paidAt: null, items: [used] }),
      }),
    });
    expect(await screen.findByText(copy.creditsBack)).toBeVisible();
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

describe('la invitación y los pasos según el estado de la compra', () => {
  const INVITE = 'Renglón para invitar';
  beforeEach(() => {
    useCloud.setState({
      state: {
        status: 'linked',
        identity: { authId: 'cuenta-1', email: 'a@b.test', role: 'student', alias: null },
      },
    });
  });
  afterEach(() => {
    useCloud.setState({ state: { status: 'off' } });
  });
  const steps = () => screen.queryByRole('list', { name: result.steps.label });
  /** Pinta la compra y espera a que baje la invitación, para que su ausencia sí diga algo */
  const show = async (
    patch: Partial<CheckoutStatus>,
    props: Partial<React.ComponentProps<typeof CartResultView>> = {},
  ) => {
    view({
      load: loader({ ok: true, checkout: checkout(patch) }),
      loadOpenedAt: () => Promise.resolve(null),
      intervalMs: 100_000,
      ...props,
    });
    await screen.findByRole('region', { name: copy.itemsLabel });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  };
  const waiting = {
    status: 'pending',
    paidAt: null,
    expiresAt: '2027-02-01T10:00:00Z',
    items: [item(A, 'Anatomía del tórax', false, 'pending')],
  } as const satisfies Partial<Record<keyof CheckoutStatus, unknown>>;

  it('pagada invita, y ya no enseña los pasos', async () => {
    await show({});
    expect(await screen.findByText(INVITE)).toBeVisible();
    expect(steps()).toBeNull();
  });

  it.each([
    ['oxxo', result.steps.slip],
    ['spei', result.steps.transfer],
    ['mercadopago', result.steps.pay],
  ] as const)(
    'en espera con %s enseña tres pasos, con el del alumno marcado, y no invita',
    async (method, first) => {
      await show({ ...waiting, items: [...waiting.items], method });
      const list = steps();
      expect(list).not.toBeNull();
      const items = within(list as HTMLElement).getAllByRole('listitem');
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveTextContent(first);
      expect(items.map((step) => step.getAttribute('aria-current'))).toEqual(['step', null, null]);
      expect(screen.queryByText(INVITE)).toBeNull();
    },
  );

  it.each([
    [
      'con la tarjeta confirmándose',
      { ...waiting, items: [...waiting.items], method: 'card', expiresAt: '2027-01-30T10:31:00Z' },
      false,
    ],
    ['si el alumno canceló', { ...waiting, items: [...waiting.items], method: 'oxxo' }, true],
    ['vencida', { status: 'expired', paidAt: null }, false],
    ['fallida', { status: 'failed', paidAt: null }, false],
  ] as const)('%s no enseña los pasos ni invita', async (_name, patch, canceled) => {
    await show(patch as Partial<CheckoutStatus>, { canceled });
    expect(steps()).toBeNull();
    expect(screen.queryByText(INVITE)).toBeNull();
  });
});

describe('compra con carrito en espera', () => {
  it.each([
    ['oxxo', result.pendingOxxo],
    ['spei', result.pendingSpei],
  ] as const)('con %s explica la espera y quita del carrito lo comprado', async (method, body) => {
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
    // La compra traía solo el primer curso. El otro sigue en el carrito
    await waitFor(() => {
      expect(readCart()).toEqual([B]);
    });
    // Una compra con carrito no tiene enlace guardado. No se ofrece abrir una ficha, se dice dónde están los datos
    expect(await screen.findByText(new RegExp(result.noSlip))).toBeVisible();
    expect(screen.getByRole('link', { name: result.pendingKeepLink })).toHaveAttribute(
      'href',
      '/cuenta/compras',
    );
    expect(screen.queryByRole('link', { name: new RegExp(result.openSlip[method]) })).toBeNull();
  });

  it('si el servidor guardó el enlace de alguna de sus órdenes, ofrece abrir la ficha en otra pestaña', async () => {
    const waiting = item(A, 'Anatomía del tórax', false, 'pending');
    view({
      load: loader({
        ok: true,
        checkout: checkout({
          status: 'pending',
          method: 'oxxo',
          paidAt: null,
          expiresAt: '2027-02-01T10:00:00Z',
          items: [waiting],
        }),
      }),
      loadInstructions: () =>
        Promise.resolve({
          ok: true as const,
          instructions: [
            {
              orderId: waiting.orderId,
              kind: 'oxxo' as const,
              url: 'https://payments.stripe.com/oxxo/voucher/prueba',
              expiresAt: null,
            },
          ],
        }),
    });
    const slip = await screen.findByRole('link', { name: new RegExp(result.openSlip.oxxo) });
    expect(slip).toHaveAttribute('href', 'https://payments.stripe.com/oxxo/voucher/prueba');
    expect(slip).toHaveAttribute('target', '_blank');
    expect(screen.queryByText(new RegExp(result.noSlip))).toBeNull();
    // Es lo que toca hacer, así que va antes de lo comprado
    const bought = screen.getByRole('region', { name: copy.itemsLabel });
    expect(slip.compareDocumentPosition(bought) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(['oxxo', 'spei'] as const)(
    'con %s dice hasta cuándo vale la ficha solo si esa fecha no ha pasado',
    async (method) => {
      const waitingFor = (expiresAt: string) =>
        loader({
          ok: true,
          checkout: checkout({
            status: 'pending',
            method,
            paidAt: null,
            expiresAt,
            items: [item(A, 'Anatomía del tórax', false, 'pending')],
          }),
        });
      const ahead = view({ load: waitingFor('2027-02-01T10:00:00Z') });
      expect(await screen.findByText(result.pendingKeep)).toBeVisible();
      expect(screen.getByText(/La ficha vale hasta/)).toBeVisible();
      ahead.unmount();
      // La sesión de una transferencia SPEI de Stripe vence en un día y la transferencia sigue en espera después
      view({ load: waitingFor('2027-01-29T10:00:00Z') });
      expect(await screen.findByText(result.pendingKeep)).toBeVisible();
      expect(screen.getByText(result.pendingTitle)).toBeVisible();
      expect(screen.queryByText(/La ficha vale hasta/)).toBeNull();
    },
  );

  /** Un lector que contesta cuando la prueba lo decide, vuelta por vuelta */
  const stepped = () => {
    const waiting: ((value: CheckoutStatusResult) => void)[] = [];
    const load = vi.fn(
      () =>
        new Promise<CheckoutStatusResult>((resolve) => {
          waiting.push(resolve);
        }),
    );
    /** Contesta la vuelta round, contando desde 0, y deja que la pantalla se pinte */
    const answer = async (round: number, value: CheckoutStatusResult) => {
      await waitFor(() => {
        expect(waiting).toHaveLength(round + 1);
      });
      await act(async () => {
        waiting[round]?.(value);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    return { load, answer };
  };
  const unpaidCard: CheckoutStatusResult = {
    ok: true,
    checkout: checkout({
      status: 'pending',
      method: 'card',
      paidAt: null,
      // La sesión de tarjeta vence a los 31 minutos
      expiresAt: '2027-01-30T10:31:00Z',
      items: [item(A, 'Anatomía del tórax', false, 'pending')],
    }),
  };

  it('con tarjeta, las primeras vueltas solo dicen que se está confirmando y no invitan a pagar otra vez', async () => {
    const { load, answer } = stepped();
    view({ load });
    // Las tres primeras respuestas, unos 12 segundos al ritmo normal. El aviso del pago puede venir en camino
    for (const round of [0, 1, 2]) {
      await answer(round, unpaidCard);
      expect(screen.getByText(result.pendingTitle)).toBeVisible();
      expect(screen.getByText(result.pendingCard)).toBeVisible();
      expect(screen.queryByText(copy.unfinished)).toBeNull();
      expect(screen.queryByRole('link', { name: copy.backToCart })).toBeNull();
    }
    expect(readCart()).toEqual([A, B]);
  });

  it('con tarjeta, si a la tercera vuelta sigue pendiente el carrito se queda y se ofrece volver a él', async () => {
    const { load, answer } = stepped();
    view({ load });
    for (const round of [0, 1, 2]) await answer(round, unpaidCard);
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    await answer(3, unpaidCard);
    expect(screen.getByText(result.pendingCard)).toBeVisible();
    expect(screen.getByText(copy.unfinished)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.backToCart })).toHaveAttribute(
      'href',
      t.lanes.cart.paths.cart,
    );
    // Sigue preguntando por si el pago sí se hizo, y el carrito no se toca
    await answer(4, unpaidCard);
    expect(readCart()).toEqual([A, B]);
  });

  it('con tarjeta, si el aviso del pago llega en las primeras vueltas nunca se sugiere pagar de otra forma', async () => {
    const { load, answer } = stepped();
    view({ load });
    await answer(0, unpaidCard);
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    await answer(1, {
      ok: true,
      checkout: checkout({ items: [item(A, 'Anatomía del tórax', true)] }),
    });
    expect(screen.getByText(result.paidTitle)).toBeVisible();
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    expect(screen.queryByRole('link', { name: copy.backToCart })).toBeNull();
    // Se pagó solo el primer curso. El segundo, que no iba en esta compra, sigue en el carrito
    expect(readCart()).toEqual([B]);
  });

  it('con Mercado Pago sin ficha el carrito se queda, y lo comprado sale cuando llega la ficha', async () => {
    const open = checkout({
      status: 'pending',
      method: 'mercadopago',
      paidAt: null,
      // La preferencia de Mercado Pago vence a los 60 minutos
      expiresAt: '2027-01-30T10:40:00Z',
      items: [item(A, 'Anatomía del tórax', false, 'pending')],
    });
    const { load, answer } = stepped();
    view({ load });
    await answer(0, { ok: true, checkout: open });
    expect(screen.getByText(result.pendingMercadoPago)).toBeVisible();
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    for (const round of [1, 2, 3]) await answer(round, { ok: true, checkout: open });
    expect(screen.getByText(copy.unfinished)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.backToCart })).toBeVisible();
    expect(readCart()).toEqual([A, B]);
    // El aviso de Mercado Pago alarga el vencimiento cuando el alumno saca su ficha
    await answer(4, { ok: true, checkout: { ...open, expiresAt: '2027-02-02T10:00:00Z' } });
    expect(readCart()).toEqual([B]);
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    expect(screen.queryByRole('link', { name: copy.backToCart })).toBeNull();
  });

  it('una ficha de Mercado Pago a la que le quedan menos de dos horas sigue siendo una ficha', async () => {
    const slip = checkout({
      status: 'pending',
      method: 'mercadopago',
      paidAt: null,
      expiresAt: '2027-01-30T11:30:00Z',
      items: [item(A, 'Anatomía del tórax', false, 'pending')],
    });
    const { load, answer } = stepped();
    // La compra se abrió tres días antes de que venza su ficha
    const loadOpenedAt = vi.fn(() => Promise.resolve('2027-01-27T11:30:00Z'));
    view({ load, loadOpenedAt });
    for (const round of [0, 1, 2, 3, 4]) await answer(round, { ok: true, checkout: slip });
    expect(screen.getByText(result.pendingMercadoPago)).toBeVisible();
    expect(screen.queryByText(copy.unfinished)).toBeNull();
    expect(readCart()).toEqual([B]);
    // La fecha se pide una vez, no en cada vuelta
    expect(loadOpenedAt).toHaveBeenCalledTimes(1);
  });

  it('con Mercado Pago dice que el pago está pendiente allá y que la ficha o los datos llegan por correo', async () => {
    view({
      load: loader({
        ok: true,
        checkout: checkout({
          status: 'pending',
          method: 'mercadopago',
          paidAt: null,
          expiresAt: '2027-02-01T10:00:00Z',
          items: [item(A, 'Anatomía del tórax', false, 'pending')],
        }),
      }),
    });
    expect(await screen.findByText(result.pendingTitle)).toBeVisible();
    expect(screen.getByText(result.pendingMercadoPago)).toBeVisible();
    expect(screen.getByText(result.pendingKeep)).toBeVisible();
    // Nada de las instrucciones de OXXO o SPEI de Stripe, ni la fecha de una ficha que la app no conoce
    for (const stripe of [result.pendingOxxo, result.pendingSpei, result.pendingCard]) {
      expect(screen.queryByText(stripe)).toBeNull();
    }
    expect(screen.queryByText(/La ficha vale hasta/)).toBeNull();
    expect(screen.getByText(copy.itemWaiting)).toBeVisible();
    await waitFor(() => {
      expect(readCart()).toEqual([B]);
    });
    // La ficha de Mercado Pago no es de Stripe. No se pide ni se ofrece su enlace
    expect(screen.queryByText(new RegExp(result.noSlip))).toBeNull();
  });

  it('con Mercado Pago, al llegar el pago dice que los cursos están activos', async () => {
    const pending = checkout({
      status: 'pending',
      method: 'mercadopago',
      paidAt: null,
      items: [item(A, 'Anatomía del tórax', false, 'pending')],
    });
    const load = loader([
      { ok: true, checkout: pending },
      {
        ok: true,
        checkout: checkout({ method: 'mercadopago', items: [item(A, 'Anatomía del tórax', true)] }),
      },
    ]);
    view({ load });
    expect(await screen.findByText(result.pendingMercadoPago)).toBeVisible();
    expect(await screen.findByText(copy.paidBody)).toBeVisible();
    expect(screen.getByRole('link', { name: result.goToCourses })).toBeVisible();
  });

  it('si Stripe regresó con el pago cancelado el carrito se queda y se ofrece volver a él', async () => {
    view({
      canceled: true,
      load: loader({
        ok: true,
        checkout: checkout({
          status: 'pending',
          paidAt: null,
          items: [item(A, 'Anatomía del tórax', false, 'pending')],
        }),
      }),
    });
    expect(await screen.findByText(result.canceledTitle)).toBeVisible();
    // El curso no dice que espera un pago que el alumno acaba de cancelar
    expect(screen.getByText(copy.itemInactive)).toBeVisible();
    expect(screen.queryByText(copy.itemWaiting)).toBeNull();
    expect(screen.getByRole('link', { name: copy.backToCart })).toHaveAttribute(
      'href',
      t.lanes.cart.paths.cart,
    );
    expect(readCart()).toEqual([A, B]);
  });
});

describe('cancelar la ficha desde la espera del pago', () => {
  const waitingText = t.lanes.commerce.purchase.waitingVoucher;
  const voucher = () =>
    loader({
      ok: true,
      checkout: checkout({
        status: 'pending',
        method: 'mercadopago',
        paidAt: null,
        expiresAt: '2027-02-01T10:00:00Z',
        items: [item(A, 'Anatomía del tórax', false, 'pending')],
      }),
    });
  function CartProbe() {
    return <p data-testid="estado">{JSON.stringify(useLocation().state)}</p>;
  }
  const mountRoutes = (props: Partial<React.ComponentProps<typeof CartResultView>> = {}) =>
    render(
      <MemoryRouter initialEntries={['/espera']}>
        <Routes>
          <Route
            path="/espera"
            element={
              <CartResultView
                checkoutId={CHECKOUT}
                intervalMs={5}
                now={now}
                loadInstructions={noSlips}
                load={voucher()}
                {...props}
              />
            }
          />
          <Route path={t.lanes.cart.paths.cart} element={<CartProbe />} />
        </Routes>
      </MemoryRouter>,
    );

  it('regresa el curso al carrito y lleva al aviso que la cancela, con la advertencia a la vista', async () => {
    rememberVoucherDiscard();
    mountRoutes();
    const button = await screen.findByRole('button', { name: waitingText.discard });
    expect(screen.getByText(waitingText.paidAlready)).toBeVisible();
    expect(readCart()).toEqual([B]);
    fireEvent.click(button);
    expect(screen.getByTestId('estado')).toHaveTextContent(JSON.stringify(discardState(CHECKOUT)));
    expect(readCart()).toEqual([B, A]);
  });

  it('otra pestaña en espera no le vacía el carrito a quien lo va a cancelar, y al pagarse sí lo quita', async () => {
    const waitingCheckout = checkout({
      status: 'pending',
      method: 'mercadopago',
      paidAt: null,
      expiresAt: '2027-02-01T10:00:00Z',
      items: [item(A, 'Anatomía del tórax', false, 'pending')],
    });
    let current = waitingCheckout;
    const load = vi.fn(() => Promise.resolve({ ok: true as const, checkout: current }));
    mountRoutes({ load });
    await waitFor(() => {
      expect(readCart()).toEqual([B]);
    });
    // Desde otra pestaña el alumno regresa el curso al carrito
    addToCart(A);
    const seen = load.mock.calls.length;
    await waitFor(() => {
      expect(load.mock.calls.length).toBeGreaterThan(seen + 1);
    });
    expect(readCart()).toEqual([B, A]);
    current = checkout({ items: [item(A, 'Anatomía del tórax', true)] });
    await waitFor(() => {
      expect(readCart()).toEqual([B]);
    });
  });

  it('si el servidor no ha demostrado que sabe cancelar, no se ofrece', async () => {
    mountRoutes();
    expect(await screen.findByText(result.pendingTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: waitingText.discard })).toBeNull();
    expect(screen.queryByText(waitingText.paidAlready)).toBeNull();
  });

  it('con el pago recién hecho, sin ficha todavía, tampoco se ofrece', async () => {
    rememberVoucherDiscard();
    mountRoutes({
      load: loader({
        ok: true,
        checkout: checkout({
          status: 'pending',
          method: 'mercadopago',
          paidAt: null,
          expiresAt: '2027-01-30T11:00:00Z',
          items: [item(A, 'Anatomía del tórax', false, 'pending')],
        }),
      }),
    });
    expect(await screen.findByText(result.pendingTitle)).toBeVisible();
    expect(screen.queryByRole('button', { name: waitingText.discard })).toBeNull();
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
        checkout: checkout({
          status,
          paidAt: null,
          items: [item(A, 'Anatomía del tórax', false, status)],
        }),
      }),
    });
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.backToCart })).toBeVisible();
    expect(readCart()).toEqual([A, B]);
  });

  it.each([
    ['expired', result.expiredTitle],
    ['canceled', result.canceledTitle],
  ] as const)('con Mercado Pago, %s se ve igual que con Stripe', async (status, title) => {
    view({
      load: loader({
        ok: true,
        checkout: checkout({
          status,
          method: 'mercadopago',
          paidAt: null,
          items: [item(A, 'Anatomía del tórax', false, status)],
        }),
      }),
    });
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.queryByText(result.pendingMercadoPago)).toBeNull();
    expect(screen.getByRole('link', { name: copy.backToCart })).toBeVisible();
  });

  describe('Volver al carrito', () => {
    const closed = (
      status: 'expired' | 'failed' | 'canceled',
      items: CheckoutStatus['items'] = [
        item(A, 'Anatomía del tórax', false, status),
        item(B, 'Fisiología renal', false, status),
      ],
    ): CheckoutStatusResult => ({
      ok: true,
      checkout: checkout({ status, method: 'oxxo', paidAt: null, items }),
    });
    const emptyCart = () => {
      localStorage.clear();
      resetCartMemory();
    };
    const back = () => screen.findByRole('link', { name: copy.backToCart });

    it.each(['expired', 'failed'] as const)(
      'la ficha terminó como %s, sus productos regresan una sola vez y lo demás se queda',
      async (status) => {
        addToCart(C);
        view({
          load: loader([
            {
              ok: true,
              checkout: checkout({
                status: 'pending',
                method: 'oxxo',
                paidAt: null,
                expiresAt: '2027-02-01T10:00:00Z',
                items: [
                  item(A, 'Anatomía del tórax', false, 'pending'),
                  item(B, 'Fisiología renal', false, 'pending'),
                ],
              }),
            },
            closed(status),
          ]),
        });
        const link = await back();
        // Con la ficha salieron del carrito
        expect(readCart()).toEqual([C]);
        expect(link).toHaveAttribute('href', t.lanes.cart.paths.cart);
        fireEvent.click(link);
        expect(readCart()).toEqual([C, A, B]);
        fireEvent.click(link);
        expect(readCart()).toEqual([C, A, B]);
      },
    );

    it('solo ver una compra vencida no mete nada al carrito', async () => {
      emptyCart();
      view({ load: loader(closed('expired')) });
      await back();
      expect(readCart()).toEqual([]);
    });

    it('no regresa lo que ya se pagó, se devolvió o ya tiene acceso', async () => {
      emptyCart();
      view({
        load: loader(
          closed('expired', [
            item(A, 'Anatomía del tórax', true, 'expired'),
            item(B, 'Fisiología renal', false, 'refunded'),
            item(C, 'Clase suelta', false, 'expired'),
          ]),
        ),
      });
      fireEvent.click(await back());
      expect(readCart()).toEqual([C]);
    });

    it.each([
      ['expired', [] as CheckoutStatus['items']],
      ['canceled', undefined],
    ] as const)(
      '%s sin nada que regresar y con el carrito vacío manda a la tienda y no promete un carrito',
      async (status, items) => {
        emptyCart();
        view({ load: loader(closed(status, items && [...items])) });
        expect(await screen.findByRole('link', { name: result.tryAgain })).toHaveAttribute(
          'href',
          contentLaneText.paths.store,
        );
        expect(screen.queryByRole('link', { name: copy.backToCart })).toBeNull();
      },
    );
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
    view({
      load: loader([
        { ok: false, reason: 'failed' },
        { ok: true, checkout: checkout() },
      ]),
    });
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
