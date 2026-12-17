// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OrderStatusResult } from '@/data/commerce/courseCheckout';
import { t } from '@/i18n/es-MX';
import { PurchasePanel } from './PurchasePanel';
import { PurchaseResultView } from './PurchaseResultScreen';

const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

const renderPanel = (props: Partial<React.ComponentProps<typeof PurchasePanel>> = {}) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <PurchasePanel productId="p1" title="Mediastino" priceMxn={120} {...props} />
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
      expect(screen.getByRole('alert').textContent).toBe('Ya tienes acceso a este curso.');
    });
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

  it('con Mercado Pago ofrece las dos, con Mercado Pago elegido de entrada', () => {
    renderPanel({ mercadoPago: true, wallets: true });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Mercado Pago/ })).toBeChecked();
    expect(screen.getByText(methods.wallets.hint)).toBeTruthy();
  });

  it('elegida la billetera, compra por el carrito con card y sale a Stripe', async () => {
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
    renderPanel({ start, startCart, redirect, mercadoPago: true, wallets: true });
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) }));
    fireEvent.click(screen.getByRole('button', { name: 'Ir a pagar' }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
    });
    expect(startCart).toHaveBeenCalledWith(
      expect.objectContaining({ productIds: ['p1'], method: 'card', expectedTotalCents: 12000 }),
    );
    expect(start).not.toHaveBeenCalled();
  });

  it('sin Mercado Pago, la tarjeta de Stripe dice que ahí salen las billeteras', () => {
    renderPanel({ mercadoPago: false, wallets: true });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
  });

  const WALLET_KEY = 'pk_test_' + 'SimuladaPruebasStudiare0000000000';
  // El módulo de los botones ya está cargado, para que la espera de abajo no dependa de cuánto tarda en importarse
  beforeAll(async () => {
    await import('@/features/billing/wallet/CourseWalletPay');
  });
  // Deja pasar el tiempo en que los botones ya se habrían montado y pedido su sesión. React tarda unos 300 ms en
  // mostrar lo que carga con lazy, así que una espera más corta no vería el fallo
  const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

  it('con la llave publicable, abrir el panel no pide ninguna sesión ni crea una compra', async () => {
    const start = vi.fn();
    const startCart = vi.fn(() => new Promise<never>(() => undefined));
    renderPanel({ start, startCart, mercadoPago: true, wallets: true, walletKey: WALLET_KEY });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Mercado Pago/ })).toBeChecked();
    await settle();
    expect(startCart).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('con la llave publicable, al elegir la billetera pide la sesión de los botones directos', async () => {
    const startCart = vi.fn(() => new Promise<never>(() => undefined));
    renderPanel({ startCart, mercadoPago: true, wallets: true, walletKey: WALLET_KEY });
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) }));
    await waitFor(() => {
      expect(startCart).toHaveBeenCalledWith({
        productIds: ['p1'],
        couponCode: null,
        expectedTotalCents: 12000,
        method: 'card',
        wallet: true,
      });
    });
    expect(startCart).toHaveBeenCalledTimes(1);
  });

  it('sin Mercado Pago y con la llave, la tarjeta ya elegida de entrada tampoco pide sesión al abrir', async () => {
    const start = vi.fn();
    const startCart = vi.fn(() => new Promise<never>(() => undefined));
    renderPanel({ start, startCart, mercadoPago: false, wallets: true, walletKey: WALLET_KEY });
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
    await settle();
    expect(startCart).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });
});

describe('PurchasePanel con Mercado Pago (bandera courseMercadoPago)', () => {
  const methods = t.lanes.commerce.purchase.methods;
  const CHECKOUT = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
  const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc';

  it('ofrece solo Mercado Pago, ya elegido, con su explicación', () => {
    renderPanel({ mercadoPago: true });
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Mercado Pago/ })).toBeChecked();
    expect(screen.getByText(methods.mercadopago.hint)).toBeTruthy();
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
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(message);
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

  it('si el alumno canceló en Stripe, una orden pendiente lo dice', async () => {
    const load = vi.fn().mockResolvedValue(order('pending'));
    render(
      <MemoryRouter>
        <PurchaseResultView orderId={ORDER} canceled load={load} intervalMs={100000} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Cancelaste el pago')).toBeTruthy();
  });
});
