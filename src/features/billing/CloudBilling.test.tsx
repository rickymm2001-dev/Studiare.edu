// @vitest-environment jsdom
// Las tarjetas de Suscripción con la cuenta en la nube (Fase P bloque 5, D-096, y B10 del plan del cambio).
// Administrar suscripción con Stripe o con Mercado Pago y el aviso al volver de la pasarela. La forma de pago
// se prueba en CheckoutOptions.test.tsx. La pantalla completa es del ENARM y se prueba en tests/enarm-en-pausa.
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { resetApp } from '@/app/testing/renderApp';
import { DataProvider } from '@/data/DataProvider';
import type { Subscription } from '@/data/schemas/people';
import { billingCloudText } from '@/i18n/billingCloud';
import {
  BillingPortalCard,
  MercadoPagoManageCard,
  PaymentReturnNotice,
  RETURN_CHECKS,
  RETURN_CHECK_MS,
} from './CloudBilling';
import { longDate } from './planState';

vi.setConfig({ testTimeout: 30_000 });

// getCloud devuelve el cliente falso que cada prueba arma
const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

interface FakeState {
  plan: string;
  /** De dónde viene el plan según my_plan. Sin valor, un pago si el plan no es Gratis */
  source?: 'payment' | 'referral' | 'pass';
  /** Lo demás de my_plan v2, que se suma a plan y source */
  extra?: Record<string, unknown>;
  invoke: (name: string) => Promise<{ data: unknown; error: unknown }>;
  rpcCalls: string[];
  invokeCalls: [string, unknown][];
}

function fakeCloudFor(overrides: Partial<FakeState> = {}) {
  const state: FakeState = {
    plan: 'free',
    invoke: () =>
      Promise.resolve({
        data: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' },
        error: null,
      }),
    rpcCalls: [],
    invokeCalls: [],
    ...overrides,
  };
  holder.cloud = {
    rpc: (name: string) => {
      state.rpcCalls.push(name);
      return Promise.resolve({
        data: {
          plan: state.plan,
          source: state.plan === 'free' ? 'none' : (state.source ?? 'payment'),
          status: state.plan === 'free' ? 'none' : 'active',
          provider: 'stripe',
          periodEnd: null,
          ...state.extra,
        },
        error: null,
      });
    },
    functions: {
      invoke: (name: string, init: unknown) => {
        state.invokeCalls.push([name, init]);
        return state.invoke(name);
      },
    },
  };
  return state;
}

const PERIOD_END = '2026-11-14T15:00:00.000Z';

beforeEach(() => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'a', email: 'a@x.mx', role: 'student', alias: null },
    },
  });
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await resetApp();
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
});

describe('administrar la suscripción', () => {
  const portal = billingCloudText.portal;
  const PORTAL_URL = 'https://billing.stripe.com/p/session/test_1';
  const withBody = (body: unknown, status: number) => ({
    data: null,
    error: { context: new Response(JSON.stringify(body), { status }) },
  });

  it('abre el portal de Stripe con la dirección que devolvió el servidor', async () => {
    const state = fakeCloudFor({
      invoke: () => Promise.resolve({ data: { url: PORTAL_URL }, error: null }),
    });
    const open = vi.fn();
    const typing = userEvent.setup();
    render(<BillingPortalCard open={open} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledWith(PORTAL_URL);
    });
    expect(state.invokeCalls).toEqual([['create-portal-session', { body: {} }]]);
  });

  it('quien no pagó con Stripe recibe una explicación y puede volver a intentar', async () => {
    fakeCloudFor({ invoke: () => Promise.resolve(withBody({ error: 'no_customer' }, 404)) });
    const open = vi.fn();
    const typing = userEvent.setup();
    render(<BillingPortalCard open={open} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    expect(await screen.findByText(portal.errors.no_customer)).toBeVisible();
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: portal.go })).toBeEnabled();
  });

  it('si el servidor no tiene la configuración del portal dice cómo cambiar o cancelar', async () => {
    fakeCloudFor({ invoke: () => Promise.resolve(withBody({ error: 'not_configured' }, 503)) });
    const open = vi.fn();
    const typing = userEvent.setup();
    render(<BillingPortalCard open={open} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    const message = await screen.findByText(portal.errors.not_configured);
    expect(message).toBeVisible();
    // No basta con decir que no está activado. Dice a quién escribir para cambiar de plan o cancelar
    expect(message).toHaveTextContent(/equipo de Studiare/);
    expect(message).toHaveTextContent(/cancelar/);
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: portal.go })).toBeEnabled();
  });

  it('si la suscripción es de Mercado Pago lo explica en lugar de abrir el portal', async () => {
    fakeCloudFor({ invoke: () => Promise.resolve(withBody({ error: 'mercadopago' }, 409)) });
    const open = vi.fn();
    const typing = userEvent.setup();
    render(<BillingPortalCard open={open} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    expect(await screen.findByText(portal.errors.mercadopago)).toBeVisible();
    expect(open).not.toHaveBeenCalled();
  });

  it('no abre una dirección que no es del portal', async () => {
    fakeCloudFor({
      invoke: () => Promise.resolve({ data: { url: 'https://malo.example/portal' }, error: null }),
    });
    const open = vi.fn();
    const typing = userEvent.setup();
    render(<BillingPortalCard open={open} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    expect(await screen.findByText(portal.errors.unsafe_url)).toBeVisible();
    expect(open).not.toHaveBeenCalled();
  });

  it('sin la nube cargada dice que no pudo abrir el portal', async () => {
    holder.cloud = null;
    const typing = userEvent.setup();
    render(<BillingPortalCard open={vi.fn()} />);
    await typing.click(screen.getByRole('button', { name: portal.go }));
    expect(await screen.findByText(portal.errors.failed)).toBeVisible();
  });
});

describe('cancelar la suscripción de Mercado Pago', () => {
  const mp = billingCloudText.mercadoPago;
  const subscription: Subscription = {
    userId: '01J9Z000000000000000000001',
    plan: 'monthly',
    status: 'active',
    isSimulated: false,
    periodEnd: PERIOD_END,
    source: 'payment',
    cloudStatus: 'active',
    provider: 'mercadopago',
    updatedAt: '2026-10-14T00:00:00.000Z',
  };

  it('pide confirmar, cancela con cancel-subscription y dice hasta cuándo vale', async () => {
    const state = fakeCloudFor({
      invoke: () =>
        Promise.resolve({ data: { status: 'canceled', periodEnd: PERIOD_END }, error: null }),
    });
    const onChanged = vi.fn();
    const typing = userEvent.setup();
    render(<MercadoPagoManageCard subscription={subscription} onChanged={onChanged} />);
    await typing.click(screen.getByRole('button', { name: mp.cancel }));
    expect(screen.getByText(mp.confirm(longDate(PERIOD_END)))).toBeVisible();
    // Conservarla no llama a nadie
    await typing.click(screen.getByRole('button', { name: mp.confirmNo }));
    expect(state.invokeCalls).toEqual([]);
    await typing.click(screen.getByRole('button', { name: mp.cancel }));
    await typing.click(screen.getByRole('button', { name: mp.confirmYes }));
    expect(await screen.findByText(mp.done(longDate(PERIOD_END)))).toBeVisible();
    expect(state.invokeCalls).toEqual([['cancel-subscription', { body: {} }]]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('dice por qué no pudo cancelar y no avisa de un cambio', async () => {
    fakeCloudFor({
      invoke: () =>
        Promise.resolve({
          data: null,
          error: {
            context: new Response(JSON.stringify({ error: 'no_subscription' }), { status: 404 }),
          },
        }),
    });
    const onChanged = vi.fn();
    const typing = userEvent.setup();
    render(<MercadoPagoManageCard subscription={subscription} onChanged={onChanged} />);
    await typing.click(screen.getByRole('button', { name: mp.cancel }));
    await typing.click(screen.getByRole('button', { name: mp.confirmYes }));
    expect(await screen.findByText(mp.errors.no_subscription)).toBeVisible();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('ya cancelada no ofrece cancelar otra vez', () => {
    fakeCloudFor();
    render(<MercadoPagoManageCard subscription={{ ...subscription, cancelAtPeriodEnd: true }} />);
    expect(screen.getByText(mp.already)).toBeVisible();
    expect(screen.queryByRole('button', { name: mp.cancel })).toBeNull();
  });
});

describe('al volver de la pasarela', () => {
  const returning = (search: string, subscription: Subscription | null = null) =>
    render(
      <DataProvider kind="real">
        <MemoryRouter initialEntries={[`/suscripcion${search}`]}>
          <PaymentReturnNotice userId="01J9Z000000000000000000001" subscription={subscription} />
        </MemoryRouter>
      </DataProvider>,
    );

  it('cancelar dice que no se cobró nada', () => {
    fakeCloudFor();
    returning('?pago=cancelado');
    expect(screen.getByText(billingCloudText.returning.canceled)).toBeVisible();
  });

  it('sin parámetro no muestra nada', () => {
    fakeCloudFor();
    const view = returning('');
    expect(view.container).toBeEmptyDOMElement();
  });

  it('confirma el pago cuando el servidor ya cambió el plan', async () => {
    const state = fakeCloudFor({ plan: 'free' });
    returning('?pago=ok');
    expect(await screen.findByText(billingCloudText.returning.ok)).toBeVisible();
    await waitFor(() => {
      expect(state.rpcCalls.length).toBeGreaterThanOrEqual(1);
    });
    state.plan = 'monthly';
    expect(
      await screen.findByText(billingCloudText.returning.confirmed, undefined, {
        timeout: RETURN_CHECK_MS * 3,
      }),
    ).toBeVisible();
  });

  it('con la prueba gratis dice que empezó y que hoy no se cobró nada', async () => {
    const state = fakeCloudFor({ plan: 'free' });
    returning('?pago=ok');
    await waitFor(() => {
      expect(state.rpcCalls.length).toBeGreaterThanOrEqual(1);
    });
    state.plan = 'founder';
    state.extra = { status: 'trialing', trialEnd: PERIOD_END, periodEnd: PERIOD_END };
    expect(
      await screen.findByText(billingCloudText.returning.trialStarted, undefined, {
        timeout: RETURN_CHECK_MS * 3,
      }),
    ).toBeVisible();
  });

  it('un segundo pase que alarga el mismo plan también confirma el pago', async () => {
    const state = fakeCloudFor({
      plan: 'monthly',
      source: 'pass',
      extra: { passEnd: PERIOD_END, periodEnd: PERIOD_END },
    });
    returning('?pago=ok', {
      userId: '01J9Z000000000000000000001',
      plan: 'monthly',
      status: 'active',
      isSimulated: false,
      periodEnd: PERIOD_END,
      source: 'pass',
      passEnd: PERIOD_END,
      updatedAt: '2026-10-14T00:00:00.000Z',
    });
    await waitFor(() => {
      expect(state.rpcCalls.length).toBeGreaterThanOrEqual(1);
    });
    state.extra = { passEnd: '2026-12-14T15:00:00.000Z', periodEnd: '2026-12-14T15:00:00.000Z' };
    expect(
      await screen.findByText(billingCloudText.returning.confirmed, undefined, {
        timeout: RETURN_CHECK_MS * 3,
      }),
    ).toBeVisible();
  });

  it('con una ficha o una transferencia pendiente lo dice enseguida, sin esperar el aviso', () => {
    fakeCloudFor({ plan: 'free' });
    returning('?pago=pendiente&metodo=oxxo');
    expect(screen.getByText(billingCloudText.returning.pending.oxxo)).toBeVisible();
    cleanup();
    fakeCloudFor({ plan: 'free' });
    returning('?pago=pendiente&metodo=spei');
    expect(screen.getByText(billingCloudText.returning.pending.spei)).toBeVisible();
    cleanup();
    fakeCloudFor({ plan: 'free' });
    const view = returning('?pago=pendiente&metodo=otro');
    expect(view.container).toBeEmptyDOMElement();
  });

  it('cuando la nube ya tiene el pendiente deja el aviso con su monto a PendingPaymentNotice', () => {
    fakeCloudFor({ plan: 'free' });
    const view = returning('?pago=pendiente&metodo=spei', {
      userId: '01J9Z000000000000000000001',
      plan: 'free',
      status: 'none',
      isSimulated: false,
      pendingPayment: {
        method: 'spei',
        plan: 'monthly',
        amountMxn: 149,
        expiresAt: null,
        createdAt: '2026-10-14T00:00:00.000Z',
      },
      updatedAt: '2026-10-14T00:00:00.000Z',
    });
    expect(view.container).toBeEmptyDOMElement();
  });

  it('si tarda demasiado lo dice, y deja de preguntar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const state = fakeCloudFor({ plan: 'free' });
    returning('?pago=ok');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETURN_CHECK_MS * (RETURN_CHECKS + 2));
    });
    expect(screen.getByText(billingCloudText.returning.slow)).toBeVisible();
    const calls = state.rpcCalls.length;
    expect(calls).toBe(RETURN_CHECKS);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETURN_CHECK_MS * 5);
    });
    expect(state.rpcCalls.length).toBe(calls);
  });
});
