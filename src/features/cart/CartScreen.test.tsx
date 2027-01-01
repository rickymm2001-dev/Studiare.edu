// @vitest-environment jsdom
// La pantalla del carrito, con la cotización y el cobro del servidor simulados. Ningún precio sale de la pantalla,
// todo lo da quote_course_cart
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuoteResult } from '@/data/commerce/cartCheckout';
import { addToCart, readCart, resetCartMemory } from '@/data/commerce/cartStore';
import { discardState } from '@/data/commerce/voucherDiscard';
import { t } from '@/i18n/es-MX';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import type { CourseWalletPayProps } from '@/features/billing/wallet/CourseWalletPay';
import { CartScreen, type CartScreenProps } from './CartScreen';
import { A, accepted, B, C, CHECKOUT, line, rejected } from './cartTestKit';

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

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetCartMemory();
});

const copy = t.lanes.cart;
const detail = courseDetailLaneText.cart;
const price = (mxn: number): string => t.billing.price(mxn);
/** El total de la cuenta. En el teléfono se repite junto al botón, oculto para el lector de pantalla */
const total = (summary: HTMLElement, mxn: number): HTMLElement =>
  within(summary).getByText(price(mxn), { ignore: '[aria-hidden]' });

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

// Por omisión con la página de Stripe ofrecida (courseStripeHosted). Como abre Studiare, sin ella, está al final
function mount(props: CartScreenProps = {}, state: unknown = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/carrito', state }]}>
      <Routes>
        <Route
          path="/carrito"
          element={
            <CartScreen
              enabled={() => true}
              signedOut={false}
              stripeHosted={() => true}
              {...props}
            />
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** La lista de cursos de la izquierda. La caja Tu carrito trae otra lista, la de lo que incluye */
const findLines = async () =>
  within(await screen.findByRole('region', { name: copy.screen.linesLabel })).findByRole('list');

const fill = (...ids: string[]) => {
  for (const id of ids) addToCart(id);
};

/** Una cotización sin cupón de dos cursos */
const two = (code: string | null = null, discount = 0, oxxoMaxMxn: number | null = null) =>
  accepted([line(A, 100, discount), line(B, 60)], { code, oxxoMaxMxn });

describe('el carrito, vacío y apagado', () => {
  it('con la bandera apagada lleva al catálogo y no pide nada', () => {
    fill(A);
    const quote = vi.fn();
    render(
      <MemoryRouter initialEntries={['/carrito']}>
        <Routes>
          <Route path="/carrito" element={<CartScreen enabled={() => false} quote={quote} />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where').textContent).toBe(t.lanes.content.paths.store);
    expect(quote).not.toHaveBeenCalled();
  });

  it('vacío invita a ver cursos y no cotiza', () => {
    const quote = vi.fn();
    mount({ quote });
    expect(screen.getByRole('heading', { level: 1, name: copy.screen.title })).toBeVisible();
    expect(screen.getByText(copy.screen.empty.title)).toBeVisible();
    expect(screen.getByRole('link', { name: copy.screen.empty.action })).toHaveAttribute(
      'href',
      t.lanes.content.paths.store,
    );
    expect(quote).not.toHaveBeenCalled();
  });
});

describe('el carrito con cursos', () => {
  it('muestra cargando y luego los cursos con el total que dio el servidor', async () => {
    fill(A, B);
    const quote = vi.fn(() => Promise.resolve(two('PRUEBA', 10)));
    mount({ quote });
    expect(screen.getByText(copy.screen.loading)).toBeInTheDocument();
    const list = await findLines();
    expect(within(list).getByText('Anatomía del tórax')).toBeVisible();
    expect(within(list).getByText('Fisiología renal')).toBeVisible();
    expect(quote).toHaveBeenCalledWith([A, B], null, null);
    const summary = screen.getByRole('complementary', { name: copy.screen.summaryLabel });
    expect(within(summary).getAllByText(price(160)).length).toBeGreaterThan(0);
    expect(within(summary).getByText(`−${price(10)}`)).toBeVisible();
    expect(total(summary, 150)).toBeVisible();
    expect(within(summary).getByText(copy.summary.discount('PRUEBA'))).toBeVisible();
  });

  it('quita una línea del carrito y vuelve a cotizar con las demás', async () => {
    fill(A, B);
    const quote = vi.fn((ids: readonly string[]) =>
      Promise.resolve(accepted(ids.map((id) => line(id, 40)))),
    );
    mount({ quote });
    await findLines();
    fireEvent.click(
      screen.getByRole('button', { name: copy.screen.removeLabel('Anatomía del tórax') }),
    );
    await waitFor(() => {
      expect(quote).toHaveBeenLastCalledWith([B], null, null);
    });
    expect(readCart()).toEqual([B]);
    expect(await screen.findByText(copy.screen.removed('Anatomía del tórax'))).toBeInTheDocument();
  });

  it('al quitar el último curso queda el estado vacío', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve(accepted([line(A, 40)])) });
    await findLines();
    fireEvent.click(
      screen.getByRole('button', { name: copy.screen.removeLabel('Anatomía del tórax') }),
    );
    expect(await screen.findByText(copy.screen.empty.title)).toBeVisible();
  });

  it('un fallo de la nube muestra el error con su reintento', async () => {
    fill(A);
    const quote = vi
      .fn<() => Promise<QuoteResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce(accepted([line(A, 40)]));
    mount({ quote });
    expect(await screen.findByText(copy.screen.error.title)).toBeVisible();
    // Junto al error no queda un recuadro de carga que nunca termina
    const summary = screen.getByRole('complementary', { name: copy.screen.summaryLabel });
    expect(summary).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole('button', { name: t.states.error.retry }));
    expect(await findLines()).toBeVisible();
    expect(quote).toHaveBeenCalledTimes(2);
  });

  it('desde otro dispositivo lo dice y no pide pagar', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve({ ok: false, reason: 'device' }) });
    expect(await screen.findByText(copy.screen.device.title)).toBeVisible();
    expect(screen.queryByRole('button', { name: copy.pay.submit })).toBeNull();
  });
});

describe('cupones', () => {
  it('aplica un código y lo manda al servidor, y quitarlo vuelve a cotizar sin él', async () => {
    fill(A, B);
    const quote = vi.fn((_ids: readonly string[], code: string | null) =>
      Promise.resolve(code ? two(code, 12) : two()),
    );
    mount({ quote });
    await findLines();
    fireEvent.change(screen.getByLabelText(copy.coupon.label), { target: { value: ' ahorro5 ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
    // El texto sale en el cuadro del cupón y en el aviso para lectores de pantalla
    expect((await screen.findAllByText(copy.coupon.applied('AHORRO5'))).length).toBeGreaterThan(0);
    expect(quote).toHaveBeenLastCalledWith([A, B], 'AHORRO5', null);
    expect(screen.getByText(`−${price(12)}`)).toBeVisible();
    // En una tableta también se toca con el dedo. Solo se encoge en computadora
    const removeCoupon = screen.getByRole('button', { name: copy.coupon.remove });
    expect(removeCoupon).toHaveClass('max-lg:min-h-touch');
    expect(removeCoupon.className).not.toMatch(/(^|\s)sm:min-h/);
    fireEvent.click(removeCoupon);
    await waitFor(() => {
      expect(quote).toHaveBeenLastCalledWith([A, B], null, null);
    });
    expect(await screen.findByLabelText(copy.coupon.label)).toBeVisible();
    expect(screen.queryByText(`−${price(12)}`)).toBeNull();
  });

  it('al volver de la página de pago sin pagar, el cupón aceptado sigue puesto', async () => {
    fill(A);
    const quote = vi.fn((_ids: readonly string[], code: string | null) =>
      Promise.resolve(accepted([line(A, 4000)], code ? { code } : {})),
    );
    mount({ quote });
    await screen.findByLabelText(copy.coupon.label);
    fireEvent.change(screen.getByLabelText(copy.coupon.label), { target: { value: 'uady50' } });
    fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
    expect((await screen.findAllByText(copy.coupon.applied('UADY50'))).length).toBeGreaterThan(0);
    // La página de pago saca al alumno del sitio, y al volver el carrito se carga desde cero
    cleanup();
    quote.mockClear();
    mount({ quote });
    expect((await screen.findAllByText(copy.coupon.applied('UADY50'))).length).toBeGreaterThan(0);
    expect(quote).toHaveBeenCalledWith([A], 'UADY50', null);
    // Quitarlo también lo olvida
    fireEvent.click(screen.getByRole('button', { name: copy.coupon.remove }));
    await screen.findByLabelText(copy.coupon.label);
    cleanup();
    mount({ quote });
    expect(await screen.findByLabelText(copy.coupon.label)).toBeVisible();
  });

  it('el mismo cupón se puede volver a intentar después de un rechazo', async () => {
    fill(A);
    const quote = vi.fn((_ids: readonly string[], code: string | null) =>
      Promise.resolve(
        code ? rejected('coupon_invalid', { couponReason: 'expired' }) : accepted([line(A, 100)]),
      ),
    );
    mount({ quote });
    const apply = async () => {
      fireEvent.change(await screen.findByLabelText(copy.coupon.label), {
        target: { value: 'MALO1' },
      });
      fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
      await screen.findByText(copy.coupon.reasons.expired);
    };
    await apply();
    const asked = () => quote.mock.calls.filter(([, code]) => code === 'MALO1').length;
    expect(asked()).toBe(1);
    await apply();
    await waitFor(() => {
      expect(asked()).toBe(2);
    });
  });

  it.each(Object.entries(copy.coupon.reasons))(
    'si el servidor rechaza el cupón (%s) lo dice y cotiza sin él',
    async (reason, message) => {
      fill(A, B);
      const quote = vi.fn((_ids: readonly string[], code: string | null) =>
        Promise.resolve(code ? rejected('coupon_invalid', { couponReason: reason }) : two()),
      );
      mount({ quote });
      await findLines();
      fireEvent.change(screen.getByLabelText(copy.coupon.label), { target: { value: 'MALO1' } });
      fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.queryByText(copy.coupon.applied('MALO1'))).toBeNull();
      // El carrito sigue cotizado sin el cupón y se puede pagar
      expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
      expect(screen.getAllByText(price(160)).length).toBeGreaterThan(0);
    },
  );
});

describe('pagar', () => {
  it('manda los cursos, el método, el cupón y el total que se vio, y sale a la página de pago', async () => {
    fill(A, B);
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        checkoutId: CHECKOUT,
        url: 'https://checkout.stripe.com/c/pay/cs_1',
      }),
    );
    const redirect = vi.fn();
    mount({ quote: () => Promise.resolve(two('PRUEBA', 10)), start, redirect });
    await findLines();
    fireEvent.click(
      screen.getByRole('radio', { name: new RegExp(t.lanes.commerce.purchase.methods.spei.label) }),
    );
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_1');
    });
    expect(start).toHaveBeenCalledWith({
      productIds: [A, B],
      method: 'spei',
      couponCode: 'PRUEBA',
      expectedTotalCents: 15000,
    });
    // El carrito no se vacía aquí, se vacía al ver el resultado del pago
    expect(readCart()).toEqual([A, B]);
  });

  it('un pago que ya estaba en espera lleva a la pantalla de resultado de la compra', async () => {
    fill(A);
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'pending_payment' as const,
        checkoutId: CHECKOUT,
        method: 'oxxo' as const,
      }),
    );
    mount({ quote: () => Promise.resolve(accepted([line(A, 40)])), start });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    expect((await screen.findByTestId('where')).textContent).toBe(
      `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
    );
  });

  it('si el total cambió avisa con el total nuevo del servidor y vuelve a cotizar', async () => {
    fill(A, B);
    const quote = vi
      .fn<() => Promise<QuoteResult>>()
      .mockResolvedValueOnce(two())
      .mockResolvedValue(accepted([line(A, 90), line(B, 60)]));
    const start = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'price_changed' as const, amountCents: 15000 }),
    );
    mount({ quote, start });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    expect(
      await screen.findByText(copy.pay.totalChanged(price(150), copy.pay.submit)),
    ).toBeVisible();
    expect(quote).toHaveBeenCalledTimes(2);
    // Nada se cobró y se puede pagar con el total nuevo
    expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
  });

  describe('con créditos por invitar', () => {
    const credits = { availableMxn: 120, usableMxn: 30, maxSharePercent: 50, withCoupon: true };
    const withCredits = (applied: number, code: string | null = null) =>
      accepted([{ ...line(A, 60), chargedMxn: 60 - applied }], {
        code,
        credits,
        creditsMxn: applied,
      });

    it('no se usan solos. Al marcarlos baja el total, y la compra dice que se usaron', async () => {
      fill(A);
      const quote = vi.fn((_ids: readonly string[], _code: string | null, use: boolean | null) =>
        Promise.resolve(withCredits(use === true ? 30 : 0)),
      );
      const start = vi.fn(() =>
        Promise.resolve({ ok: false as const, reason: 'provider' as const }),
      );
      mount({ quote, start });
      const box = await screen.findByRole('checkbox', { name: copy.credits.label });
      expect(box).not.toBeChecked();
      expect(
        screen.getByText(/Tienes 120 créditos\. En esta compra puedes usar 30 créditos/),
      ).toBeVisible();
      expect(quote).toHaveBeenLastCalledWith([A], null, null);
      fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
      await waitFor(() => {
        expect(start).toHaveBeenLastCalledWith({
          productIds: [A],
          method: 'card',
          couponCode: null,
          expectedTotalCents: 6000,
        });
      });

      fireEvent.click(box);
      // Se marca al instante, sin esperar al servidor, y mientras tanto no se puede pagar el total viejo
      expect(box).toBeChecked();
      expect(screen.getByRole('button', { name: copy.pay.submit })).toBeDisabled();
      expect(await screen.findByText(copy.summary.credits)).toBeVisible();
      expect(quote).toHaveBeenLastCalledWith([A], null, true);
      expect(box).toBeChecked();
      expect(screen.getByText(`−${price(30)}`)).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
      await waitFor(() => {
        expect(start).toHaveBeenLastCalledWith({
          productIds: [A],
          method: 'card',
          couponCode: null,
          expectedTotalCents: 3000,
          useCredits: true,
        });
      });

      fireEvent.click(box);
      await waitFor(() => {
        expect(quote).toHaveBeenLastCalledWith([A], null, false);
      });
      await waitFor(() => {
        expect(box).not.toBeChecked();
      });
    });

    it('si regresa a una compra en espera que los usa, ya salen marcados', async () => {
      fill(A);
      mount({ quote: () => Promise.resolve(withCredits(30)) });
      expect(await screen.findByRole('checkbox', { name: copy.credits.label })).toBeChecked();
    });

    it('con un cupón también se pueden usar, y el resumen trae los dos descuentos', async () => {
      fill(A);
      mount({
        quote: () =>
          Promise.resolve(accepted([line(A, 60, 10)], { code: 'PRUEBA', credits, creditsMxn: 30 })),
      });
      expect(await screen.findByRole('checkbox', { name: copy.credits.label })).toBeEnabled();
      expect(screen.getByText(copy.coupon.applied('PRUEBA'), { selector: 'p.m-0' })).toBeVisible();
      const summary = screen.getByRole('complementary', { name: copy.screen.summaryLabel });
      expect(within(summary).getByText(copy.summary.discount('PRUEBA'))).toBeVisible();
      expect(within(summary).getByText(`−${price(10)}`)).toBeVisible();
      expect(within(summary).getByText(`−${price(30)}`)).toBeVisible();
      expect(total(summary, 20)).toBeVisible();
    });

    it('con la base de antes dice la regla de antes, con y sin cupón', async () => {
      fill(A);
      const before = { ...credits, withCoupon: false };
      mount({
        quote: (_ids, code) =>
          Promise.resolve(
            code === null
              ? accepted([line(A, 60)], { credits: before })
              : accepted([line(A, 60, 10)], { code, credits: { ...before, usableMxn: 0 } }),
          ),
      });
      expect(await screen.findByText(/no se juntan con un cupón/)).toBeVisible();
      fireEvent.change(screen.getByLabelText(copy.coupon.label), { target: { value: 'PRUEBA' } });
      fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
      expect(await screen.findByText(/Quita el cupón si prefieres usarlos/)).toBeVisible();
      expect(screen.getByRole('checkbox', { name: copy.credits.label })).toBeDisabled();
      expect(screen.queryByText(/no llega al pago mínimo/)).toBeNull();
    });

    it('si el mínimo frenó los créditos dice por qué', async () => {
      fill(A);
      mount({
        quote: () =>
          Promise.resolve(
            accepted([line(A, 60)], {
              credits: { ...credits, maxSharePercent: 100, heldForMinMxn: 20 },
              creditsMxn: 30,
            }),
          ),
      });
      expect(await screen.findByText(/No caben más porque el pago mínimo es de/)).toBeVisible();
    });

    describe('cuando el cupón y los créditos cubren todo', () => {
      const full = { availableMxn: 120, usableMxn: 50, maxSharePercent: 100, withCoupon: true };
      const zero = () =>
        accepted([line(A, 60, 10)], { code: 'PRUEBA', credits: full, creditsMxn: 50 });

      it('no pide forma de pago, confirma sin pasarela y lleva al resultado', async () => {
        fill(A);
        const start = vi.fn(() =>
          Promise.resolve({ ok: true as const, kind: 'paid' as const, checkoutId: CHECKOUT }),
        );
        const redirect = vi.fn();
        mount({ quote: () => Promise.resolve(zero()), start, redirect });
        const confirm = await screen.findByRole('button', { name: copy.pay.confirm });
        expect(screen.getByText(copy.pay.freeNote)).toBeVisible();
        expect(screen.queryAllByRole('radio')).toHaveLength(0);
        expect(screen.queryByRole('button', { name: copy.pay.submit })).toBeNull();
        fireEvent.click(confirm);
        // El segundo clic no manda otra compra
        fireEvent.click(confirm);
        expect((await screen.findByTestId('where')).textContent).toBe(
          `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
        );
        expect(start).toHaveBeenCalledTimes(1);
        expect(start).toHaveBeenCalledWith({
          productIds: [A],
          method: 'card',
          couponCode: 'PRUEBA',
          expectedTotalCents: 0,
          useCredits: true,
        });
        expect(redirect).not.toHaveBeenCalled();
      });

      it('se puede confirmar aunque no haya ninguna forma de cobro prendida', async () => {
        fill(A);
        mount({
          quote: () => Promise.resolve(zero()),
          stripeHosted: () => false,
          mercadoPago: () => false,
          wallets: () => false,
        });
        expect(await screen.findByRole('button', { name: copy.pay.confirm })).toBeEnabled();
        expect(screen.queryByText(copy.pay.failures.not_configured)).toBeNull();
      });
    });

    it('con el total bajo el mínimo ofrece cubrirlo completo, y el cupón se puede quitar', async () => {
      fill(A);
      const quote = vi.fn((_ids: readonly string[], code: string | null) =>
        Promise.resolve(
          code === null
            ? accepted([line(A, 60)])
            : rejected('min_charge', {
                minChargeMxn: 20,
                credits: {
                  availableMxn: 120,
                  usableMxn: 15,
                  maxSharePercent: 100,
                  withCoupon: true,
                },
              }),
        ),
      );
      mount({ quote });
      await findLines();
      fireEvent.change(screen.getByLabelText(copy.coupon.label), { target: { value: 'PRUEBA' } });
      fireEvent.click(screen.getByRole('button', { name: copy.coupon.apply }));
      expect(await screen.findByText(copy.screen.minChargeCredits(price(20)))).toBeVisible();
      fireEvent.click(screen.getByRole('checkbox', { name: copy.credits.label }));
      await waitFor(() => {
        expect(quote).toHaveBeenLastCalledWith([A], 'PRUEBA', true);
      });
      fireEvent.click(await screen.findByRole('button', { name: copy.coupon.remove }));
      await waitFor(() => {
        expect(quote).toHaveBeenLastCalledWith([A], null, true);
      });
    });

    it('sin saldo, o con los créditos apagados, no aparece nada', async () => {
      fill(A);
      mount({
        quote: () =>
          Promise.resolve(
            accepted([line(A, 60)], {
              credits: { availableMxn: 0, usableMxn: 0, maxSharePercent: 50, withCoupon: true },
            }),
          ),
      });
      await findLines();
      expect(screen.queryByRole('checkbox')).toBeNull();
    });
  });

  it('OXXO se desactiva con su explicación cuando el total pasa del tope del servidor', async () => {
    fill(A, B);
    mount({ quote: () => Promise.resolve(two(null, 0, 100)) });
    await findLines();
    const oxxo = screen.getByRole('radio', {
      name: new RegExp(t.lanes.commerce.purchase.methods.oxxo.label),
    });
    expect(oxxo).toBeDisabled();
    expect(screen.getByText(copy.pay.oxxoOver(price(100)))).toBeVisible();
  });

  it('OXXO sigue disponible si el total no pasa del tope', async () => {
    fill(A, B);
    mount({ quote: () => Promise.resolve(two(null, 0, 5000)) });
    await findLines();
    expect(
      screen.getByRole('radio', { name: new RegExp(t.lanes.commerce.purchase.methods.oxxo.label) }),
    ).toBeEnabled();
  });

  it('si el servidor dice que OXXO no acepta el monto, avisa y vuelve a cotizar', async () => {
    fill(A);
    const quote = vi.fn(() => Promise.resolve(accepted([line(A, 40)])));
    const start = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'method_limit' as const }),
    );
    mount({ quote, start });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.pay.failures.method_limit);
    await waitFor(() => {
      expect(quote).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    'unauthorized',
    'pending_overlap',
    'provider',
    'not_configured',
    'unsafe_url',
    'failed',
  ] as const)('el fallo %s se dice con su texto', async (reason) => {
    fill(A);
    const start = vi.fn(() => Promise.resolve({ ok: false as const, reason }));
    mount({ quote: () => Promise.resolve(accepted([line(A, 40)])), start });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(copy.pay.failures[reason]);
    // Solo el aviso del pago en espera que estorba lleva a Mis compras, que es donde se ve ese pago
    const link = within(alert).queryByRole('link', {
      name: t.lanes.commerce.purchase.seeMyPurchases,
    });
    if (reason === 'pending_overlap') expect(link).toHaveAttribute('href', '/cuenta/compras');
    else expect(link).toBeNull();
  });
});

describe('pagar con Mercado Pago (bandera courseMercadoPago)', () => {
  const methods = t.lanes.commerce.purchase.methods;
  const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc';

  it('prendida, la única forma de pago es Mercado Pago, ya elegida, sin texto debajo', async () => {
    fill(A, B);
    mount({ quote: () => Promise.resolve(two(null, 0, 100)), mercadoPago: () => true });
    await findLines();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(1);
    const mp = screen.getByRole('radio', { name: new RegExp(methods.mercadopago.label) });
    expect(mp).toBeChecked();
    expect(mp).toHaveTextContent(/^Mercado Pago$/);
    // Las de Stripe no salen, ni el aviso del tope de OXXO de Stripe
    for (const method of ['card', 'oxxo', 'spei'] as const) {
      expect(screen.queryByText(methods[method].hint)).toBeNull();
    }
    expect(screen.queryByText(copy.pay.oxxoOver(price(100)))).toBeNull();
  });

  it('prendida, manda el método mercadopago con el cupón y el total que se vio, y sale a Mercado Pago', async () => {
    fill(A, B);
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        checkoutId: CHECKOUT,
        url: MP_URL,
      }),
    );
    const redirect = vi.fn();
    mount({
      quote: () => Promise.resolve(two('PRUEBA', 10)),
      start,
      redirect,
      mercadoPago: () => true,
    });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(MP_URL);
    });
    expect(start).toHaveBeenCalledWith({
      productIds: [A, B],
      method: 'mercadopago',
      couponCode: 'PRUEBA',
      expectedTotalCents: 15000,
    });
    expect(readCart()).toEqual([A, B]);
  });

  it('prendida, un pago de Mercado Pago en espera lleva a la pantalla de resultado', async () => {
    fill(A);
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'pending_payment' as const,
        checkoutId: CHECKOUT,
        method: 'mercadopago' as const,
      }),
    );
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      start,
      mercadoPago: () => true,
    });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    expect((await screen.findByTestId('where')).textContent).toBe(
      `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
    );
  });

  it('apagada, todo queda como antes con tarjeta, OXXO y SPEI, sin Mercado Pago', async () => {
    fill(A);
    const start = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'failed' as const }));
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      start,
      mercadoPago: () => false,
    });
    await findLines();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: new RegExp(methods.card.label) })).toBeChecked();
    expect(screen.queryByRole('radio', { name: new RegExp(methods.mercadopago.label) })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    await waitFor(() => {
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ method: 'card' }));
    });
  });
});

describe('Apple Pay y Google Pay (bandera courseWallets)', () => {
  const purchase = t.lanes.commerce.purchase;
  const methods = purchase.methods;
  const STRIPE_URL = 'https://checkout.stripe.com/c/pay/cs_test_1';

  it('con Mercado Pago salen tres botones con solo su nombre, y Mercado Pago sigue elegido de entrada', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => true,
      wallets: () => true,
    });
    await findLines();
    const group = screen.getByRole('radiogroup', { name: copy.pay.methodsLabel });
    // El texto completo de cada botón es su nombre. No hay descripción debajo
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Mercado Pago', 'Apple Pay', 'Google Pay']);
    expect(within(group).getByRole('radio', { name: 'Mercado Pago' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Apple Pay' })).not.toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Google Pay' })).not.toBeChecked();
  });

  it('Ir a pagar va en su lugar, debajo de las formas de pago, sin quedarse fijo encima de ellas', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => true,
      wallets: () => true,
    });
    await findLines();
    const pay = screen.getByRole('button', { name: copy.pay.submit });
    const last = screen.getByRole('radio', { name: 'Google Pay' });
    expect(last.compareDocumentPosition(pay)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(pay.closest('.sticky, .fixed')).toBeNull();
  });

  it.each(['Apple Pay', 'Google Pay'])(
    'con la página de Stripe, %s manda card y sale a ella sin montar botones',
    async (name) => {
      fill(A);
      const start = vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          kind: 'open' as const,
          checkoutId: CHECKOUT,
          url: STRIPE_URL,
        }),
      );
      const redirect = vi.fn();
      mount({
        quote: () => Promise.resolve(accepted([line(A, 40)])),
        start,
        redirect,
        mercadoPago: () => true,
        wallets: () => true,
        walletKey: () => 'pk_test_' + 'SimuladaPruebasStudiare0000000000',
      });
      await findLines();
      walletProbe.mockClear();
      fireEvent.click(screen.getByRole('radio', { name }));
      expect(screen.getByRole('radio', { name })).toBeChecked();
      await lazySettled();
      // Sin botones en la página tampoco sale el aviso de que este navegador no los tiene
      expect(walletProbe).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
      await waitFor(() => {
        expect(redirect).toHaveBeenCalledWith(STRIPE_URL);
      });
      // La sesión de la página de Stripe se pide sin wallet, que es la de los botones
      expect(start).toHaveBeenCalledTimes(1);
      expect(start).toHaveBeenCalledWith({
        productIds: [A],
        method: 'card',
        couponCode: null,
        expectedTotalCents: 4000,
      });
    },
  );

  it('sin Mercado Pago, la opción de tarjeta de Stripe dice que ahí salen las billeteras', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => false,
      wallets: () => true,
    });
    await findLines();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
  });

  const WALLET_KEY = 'pk_test_' + 'SimuladaPruebasStudiare0000000000';
  const withKey = (props: CartScreenProps = {}) =>
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => true,
      wallets: () => true,
      walletKey: () => WALLET_KEY,
      ...props,
    });
  beforeEach(() => {
    walletProbe.mockClear();
  });

  it('con la llave publicable, abrir el carrito no monta los botones ni pide ninguna sesión', async () => {
    fill(A);
    const start = vi.fn();
    withKey({ start, stripeHosted: () => false });
    await findLines();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Mercado Pago' })).toBeChecked();
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it('con la llave publicable, al elegir la billetera monta los botones con lo que el alumno ve', async () => {
    fill(A);
    const start = vi.fn();
    withKey({ start, stripeHosted: () => false });
    await findLines();
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
    expect(walletProbe).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishableKey: WALLET_KEY,
        request: { productIds: [A], couponCode: null, expectedTotalCents: 4000 },
        start,
      }),
    );
    // Pasar a Google Pay no pide otra sesión, porque se cobra lo mismo
    const { request } = walletProbe.mock.lastCall?.[0] as CourseWalletPayProps;
    fireEvent.click(screen.getByRole('radio', { name: methods.googlePay.label }));
    expect(screen.getByRole('radio', { name: methods.googlePay.label })).toBeChecked();
    expect(screen.getByTestId('botones-billetera')).toBeInTheDocument();
    expect((walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).request).toEqual(request);
    // Con la billetera elegida a propósito no hace falta el botón de mostrar
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
  });

  it('con la llave publicable, volver a Mercado Pago quita los botones y paga con Mercado Pago', async () => {
    fill(A);
    const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc';
    const start = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        kind: 'open' as const,
        checkoutId: CHECKOUT,
        url: MP_URL,
      }),
    );
    const redirect = vi.fn();
    withKey({ start, redirect, stripeHosted: () => false });
    await findLines();
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.mercadopago.label) }));
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(MP_URL);
    });
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ method: 'mercadopago' }));
  });

  it('sin Mercado Pago y con la llave, la tarjeta ya elegida de entrada tampoco monta los botones al abrir', async () => {
    fill(A);
    const start = vi.fn();
    withKey({ start, mercadoPago: () => false });
    await findLines();
    expect(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) })).toBeChecked();
    await lazySettled();
    expect(walletProbe).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('sin Mercado Pago y con la llave, Mostrar Apple Pay y Google Pay monta los botones', async () => {
    fill(A);
    withKey({ mercadoPago: () => false });
    await findLines();
    // La tarjeta ya viene elegida y elegirla otra vez no avisa. El botón es el camino
    fireEvent.click(screen.getByRole('button', { name: purchase.showWallets }));
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
    // Con otra forma de pago los botones se van, y al volver a la tarjeta regresan
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.oxxo.label) }));
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.wallets.label) }));
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
  });

  it('sin la llave publicable no hay botón de mostrar, la opción lleva a la página de Stripe', async () => {
    fill(A);
    withKey({ mercadoPago: () => false, walletKey: () => null });
    await findLines();
    expect(screen.getByText(methods.wallets.hint)).toBeVisible();
    expect(screen.queryByRole('button', { name: purchase.showWallets })).toBeNull();
  });

  it('apagada, Mercado Pago queda como única opción', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => true,
      wallets: () => false,
    });
    await findLines();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByText(methods.wallets.hint)).toBeNull();
  });
});

describe('cursos que no se pueden cobrar', () => {
  it('uno que ya tienes se señala y no bloquea al resto, que se paga solo', async () => {
    fill(A, B);
    const quote = vi.fn((ids: readonly string[]) =>
      Promise.resolve(
        ids.includes(A)
          ? rejected('already_owned', { productId: A })
          : accepted(ids.map((id) => line(id, 60))),
      ),
    );
    const start = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'failed' as const }));
    mount({ quote, start });
    expect(await screen.findByText(copy.screen.flags.already_owned)).toBeVisible();
    // Lo que ya tiene se abre en Mis cursos
    expect(
      within(screen.getByText(copy.screen.flags.already_owned)).getByRole('link', {
        name: t.lanes.content.store.goToMyCourses,
      }),
    ).toHaveAttribute('href', '/mis-cursos');
    expect(screen.getByText(copy.screen.flagsSummary(1))).toBeVisible();
    // El servidor nunca dio su título porque lo rechazó, así que sale el nombre genérico
    expect(screen.getByText(copy.screen.unknownProduct)).toBeVisible();
    expect(screen.getByText('Fisiología renal')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    await waitFor(() => {
      expect(start).toHaveBeenCalled();
    });
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ productIds: [B] }));
  });

  it('la cuenta solo suma lo que se cobra y no repite la lista', async () => {
    fill(A, B);
    const offer = (productId: string, priceMxn: number) => ({
      productId,
      priceMxn,
      accessMonths: 6,
    });
    const block = (id: string, productId: string, title: string, priceMxn: number) => ({
      id,
      subjectId: 's1',
      slug: id,
      title,
      description: '',
      position: 0,
      offer: offer(productId, priceMxn),
      lessons: [],
    });
    mount({
      quote: (ids) =>
        Promise.resolve(
          ids.includes(A)
            ? rejected('already_owned', { productId: A })
            : accepted(ids.map((id) => line(id, 60))),
        ),
      loadCatalog: () =>
        Promise.resolve({
          ok: true as const,
          catalog: {
            subjects: [
              {
                id: 's1',
                slug: 'materia',
                title: 'Materia',
                description: '',
                position: 0,
                offer: null,
                blocks: [
                  block('b1', A, 'Anatomía del tórax', 100),
                  block('b2', B, 'Fisiología renal', 60),
                ],
              },
            ],
          },
        }),
    });
    expect(await screen.findByText(copy.screen.flags.already_owned)).toBeVisible();
    const summary = screen.getByRole('complementary', { name: copy.screen.summaryLabel });
    expect((await within(summary).findAllByText(price(60))).length).toBeGreaterThan(0);
    expect(within(summary).queryByText(price(160))).toBeNull();
    expect(within(summary).queryByText('Fisiología renal')).toBeNull();
    // Cada renglón de la lista dice qué es y de qué curso
    expect(await screen.findAllByText(copy.screen.about.unit('Materia'))).toHaveLength(2);
  });

  it('junto al botón de pagar dice en qué cuenta queda el acceso', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve(accepted([line(A, 60)])) });
    expect(await screen.findByText(copy.pay.accountNote)).toBeVisible();
  });

  it.each(['unavailable', 'no_price'] as const)(
    'uno que %s se señala con su texto',
    async (reason) => {
      fill(A, B);
      mount({
        quote: (ids) =>
          Promise.resolve(
            ids.includes(B)
              ? rejected(reason, { productId: B })
              : accepted(ids.map((id) => line(id, 60))),
          ),
      });
      expect(await screen.findByText(copy.screen.flags[reason])).toBeVisible();
      expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
    },
  );

  it('dos cursos que se traslapan: el segundo se señala y el primero se cobra', async () => {
    fill(A, B);
    mount({
      quote: (ids) =>
        Promise.resolve(
          ids.length === 2
            ? rejected('cart_overlap', { productIds: [A, B] })
            : accepted(ids.map((id) => line(id, 60))),
        ),
    });
    expect(await screen.findByText(copy.screen.flags.cart_overlap)).toBeVisible();
    expect(screen.getAllByText('Anatomía del tórax').length).toBeGreaterThan(0);
  });

  it('si ninguno se puede cobrar no hay con qué pagar y se explica', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve(rejected('unavailable', { productId: A })) });
    expect(await screen.findByText(copy.screen.flags.unavailable)).toBeVisible();
    expect(screen.getByRole('button', { name: copy.pay.submit })).toBeDisabled();
    expect(screen.getByText(copy.pay.blocked)).toBeVisible();
  });

  it('un total bajo el mínimo del servidor lo dice y no deja pagar', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve(rejected('min_charge', { minChargeMxn: 20 })) });
    expect(await screen.findByText(copy.screen.minCharge(price(20)))).toBeVisible();
    expect(screen.getByRole('button', { name: copy.pay.submit })).toBeDisabled();
  });

  it('un carrito con más productos de los que caben lo dice', async () => {
    fill(A);
    mount({ quote: () => Promise.resolve(rejected('too_many_items', { maxItems: 3 })) });
    expect(await screen.findByText(copy.screen.tooMany(3))).toBeVisible();
  });
});

describe('sin sesión', () => {
  it('muestra los cursos con el precio de lista del catálogo, no cotiza y pide entrar', async () => {
    fill(A, C);
    const quote = vi.fn();
    const offer = (productId: string, priceMxn: number) => ({
      productId,
      priceMxn,
      accessMonths: 12,
    });
    const loadCatalog = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        catalog: {
          subjects: [
            {
              id: 's1',
              slug: 'materia',
              title: 'Materia',
              description: '',
              position: 0,
              offer: null,
              blocks: [
                {
                  id: 'b1',
                  subjectId: 's1',
                  slug: 'a',
                  title: 'Anatomía del tórax',
                  description: '',
                  position: 0,
                  offer: offer(A, 77),
                  lessons: [],
                },
              ],
            },
          ],
        },
      }),
    );
    mount({ signedOut: true, quote, loadCatalog });
    expect(await screen.findByText('Anatomía del tórax')).toBeVisible();
    expect(await screen.findByText(price(77))).toBeVisible();
    expect(screen.getByText(copy.guest.title)).toBeVisible();
    const signIn = screen.getByRole('link', { name: copy.guest.signIn });
    expect(signIn).toHaveAttribute('href', expect.stringContaining('/acceso'));
    expect(screen.queryByRole('button', { name: copy.pay.submit })).toBeNull();
    expect(quote).not.toHaveBeenCalled();
  });

  it('si el servidor responde que no hay sesión, también cae a la vista de entrar', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve({ ok: false, reason: 'unauthorized' }),
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect(await screen.findByText(copy.guest.title)).toBeVisible();
  });
});

describe('cuánto se ahorra', () => {
  const save = copy.savings;
  const note = () => screen.queryByRole('region', { name: save.label });
  const sells = (productId: string, priceMxn: number) => ({ productId, priceMxn, accessMonths: 6 });
  /** Una unidad (A) con dos clases de pago y una de muestra, en un curso que no se vende completo */
  const unitAt = (unitMxn: number, lessonMxn: number) => () =>
    Promise.resolve({
      ok: true as const,
      catalog: {
        subjects: [
          {
            id: 's1',
            slug: 'materia',
            title: 'Materia',
            description: '',
            position: 0,
            offer: null,
            blocks: [
              {
                id: 'b1',
                subjectId: 's1',
                slug: 'a',
                title: 'Anatomía del tórax',
                description: '',
                position: 0,
                offer: sells(A, unitMxn),
                lessons: [B, C, CHECKOUT].map((productId, position) => ({
                  id: `l${String(position)}`,
                  blockId: 'b1',
                  title: `Clase ${String(position)}`,
                  description: '',
                  durationSeconds: null,
                  position,
                  isFreeSample: position === 2,
                  offer: sells(productId, lessonMxn),
                })),
              },
            ],
          },
        ],
      },
    });

  it('con sesión el resumen es la caja Tu carrito, sin la nota de ahorro (lámina 8)', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 450, 50)], { code: 'PRUEBA' })),
      loadCatalog: unitAt(450, 500),
    });
    const summary = await screen.findByRole('complementary', { name: copy.screen.summaryLabel });
    expect(await within(summary).findByText(copy.coupon.applied('PRUEBA'))).toBeVisible();
    expect(within(summary).getByText(t.lanes.cart.pay.submit)).toBeVisible();
    // Todo va en una sola tarjeta, con el nombre de la forma de pago de la lámina 8
    expect(within(summary).getByText(t.lanes.cart.pay.refundNote)).toBeVisible();
    expect(within(summary).getByRole('heading', { name: detail.title })).toBeVisible();
    // Lo que incluye va en su propia tarjeta, fuera de la cuenta
    const includes = screen.getByRole('region', { name: copy.screen.includesTitle });
    expect(includes).toBeVisible();
    expect(summary).not.toContainElement(includes);
    expect(within(summary).getByText(detail.taxes)).toBeVisible();
    // El total sigue siendo el del servidor
    expect(within(summary).getAllByText(price(400)).length).toBeGreaterThan(0);
    expect(screen.queryByText(save.total(price(600)))).toBeNull();
    expect(note()).toBeNull();
  });

  it('el plazo del acceso sale del producto, y sin el catálogo no se dice ninguno', async () => {
    fill(A);
    mount({
      quote: () => Promise.resolve(accepted([line(A, 450)])),
      loadCatalog: unitAt(450, 500),
    });
    const includes = await screen.findByRole('region', { name: copy.screen.includesTitle });
    expect(await within(includes).findByText('Acceso por 6 meses')).toBeVisible();
    cleanup();
    mount({
      quote: () => Promise.resolve(accepted([line(A, 450)])),
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    const bare = await screen.findByRole('region', { name: copy.screen.includesTitle });
    expect(bare).toHaveTextContent('Sistema integrado de apuntes');
    expect(bare).not.toHaveTextContent(/mes/);
  });

  it('sin ahorro no sale nada', async () => {
    fill(A);
    const loadCatalog = vi.fn(unitAt(1000, 500));
    mount({ quote: () => Promise.resolve(accepted([line(A, 1000)])), loadCatalog });
    await findLines();
    await waitFor(() => {
      expect(loadCatalog).toHaveBeenCalled();
    });
    expect(note()).toBeNull();
  });

  it('quien no ha entrado lo ve con los precios del catálogo', async () => {
    fill(A);
    mount({ signedOut: true, loadCatalog: unitAt(500, 500) });
    expect(await screen.findByText(save.total(price(500)))).toBeVisible();
    expect(screen.getByText(save.bundle)).toBeVisible();
    expect(screen.getByText(save.equals(1))).toBeVisible();
    expect(screen.getByText(save.basis(price(500)))).toBeVisible();
  });
});

describe('como abre Studiare, con Mercado Pago y Stripe solo por Apple Pay y Google Pay', () => {
  const methods = t.lanes.commerce.purchase.methods;
  const KEY = 'pk_test_' + 'SimuladaPruebasStudiare0000000000';
  const closed = (props: CartScreenProps = {}) =>
    mount({
      quote: () => Promise.resolve(accepted([line(A, 40)])),
      mercadoPago: () => true,
      wallets: () => true,
      walletKey: () => KEY,
      stripeHosted: () => false,
      ...props,
    });
  beforeEach(() => {
    walletProbe.mockClear();
    fill(A);
  });

  it('ofrece Mercado Pago y los dos botones, sin tarjeta de Stripe por ningún lado', async () => {
    closed();
    await findLines();
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent)).toEqual([
      'Mercado Pago',
      'Apple Pay',
      'Google Pay',
    ]);
    expect(screen.queryByText(methods.wallets.label)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
    // Se paga con los botones. Ir a pagar abriría la página de Stripe, así que no está
    expect(screen.queryByRole('button', { name: copy.pay.submit })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.mercadopago.label) }));
    expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
  });

  it('sin Mercado Pago quedan Apple Pay y Google Pay, y elegir Google Pay monta los botones', async () => {
    closed({ mercadoPago: () => false });
    await findLines();
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent)).toEqual([
      'Apple Pay',
      'Google Pay',
    ]);
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: methods.googlePay.label }));
    expect(screen.getByRole('radio', { name: methods.googlePay.label })).toBeChecked();
    expect(await screen.findByTestId('botones-billetera')).toBeInTheDocument();
  });

  it('sin la llave publicable solo queda Mercado Pago', async () => {
    closed({ walletKey: () => null });
    await findLines();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(
      screen.getByRole('radio', { name: new RegExp(methods.mercadopago.label) }),
    ).toBeChecked();
  });

  it('sin Mercado Pago ni llave dice que el pago no está disponible y no deja pagar', async () => {
    closed({ mercadoPago: () => false, walletKey: () => null });
    await findLines();
    expect(screen.getByText(copy.pay.failures.not_configured)).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.pay.submit })).toBeNull();
  });
});

describe('una ficha sin pagar que estorba', () => {
  const waitingText = t.lanes.commerce.purchase.waitingVoucher;
  const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc';
  const base = (props: CartScreenProps, state: unknown = null) =>
    mount(
      {
        quote: () => Promise.resolve(accepted([line(A, 40)])),
        mercadoPago: () => true,
        stripeHosted: () => false,
        ...props,
      },
      state,
    );
  beforeEach(() => {
    walletProbe.mockClear();
    fill(A);
  });

  it('al llegar desde la espera del pago o Mis compras el aviso ya está, y nada se cancela solo', async () => {
    const start = vi
      .fn<NonNullable<CartScreenProps['start']>>()
      .mockResolvedValue({ ok: true, kind: 'open', checkoutId: B, url: MP_URL });
    const redirect = vi.fn();
    base({ start, redirect }, discardState(CHECKOUT));
    const notice = await screen.findByRole('group', { name: waitingText.title });
    expect(within(notice).getByText(waitingText.paidAlready)).toBeVisible();
    expect(within(notice).getByText(waitingText.coupon)).toBeVisible();
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(within(notice).getByRole('button', { name: waitingText.discard }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(MP_URL);
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ discardCheckoutId: CHECKOUT }));
    expect(screen.queryByRole('group', { name: waitingText.title })).toBeNull();
  });

  it('si no se pudo cancelar lo dice, y deja el carrito y el camino para ver ese pago', async () => {
    for (const refused of [
      { ok: false, reason: 'pending_overlap' },
      { ok: false, reason: 'provider' },
      { ok: true, kind: 'pending_payment', checkoutId: CHECKOUT, method: 'mercadopago' },
    ] as const) {
      const redirect = vi.fn();
      base({ start: () => Promise.resolve(refused), redirect }, discardState(CHECKOUT));
      fireEvent.click(await screen.findByRole('button', { name: waitingText.discard }));
      expect(await screen.findByText(waitingText.failed)).toBeVisible();
      const notice = screen.getByRole('group', { name: waitingText.title });
      expect(within(notice).getByRole('link', { name: waitingText.follow })).toHaveAttribute(
        'href',
        `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
      );
      expect(within(notice).queryByRole('button')).toBeNull();
      expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
      expect(screen.queryByTestId('where')).toBeNull();
      expect(redirect).not.toHaveBeenCalled();
      expect(readCart()).toEqual([A]);
      cleanup();
    }
  });

  it('con cualquier otra falla al cancelar, dice cuál fue y conserva el camino para ver ese pago', async () => {
    for (const reason of ['not_configured', 'method_limit', 'rate_limited'] as const) {
      base({ start: () => Promise.resolve({ ok: false, reason }) }, discardState(CHECKOUT));
      fireEvent.click(await screen.findByRole('button', { name: waitingText.discard }));
      expect(await screen.findByText(copy.pay.failures[reason])).toBeVisible();
      const notice = await screen.findByRole('group', { name: waitingText.title });
      expect(within(notice).getByRole('link', { name: waitingText.follow })).toHaveAttribute(
        'href',
        `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
      );
      expect(within(notice).queryByRole('button')).toBeNull();
      expect(readCart()).toEqual([A]);
      cleanup();
    }
  });

  it('si el total cambió al cancelar, avisa y conserva el camino para ver ese pago', async () => {
    base(
      { start: () => Promise.resolve({ ok: false, reason: 'price_changed' }) },
      discardState(CHECKOUT),
    );
    fireEvent.click(await screen.findByRole('button', { name: waitingText.discard }));
    expect(await screen.findByText(waitingText.failed)).toBeVisible();
    expect(screen.getByRole('link', { name: waitingText.follow })).toBeVisible();
  });

  it('si mientras tanto la ficha se pagó, el curso se señala y ya no se ofrece cancelarla', async () => {
    base(
      { quote: () => Promise.resolve(rejected('already_owned', { productId: A })) },
      discardState(CHECKOUT),
    );
    expect(await screen.findByText(copy.screen.flagsSummary(1))).toBeVisible();
    expect(screen.queryByRole('group', { name: waitingText.title })).toBeNull();
  });

  it('de otra compra, deja seguirla o cancelarla y solo al cancelarla viaja su id', async () => {
    const start = vi
      .fn<NonNullable<CartScreenProps['start']>>()
      .mockResolvedValueOnce({
        ok: false,
        reason: 'pending_overlap',
        waiting: { kind: 'checkout', id: CHECKOUT },
      })
      .mockResolvedValueOnce({ ok: true, kind: 'open', checkoutId: B, url: MP_URL });
    const redirect = vi.fn();
    base({ start, redirect });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    const notice = await screen.findByRole('group', { name: waitingText.title });
    expect(within(notice).getByText(waitingText.paidAlready)).toBeVisible();
    expect(within(notice).getByRole('link', { name: waitingText.follow })).toHaveAttribute(
      'href',
      `${t.lanes.commerce.paths.purchaseResult}?carrito=${CHECKOUT}`,
    );
    expect(start.mock.calls[0]?.[0]).not.toHaveProperty('discardCheckoutId');
    fireEvent.click(within(notice).getByRole('button', { name: waitingText.discard }));
    await waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(MP_URL);
    });
    expect(start).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: 'mercadopago', discardCheckoutId: CHECKOUT }),
    );
  });

  it('de esta misma compra, también pregunta en lugar de sacar al alumno del carrito', async () => {
    base({
      start: () =>
        Promise.resolve({
          ok: true,
          kind: 'pending_payment',
          checkoutId: CHECKOUT,
          method: 'mercadopago',
          voucher: true,
        }),
    });
    await findLines();
    fireEvent.click(screen.getByRole('button', { name: copy.pay.submit }));
    expect(await screen.findByRole('group', { name: waitingText.title })).toBeVisible();
    expect(screen.queryByTestId('where')).toBeNull();
    expect(screen.getByRole('button', { name: copy.pay.submit })).toBeEnabled();
  });

  it('con los botones de la billetera, al cancelarla los vuelve a pedir con su id', async () => {
    base({
      wallets: () => true,
      walletKey: () => 'pk_test_' + 'SimuladaPruebasStudiare0000000000',
    });
    await findLines();
    fireEvent.click(
      screen.getByRole('radio', {
        name: t.lanes.commerce.purchase.methods.applePay.label,
      }),
    );
    await screen.findByTestId('botones-billetera');
    act(() => {
      (walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).onFailure({
        ok: false,
        reason: 'pending_overlap',
        waiting: { kind: 'checkout', id: CHECKOUT },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: waitingText.discard }));
    expect((walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).request).toMatchObject({
      discardCheckoutId: CHECKOUT,
    });
    expect(screen.queryByRole('group', { name: waitingText.title })).toBeNull();
    // Al cambiar de forma de pago y volver, cancelar pide otro clic
    const methods = t.lanes.commerce.purchase.methods;
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(methods.mercadopago.label) }));
    expect(screen.queryByTestId('botones-billetera')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: methods.applePay.label }));
    await screen.findByTestId('botones-billetera');
    expect((walletProbe.mock.lastCall?.[0] as CourseWalletPayProps).request).not.toHaveProperty(
      'discardCheckoutId',
    );
  });
});
