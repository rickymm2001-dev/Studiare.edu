// @vitest-environment jsdom
// Los botones de Apple Pay y Google Pay en la compra de cursos (courseWallets). Con un Stripe.js falso: nunca se
// descarga el script ni sale una petición. Se prueba la sesión que se pide, el elemento, qué se dice sin billeteras,
// la confirmación sin salir de la página, los errores y que un carrito distinto pida otra sesión.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CartCheckoutInput, CartCheckoutResult } from '@/data/commerce/cartCheckout';
import { courseWalletTexts } from '@/i18n/courseWallet';
import CourseWalletPay, { type CourseWalletPayProps } from './CourseWalletPay';
import type { WalletStripe } from './stripeJs';
import { fakeStripe, KEY, SECRET } from './testing/fakes';

const CHECKOUT = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const P1 = '22222222-2222-4222-8222-222222222221';

afterEach(cleanup);

const walletSession: CartCheckoutResult = {
  ok: true,
  kind: 'wallet',
  checkoutId: CHECKOUT,
  clientSecret: SECRET,
};

function show(
  stripe: WalletStripe | null,
  reply: CartCheckoutResult = walletSession,
  props: Partial<CourseWalletPayProps> = {},
) {
  const start = vi.fn((_input: CartCheckoutInput) => Promise.resolve(reply));
  const onPaid = vi.fn();
  const onPending = vi.fn();
  const onFailure = vi.fn();
  const view = render(
    <MemoryRouter>
      <CourseWalletPay
        publishableKey={KEY}
        request={{ productIds: [P1], couponCode: null, expectedTotalCents: 12000 }}
        start={start}
        onPaid={onPaid}
        onPending={onPending}
        onFailure={onFailure}
        loadStripeJs={() => Promise.resolve(stripe)}
        {...props}
      />
    </MemoryRouter>,
  );
  return { start, onPaid, onPending, onFailure, view };
}

describe('CourseWalletPay', () => {
  it('pide la sesión de tarjeta en modo billetera con lo que ve el alumno y monta solo Apple Pay y Google Pay', async () => {
    const fake = fakeStripe({ methods: { applePay: true, googlePay: true } });
    const { start } = show(fake.stripe);
    await waitFor(() => {
      expect(fake.log.mounted).toBe(1);
    });
    expect(start).toHaveBeenCalledWith({
      productIds: [P1],
      couponCode: null,
      expectedTotalCents: 12000,
      method: 'card',
      wallet: true,
    });
    expect(fake.log.sdk).toEqual([{ clientSecret: SECRET }]);
    expect(fake.log.elementOptions[0]).toMatchObject({
      buttonType: { applePay: 'buy', googlePay: 'buy' },
      paymentMethods: { applePay: 'auto', googlePay: 'auto', link: 'never' },
    });
    expect(await screen.findByText(courseWalletTexts.intro)).toBeTruthy();
  });

  it('al autorizar confirma sin salir de la página y avisa con el id de la compra', async () => {
    const fake = fakeStripe();
    const { onPaid } = show(fake.stripe);
    await waitFor(() => {
      expect(fake.log.mounted).toBe(1);
    });
    fake.authorize();
    await waitFor(() => {
      expect(onPaid).toHaveBeenCalledWith(CHECKOUT);
    });
    expect(fake.log.confirms[0]).toMatchObject({ redirect: 'if_required' });
  });

  it('un rechazo del banco cierra la hoja y lo dice sin el mensaje en crudo', async () => {
    const fake = fakeStripe({
      confirm: [
        () => Promise.resolve({ type: 'error', error: { message: 'raw', code: 'paymentFailed' } }),
      ],
    });
    const { onPaid } = show(fake.stripe);
    await waitFor(() => {
      expect(fake.log.mounted).toBe(1);
    });
    const failed = fake.authorize();
    expect(await screen.findByText(courseWalletTexts.errors.declined)).toBeTruthy();
    expect(failed).toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('sin billeteras en el aparato lo dice y deja la otra forma de pago', async () => {
    const fake = fakeStripe({ methods: undefined });
    const onMissing = vi.fn();
    show(fake.stripe, walletSession, { onMissing });
    expect(await screen.findByText(courseWalletTexts.noWallet)).toBeTruthy();
    // El texto manda a Mercado Pago, no a la página de Stripe, que está cerrada
    expect(courseWalletTexts.noWallet).toMatch(/Mercado Pago/);
    await waitFor(() => {
      expect(onMissing).toHaveBeenCalled();
    });
  });

  it('con la página de Stripe ofrecida, sin billeteras manda a Ir a pagar', async () => {
    show(fakeStripe({ methods: undefined }).stripe, walletSession, { hosted: true });
    expect(await screen.findByText(courseWalletTexts.hosted.noWallet)).toBeTruthy();
  });

  it('si el servidor no deja abrir el pago avisa y no monta nada', async () => {
    const fake = fakeStripe();
    const { onFailure } = show(fake.stripe, {
      ok: false,
      reason: 'price_changed',
      amountCents: 9000,
    });
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledWith({
        ok: false,
        reason: 'price_changed',
        amountCents: 9000,
      });
    });
    expect(fake.log.mounted).toBe(0);
  });

  it('un pago en espera de esa compra lleva a su resultado', async () => {
    const fake = fakeStripe();
    const { onPending } = show(fake.stripe, {
      ok: true,
      kind: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'card',
    });
    await waitFor(() => {
      expect(onPending).toHaveBeenCalledWith(CHECKOUT, false);
    });
  });

  it('sin Stripe.js dice que no está disponible', async () => {
    show(null);
    expect(await screen.findByText(courseWalletTexts.unavailable)).toBeTruthy();
  });

  it('un carrito distinto pide otra sesión y desmonta el elemento anterior', async () => {
    const fake = fakeStripe();
    const { start, view } = show(fake.stripe);
    await waitFor(() => {
      expect(fake.log.mounted).toBe(1);
    });
    view.rerender(
      <MemoryRouter>
        <CourseWalletPay
          publishableKey={KEY}
          request={{ productIds: [P1], couponCode: 'PRUEBA', expectedTotalCents: 10000 }}
          start={start}
          onPaid={vi.fn()}
          onPending={vi.fn()}
          onFailure={vi.fn()}
          loadStripeJs={() => Promise.resolve(fake.stripe)}
        />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(start).toHaveBeenCalledTimes(2);
    });
    expect(fake.log.destroyed).toBeGreaterThanOrEqual(1);
  });
});
