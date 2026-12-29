// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderStatusResult } from '@/data/commerce/courseCheckout';
import { t } from '@/i18n/es-MX';
import type { CourseWalletPayProps } from '@/features/billing/wallet/CourseWalletPay';
import { PurchasePanel } from './PurchasePanel';
import { PurchaseResultView } from './PurchaseResultScreen';

const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

// Los botones de la billetera se simulan. Montarlos es pedir la sesión (lo prueba CourseWalletPay.test.tsx), así que
// aquí basta saber si se montaron y con qué
const walletProbe = vi.hoisted(() => vi.fn());
vi.mock('@/features/billing/wallet/CourseWalletPay', () => ({
  default: (props: CourseWalletPayProps) => {
    walletProbe(props);
    return <div data-testid="botones-billetera" />;
  },
}));

/**
 * Espera a que lazy termine de cargar el módulo simulado y a que React pinte lo que hubiera pedido. No depende de un
 * tiempo fijo. El import de aquí se resuelve después del que hubiera hecho la pantalla, que se pidió antes
 */
const lazySettled = () =>
  act(async () => {
    await import('@/features/billing/wallet/CourseWalletPay');
    for (const _turn of [1, 2, 3, 4, 5]) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

// Por omisión con la página de Stripe ofrecida (courseStripeHosted). Como abre Studiare, sin ella, está al final
const renderPanel = (props: Partial<React.ComponentProps<typeof PurchasePanel>> = {}) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <PurchasePanel
                productId="p1"
                title="Mediastino"
                priceMxn={120}
                stripeHosted
                {...props}
              />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

describe('PurchasePanel', () => {
  it('manda el método elegido y sale a la página de pago', async () => {
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        orderId: ORDER,
        url: 'https://checkout.stripe.com/x',
      }),
    );
    const redirect = vi.fn();
    renderPanel({ start, redirect });
    fireEvent.click(screen.getByRole('radio', { name: /OXXO/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(start).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(start).toHaveBeenCalledWith('p1', 'oxxo');
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith('https://checkout.stripe.com/x');
    });
  });

  it('si ya había un pago en espera va a la pantalla de resultado', async () => {
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'pending_payment' as const,
        orderId: ORDER,
        method: 'spei' as const,
      }),
    );
    renderPanel({ start });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(start).toHaveBeenCalled();
    });
    await Promise.resolve();
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe(`/compra/resultado?orden=${ORDER}`);
    });
  });

  it('avisa el motivo cuando falla, en una región que se anuncia', async () => {
    const start = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'already_owned' as const }),
    );
    renderPanel({ start });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(start).toHaveBeenCalled();
    });
    await Promise.resolve();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Ya tienes acceso a este curso. Ir a Mis cursos',
      );
    });
    // Lo que ya tiene se abre en Mis cursos
    expect(
      within(screen.getByRole('alert')).getByRole('link', { name: 'Ir a Mis cursos' }),
    ).toHaveAttribute('href', '/mis-cursos');
  });

  it('avisa si ya hay un pago en espera que cubre o está cubierto', async () => {
    const start = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'pending_overlap' as const }),
    );
    renderPanel({ start });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/pago en espera/);
    });
    // El aviso lleva a donde se ve ese pago en espera
    expect(
      within(screen.getByRole('alert')).getByRole('link', {
        name: t.lanes.commerce.purchase.seeMyPurchases,
      }),
    ).toHaveAttribute('href', '/cuenta/compras');
  });

  it('otro fallo no trae el enlace a Mis compras', async () => {
    const start = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'failed' as const }));
    renderPanel({ start });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(t.lanes.commerce.purchase.failures.failed);
    });
    expect(
      screen.queryByRole('link', { name: t.lanes.commerce.purchase.seeMyPurchases }),
    ).toBeNull();
  });

  it('sin precio no deja pagar, y la demostración se etiqueta', () => {
    renderPanel({ priceMxn: null, demo: true });
    expect(screen.getByRole('button', { name: 'Ir a pagar' })).toHaveProperty('disabled', true);
    expect(screen.getByText(/Demostración/)).toBeTruthy();
  });

  it('con la bandera de Mercado Pago apagada sigue con Stripe y no toca el carrito', async () => {
    const start = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'failed' as const }));
    const startCart = vi.fn();
    renderPanel({ start, startCart, mercadoPago: false });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByRole('radio', { name: /Mercado Pago/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(start).toHaveBeenCalledWith('p1', 'card');
    });
    expect(startCart).not.toHaveBeenCalled();
  });
});

describe('PurchasePanel con Apple Pay y Google Pay (bandera courseWallets)', () => {
  const methods = t.lanes.commerce.purchase.methods;
  const STRIPE_URL = 'https://checkout.stripe.com/c/pay/cs_test_1';

  it('con Mercado Pago salen tres botones con solo su nombre, y Mercado Pago elegido de entrada', () => {
    renderPanel({ mercadoPago: true, wallets: true });
    const group = screen.getByRole('radiogroup', {
      name: t.lanes.commerce.purchase.methodsLabel,
    });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Mercado Pago', 'Apple Pay', 'Google Pay']);
    expect(within(group).getByRole('radio', { name: 'Mercado Pago' })).toBeChecked();
  });

  it.each(['Apple Pay', 'Google Pay'])(
    'con la página de Stripe, %s compra por el carrito con card y sale a ella sin montar botones',
    async (name) => {
      const start = vi.fn();
      const startCart = vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          kind: 'open' as const,
          checkoutId: '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f',
          url: STRIPE_URL,
        }),
      );
      const redirect = vi.fn();
      walletProbe.mockClear();
      renderPanel({
        start,
        startCart,
        redirect,
        mercadoPago: true,
        wallets: true,
        walletKey: 'pk_test_' + 'SimuladaPruebasStudiare0000000000',
      });
      fireEvent.click(screen.getByRole('radio', { name }));
      expect(screen.getByRole('radio', { name })).toBeChecked();
      await lazySettled();
      expect(walletProbe).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
      await waitFor(() => {
        expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
      });
      // La sesión de la página de Stripe se pide sin wallet, que es la de los botones
      expect(startCart).toHaveBeenCalledTimes(1);
      expect(startCart).toHaveBeenCalledWith({
        productIds: ['p1'],
        method: 'card',
        couponCode: null,
        expectedTotalCents: 12000,
      });
      expect(start).not.toHaveBeenCalled();
    },
  );

  it('sin Mercado Pago, la tarjeta de Stripe dice que ahí salen las billeteras', () => {
    renderPanel({ mercadoPago: false, wallets: true });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
  });

  const WALLET_KEY = 'pk_test_' + 'SimuladaPruebasStudiare0000000000';
  const CHECKOUT = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const purchase = t.lanes.commerce.purchase;
  beforeEach(() => {
    walletProbe.mockClear();
  });

  it('con la llave publicable, abrir el panel no monta los botones ni pide ninguna sesión', async () => {
    const start = vi.fn();
    const startCart = vi.fn();
    renderPanel({
      start,
      startCart,
      mercadoPago: true,
      wallets: true,
      walletKey: WALLET_KEY,
      stripeHosted: false,
    });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /Mercado Pago/ })).toBeChecked();
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    expect(startCart).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('con la llave publicable, al elegir la billetera monta los botones con el curso y su precio', async () => {
    const startCart = vi.fn();
    renderPanel({
      startCart,
      mercadoPago: true,
      wallets: true,
      walletKey: WALLET_KEY,
      stripeHosted: false,
    });
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    expect(walletProbe).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishableKey: WALLET_KEY,
        request: { productIds: ['p1'], couponCode: null, expectedTotalCents: 12000 },
        start: startCart,
      }),
    );
  });

  it('sin Mercado Pago y con la llave, la tarjeta ya elegida de entrada tampoco monta los botones al abrir', async () => {
    const start = vi.fn();
    const startCart = vi.fn();
    renderPanel({ start, startCart, mercadoPago: false, wallets: true, walletKey: WALLET_KEY });
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    expect(startCart).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('sin Mercado Pago y con la llave, Mostrar Apple Pay y Google Pay monta los botones', async () => {
    renderPanel({ mercadoPago: false, wallets: true, walletKey: WALLET_KEY });
    // La tarjeta ya viene elegida y elegirla otra vez no avisa. El botón es el camino
    fireEvent.click(screen.getByRole('button', { name: purchase.showWallets }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
    // Con otra forma de pago los botones se van y no se ofrece mostrarlos
    fireEvent.click(screen.getByRole('radio', { name: /OXXO/ }));
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
  });

  it('sin la llave, con Mercado Pago o en la demostración no hay botón de mostrar', () => {
    const none = () => screen.queryByRole('button', { name: purchase.showWallets });
    const hosted = renderPanel({ mercadoPago: false, wallets: true });
    expect(none()).toBeNull();
    hosted.unmount();
    const withMercadoPago = renderPanel({
      mercadoPago: true,
      wallets: true,
      walletKey: WALLET_KEY,
    });
    expect(none()).toBeNull();
    withMercadoPago.unmount();
    renderPanel({ mercadoPago: false, wallets: true, walletKey: WALLET_KEY, demo: true });
    expect(none()).toBeNull();
  });

  it('sin Mercado Pago, sin haber montado los botones Ir a pagar sigue por la compra de un solo curso', async () => {
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        orderId: ORDER,
        url: STRIPE_URL,
      }),
    );
    const startCart = vi.fn();
    const redirect = vi.fn();
    renderPanel({
      start,
      startCart,
      redirect,
      mercadoPago: false,
      wallets: true,
      walletKey: WALLET_KEY,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
    });
    expect(start).toHaveBeenCalledWith('p1', 'card');
    expect(startCart).not.toHaveBeenCalled();
  });

  it('sin Mercado Pago, una vez montados los botones Ir a pagar va por el carrito, que sí cambia la sesión', async () => {
    // Los botones abrieron una compra por create-cart-checkout. Por create-course-checkout chocaría con ella
    const start = vi.fn();
    const startCart = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        checkoutId: CHECKOUT,
        url: STRIPE_URL,
      }),
    );
    const redirect = vi.fn();
    renderPanel({
      start,
      startCart,
      redirect,
      mercadoPago: false,
      wallets: true,
      walletKey: WALLET_KEY,
    });
    fireEvent.click(screen.getByRole('button', { name: purchase.showWallets }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    // Aunque después elija OXXO y los botones se quiten, la compra abierta sigue ahí
    fireEvent.click(screen.getByRole('radio', { name: /OXXO/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
    });
    expect(startCart).toHaveBeenCalledWith({
      productIds: ['p1'],
      method: 'oxxo',
      couponCode: null,
      expectedTotalCents: 12000,
    });
    expect(start).not.toHaveBeenCalled();
  });

  it('sin Mercado Pago, si la billetera choca con un pago ya abierto se quita y Ir a pagar lo retoma', async () => {
    // El alumno ya abrió su pago con Ir a pagar (create-course-checkout), regresó con atrás y pidió los botones
    const startCart = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'pending_overlap' as const }),
    );
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        url: STRIPE_URL,
        orderId: 'o1',
      }),
    );
    const redirect = vi.fn();
    renderPanel({
      start,
      startCart,
      redirect,
      mercadoPago: false,
      wallets: true,
      walletKey: WALLET_KEY,
    });
    fireEvent.click(screen.getByRole('button', { name: purchase.showWallets }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    const props = walletProbe.mock.lastCall?.[0] as CourseWalletPayProps;
    act(() => {
      props.onFailure({ ok: false, reason: 'pending_overlap' });
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(purchase.failures.pending_overlap_resume);
    expect(alert.textContent).toMatch(/pulsa Ir a pagar para retomarlo/);
    // Los botones se quitan y se pueden volver a pedir
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    expect(screen.getByRole('button', { name: purchase.showWallets })).toBeTruthy();
    // Ir a pagar ya no va por el carrito, que contestaría lo mismo. Va por el camino que retoma la orden
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(startCart).not.toHaveBeenCalled();
  });

  it('con Mercado Pago, el mismo choque en la billetera conserva su texto de siempre y no la quita', async () => {
    const startCart = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'pending_overlap' as const }),
    );
    renderPanel({
      startCart,
      mercadoPago: true,
      wallets: true,
      walletKey: WALLET_KEY,
      stripeHosted: false,
    });
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    const props = walletProbe.mock.lastCall?.[0] as CourseWalletPayProps;
    act(() => {
      props.onFailure({ ok: false, reason: 'pending_overlap' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent(purchase.failures.pending_overlap);
    expect(screen.getByTestId('botones-billetera')).toBeTruthy();
  });

  it('sin Mercado Pago, con los botones montados un pago en espera lleva al resultado del carrito', async () => {
    const startCart = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'pending_payment' as const,
        checkoutId: CHECKOUT,
        method: 'card' as const,
      }),
    );
    renderPanel({ startCart, mercadoPago: false, wallets: true, walletKey: WALLET_KEY });
    fireEvent.click(screen.getByRole('button', { name: purchase.showWallets }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toContain(`carrito=${CHECKOUT}`);
    });
  });
});

describe('PurchasePanel con Mercado Pago (bandera courseMercadoPago)', () => {
  const methods = t.lanes.commerce.purchase.methods;
  const CHECKOUT = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc';

  it('ofrece solo Mercado Pago, ya elegido, sin texto debajo', () => {
    renderPanel({ mercadoPago: true });
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Mercado Pago/ })).toBeChecked();
    expect(screen.getByRole('radio')).toHaveTextContent(/^Mercado Pago$/);
    expect(screen.queryByText(methods.oxxo.hint)).toBeNull();
    expect(screen.queryByText(methods.spei.hint)).toBeNull();
  });

  it('compra el curso como un carrito de un solo curso, con el precio que ya muestra, y sale a Mercado Pago', async () => {
    const start = vi.fn();
    const startCart = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        checkoutId: CHECKOUT,
        url: MP_URL,
      }),
    );
    const redirect = vi.fn();
    renderPanel({ start, startCart, redirect, mercadoPago: true });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(MP_URL);
    });
    // 120 es el precio de prueba que recibe el panel, como si lo hubiera leído de product_prices
    expect(startCart).toHaveBeenCalledWith({
      productIds: ['p1'],
      method: 'mercadopago',
      couponCode: null,
      expectedTotalCents: 12000,
    });
    expect(start).not.toHaveBeenCalled();
  });

  it('el total esperado sale del precio con centavos sin errores de redondeo', async () => {
    const startCart = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    );
    renderPanel({ startCart, mercadoPago: true, priceMxn: 199.9 });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(startCart).toHaveBeenCalledWith(
        expect.objectContaining({ expectedTotalCents: 19990 }),
      );
    });
  });

  it('un pago de Mercado Pago en espera lleva al resultado de esa compra', async () => {
    const startCart = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'pending_payment' as const,
        checkoutId: CHECKOUT,
        method: 'mercadopago' as const,
      }),
    );
    renderPanel({ startCart, mercadoPago: true });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(screen.getByTestId('where').textContent).toBe(`/compra/resultado?carrito=${CHECKOUT}`);
    });
  });

  it.each([
    ['already_owned', t.lanes.commerce.purchase.failures.already_owned],
    ['not_configured', t.lanes.commerce.purchase.failures.not_configured],
    ['price_changed', t.lanes.commerce.purchase.failures.price_changed],
    ['min_charge', t.lanes.commerce.purchase.failures.min_charge],
    ['provider', t.lanes.commerce.purchase.failures.failed],
    ['cart_overlap', t.lanes.commerce.purchase.failures.failed],
  ] as const)('el fallo %s se dice con su texto', async (reason, message) => {
    const startCart = vi.fn(() => Promise.resolve({ ok: false as const, reason }));
    renderPanel({ startCart, mercadoPago: true });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    // Lo que ya tiene lleva además a Mis cursos
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        reason === 'already_owned' ? `${message} Ir a Mis cursos` : message,
      );
    });
    expect(screen.getByRole('button', { name: 'Ir a pagar' })).toHaveProperty('disabled', false);
  });

  it('sin precio no deja pagar ni pide nada', () => {
    const startCart = vi.fn();
    renderPanel({ startCart, mercadoPago: true, priceMxn: null });
    const button = screen.getByRole('button', { name: 'Ir a pagar' });
    expect(button).toHaveProperty('disabled', true);
    fireEvent.click(button);
    expect(startCart).not.toHaveBeenCalled();
  });
});

const order = (status: string, extra: Record<string, unknown> = {}): OrderStatusResult => ({
  ok: true,
  order: {
    id: ORDER,
    status: status as 'pending',
    method: 'oxxo',
    title: 'Mediastino',
    chargedMxn: 120,
    paidAt: null,
    expiresAt: null,
    hasAccess: false,
    ...extra,
  },
});

describe('PurchaseResultView', () => {
  it('pregunta cada pocos segundos y se actualiza cuando llega el pago', async () => {
    vi.useFakeTimers();
    const load = vi
      .fn()
      .mockResolvedValueOnce(order('pending'))
      .mockResolvedValueOnce(order('pending'))
      .mockResolvedValue(order('paid', { hasAccess: true }));
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} load={load} intervalMs={1000} />
      </MemoryRouter>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('Estamos esperando tu pago')).toBeTruthy();
    expect(screen.getByText(/OXXO/)).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.getByText('¡Gracias por tu pago!')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(load).toHaveBeenCalledTimes(3);
    expect(document.querySelector('[aria-live="polite"]')).toBeTruthy();
  });

  it('muestra cada estado final sin seguir preguntando', async () => {
    for (const [status, title] of [
      ['expired', 'Tu pago venció'],
      ['failed', 'No se pudo completar tu pago'],
      ['refunded', 'Este pago fue devuelto'],
    ] as const) {
      const load = vi.fn().mockResolvedValue(order(status));
      const view = render(
        <MemoryRouter>
          <PurchaseResultView orderId={ORDER} load={load} intervalMs={10} />
        </MemoryRouter>,
      );
      expect(await screen.findByText(title)).toBeTruthy();
      expect(load).toHaveBeenCalledTimes(1);
      view.unmount();
    }
  });

  it('una dirección sin orden válida dice que no encuentra la compra', () => {
    const load = vi.fn().mockResolvedValue({ ok: false, reason: 'not_found' });
    render(
      <MemoryRouter>
        <PurchaseResultView orderId="no-es-uuid" load={load} />
      </MemoryRouter>,
    );
    expect(screen.getByText('No encontramos esa compra')).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });

  it('desde otro dispositivo explica que el pago se registra igual', async () => {
    const load = vi.fn().mockResolvedValue({ ok: false, reason: 'device' });
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} load={load} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Revisa tu pago desde tu dispositivo activo')).toBeTruthy();
    expect(screen.getByText(/se registra igual/)).toBeTruthy();
  });

  it('con un fallo ofrece volver a revisar', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValue(order('paid', { hasAccess: true }));
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} load={load} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a revisar' }));
    expect(await screen.findByText('¡Gracias por tu pago!')).toBeTruthy();
  });

  it('una orden hija de Mercado Pago en espera dice que el pago está pendiente allá, sin fecha de ficha', async () => {
    const load = vi
      .fn()
      .mockResolvedValue(
        order('pending', { method: 'mercadopago', expiresAt: '2027-02-01T10:00:00Z' }),
      );
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} load={load} intervalMs={100000} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(t.lanes.commerce.result.pendingMercadoPago)).toBeTruthy();
    expect(screen.queryByText(/La ficha vale hasta/)).toBeNull();
    expect(screen.queryByText(t.lanes.commerce.result.pendingOxxo)).toBeNull();
  });

  it('una transferencia en espera no dice una fecha de ficha que ya pasó', async () => {
    const at = () => new Date('2027-01-30T10:00:00Z');
    const waitingFor = (expiresAt: string) =>
      vi.fn().mockResolvedValue(order('pending', { method: 'spei', expiresAt }));
    const ahead = render(
      <MemoryRouter>
        <PurchaseResultView
          orderId={ORDER}
          load={waitingFor('2027-02-01T10:00:00Z')}
          intervalMs={100000}
          now={at}
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText(t.lanes.commerce.result.pendingSpei)).toBeTruthy();
    expect(screen.getByText(/La ficha vale hasta/)).toBeTruthy();
    ahead.unmount();
    render(
      <MemoryRouter>
        <PurchaseResultView
          orderId={ORDER}
          load={waitingFor('2027-01-29T10:00:00Z')}
          intervalMs={100000}
          now={at}
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText(t.lanes.commerce.result.pendingSpei)).toBeTruthy();
    expect(screen.getByText(t.lanes.commerce.result.pendingKeep)).toBeTruthy();
    expect(screen.queryByText(/La ficha vale hasta/)).toBeNull();
  });

  it('si el alumno canceló en Stripe, una orden pendiente lo dice', async () => {
    const load = vi.fn().mockResolvedValue(order('pending'));
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} canceled load={load} intervalMs={100000} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('No se completó tu pago')).toBeTruthy();
  });
});

describe('PurchasePanel como abre Studiare, sin la página de Stripe', () => {
  const purchase = t.lanes.commerce.purchase;
  const CHECKOUT = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const KEY = 'pk_test_' + 'SimuladaPruebasStudiare0000000000';
  const closed = { stripeHosted: false, mercadoPago: true, wallets: true, walletKey: KEY };

  it('ofrece Mercado Pago y los botones, y con los botones no hay Ir a pagar', async () => {
    renderPanel(closed);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByText(purchase.methods.wallets.label)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: purchase.methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeTruthy();
    expect(screen.queryByRole('button', { name: purchase.submit })).toBeNull();
  });

  it('sin Mercado Pago ni llave no deja pagar y lo dice', () => {
    const start = vi.fn();
    renderPanel({ ...closed, mercadoPago: false, walletKey: null, start });
    expect(screen.getByText(purchase.failures.not_configured)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: purchase.submit })).toBeNull();
  });

  it('con los botones, el sí a cancelar no se reenvía al cambiar de forma de pago y volver', async () => {
    const request = () => (walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).request;
    const choose = (label: string) => {
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(label) }));
    };
    renderPanel(closed);
    choose(purchase.methods.applePay.label);
    await screen.findByTestId('botones-billetera');
    act(() => {
      (walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).onFailure({
        ok: false,
        reason: 'pending_overlap',
        waiting: { kind: 'checkout', id: CHECKOUT },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: purchase.waitingVoucher.discard }));
    expect(request()).toMatchObject({ discardCheckoutId: CHECKOUT });
    // Entre Apple Pay y Google Pay es el mismo intento y la misma sesión
    choose(purchase.methods.googlePay.label);
    expect(request()).toMatchObject({ discardCheckoutId: CHECKOUT });
    choose(purchase.methods.mercadopago.label);
    choose(purchase.methods.applePay.label);
    await screen.findByTestId('botones-billetera');
    expect(request()).not.toHaveProperty('discardCheckoutId');
  });

  it('una ficha sin pagar de una orden suelta se puede seguir, o cancelar y pagar esta', async () => {
    const startCart = vi
      .fn<NonNullable<React.ComponentProps<typeof PurchasePanel>['startCart']>>()
      .mockResolvedValueOnce({
        ok: false,
        reason: 'pending_overlap',
        waiting: { kind: 'order', id: ORDER },
      })
      .mockResolvedValueOnce({
        ok: true,
        kind: 'open',
        checkoutId: CHECKOUT,
        url: 'https://www.mercadopago.com.mx/x',
      });
    const redirect = vi.fn();
    renderPanel({ ...closed, startCart, redirect });
    fireEvent.click(screen.getByRole('button', { name: purchase.submit }));
    expect(
      await screen.findByRole('link', { name: purchase.waitingVoucher.follow }),
    ).toHaveAttribute('href', `/compra/resultado?orden=${ORDER}`);
    fireEvent.click(screen.getByRole('button', { name: purchase.waitingVoucher.discard }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalled();
    });
    expect(startCart).toHaveBeenLastCalledWith(
      expect.objectContaining({ discardCheckoutId: ORDER, method: 'mercadopago' }),
    );
  });
});
