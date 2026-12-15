// @vitest-environment jsdom
// La pantalla Suscripción del ENARM con la cuenta en la nube (Fase P bloque 5, D-096, y B10 del plan del
// cambio). Lo que ofrece cada tarjeta de planes según lo que el alumno ya tiene, a quién le sale Administrar
// suscripción y la tarjeta de quien no tiene sesión en este navegador. Extraído de
// src/features/billing/CloudBilling.test.tsx, donde se quedan las pruebas de cada tarjeta suelta. En pregrado
// /suscripcion lleva a Mis compras
import 'fake-indexeddb/auto';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { writeStoredFlags } from '@/config/featureFlags';
import type { Subscription } from '@/data/schemas/people';
import { EMPTY_DETAILS } from '@/data/usecases/account';
import { longDate } from '@/features/billing/planState';
import { t } from '@/i18n/es-MX';
import { billingCloudText } from '@/i18n/billingCloud';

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
  otpCalls: unknown[];
  verifyCalls: unknown[];
  /** Error con el que responde signInWithOtp, como el rechazo del registro por invitación (B9) */
  otpError?: { status: number; message: string } | null;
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
    otpCalls: [],
    verifyCalls: [],
    ...overrides,
  };
  holder.cloud = {
    auth: {
      signInWithOtp: (args: unknown) => {
        state.otpCalls.push(args);
        return Promise.resolve({ error: state.otpError ?? null });
      },
      verifyOtp: (args: unknown) => {
        state.verifyCalls.push(args);
        return Promise.resolve({ data: { session: { access_token: 'x' } }, error: null });
      },
    },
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

/** La suscripción que reflejó la nube, con lo que la prueba cambie */
const mirrored =
  (patch: Partial<Subscription>) =>
  async (api: RenderedApp['api'], user: { id: string }): Promise<void> => {
    await api.repos.subscriptions.put({
      userId: user.id,
      plan: 'monthly',
      status: 'active',
      isSimulated: false,
      periodEnd: PERIOD_END,
      source: 'payment',
      cloudStatus: 'active',
      provider: 'stripe',
      updatedAt: new Date().toISOString(),
      ...patch,
    });
  };

const region = (name: string) => screen.getByRole('region', { name });

let app: RenderedApp | undefined;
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
  await resetApp(app?.api);
  app = undefined;
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
});

describe('pago real desde Suscripción', () => {
  it('con la nube conectada el aviso es el del servidor y elegir abre la forma de pago, sin pago simulado', async () => {
    fakeCloudFor();
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.subscription.path);
    await typing.click(
      await screen.findByRole('button', { name: t.billing.choose(t.billing.plans.monthly) }),
    );
    expect(
      await screen.findByRole('heading', {
        name: billingCloudText.checkoutTitle(t.billing.plans.monthly),
      }),
    ).toBeVisible();
    expect(screen.queryByText(t.billing.confirm)).toBeNull();
    expect(screen.queryByRole('button', { name: t.billing.cancel })).toBeNull();
    expect(screen.getByText(billingCloudText.testMode)).toBeVisible();
  });

  it('con la prueba disponible el botón de cada plan de pago dice Prueba 7 días gratis', async () => {
    fakeCloudFor();
    app = await renderApp(SCREENS.subscription.path, {
      seed: mirrored({
        plan: 'free',
        status: 'none',
        source: undefined,
        cloudStatus: undefined,
        periodEnd: null,
        trialAvailable: true,
      }),
    });
    const monthly = await screen.findByRole('region', { name: t.billing.plans.monthly });
    // El plan reflejado llega de la base local un momento después de la tabla
    expect(
      await within(monthly).findByRole('button', { name: t.billing.freeTrialCta }),
    ).toBeVisible();
    expect(
      within(region(t.billing.plans.annual)).getByRole('button', { name: t.billing.freeTrialCta }),
    ).toBeVisible();
    // El lugar Fundador se aparta al empezar la prueba
    expect(within(monthly).getByText(t.billing.founderNote(100))).toBeVisible();
  });

  it('el anual muestra el precio Fundador de 749 con 1,499 tachado, su ahorro de 20% e IVA incluido', async () => {
    fakeCloudFor();
    app = await renderApp(SCREENS.subscription.path);
    const annual = await screen.findByRole('region', { name: t.billing.plans.annual });
    expect(within(annual).getByText(t.billing.price(749))).toBeVisible();
    expect(within(annual).getByText(t.billing.price(1499)).tagName).toBe('S');
    expect(within(annual).getByText(t.billing.founderSavings(20))).toBeVisible();
    expect(within(annual).getByText(t.billing.taxIncluded)).toBeVisible();
  });

  it('el botón de los candados abre directo la forma de pago del Mensual (?plan=mensual)', async () => {
    fakeCloudFor();
    app = await renderApp(`${SCREENS.subscription.path}?plan=mensual`);
    expect(
      await screen.findByRole('heading', {
        name: billingCloudText.checkoutTitle(t.billing.plans.monthly),
      }),
    ).toBeVisible();
    // El parámetro se quita para que volver no la abra otra vez
    await waitFor(() => {
      expect(app?.router.state.location.search).toBe('');
    });
  });

  it('con un plan pagado vigente ?plan=mensual solo muestra los planes', async () => {
    fakeCloudFor({ plan: 'monthly' });
    app = await renderApp(`${SCREENS.subscription.path}?plan=mensual`, { seed: mirrored({}) });
    expect(
      await screen.findByRole('button', { name: billingCloudText.changeTo.annual }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', {
        name: billingCloudText.checkoutTitle(t.billing.plans.monthly),
      }),
    ).toBeNull();
  });

  it('con la nube configurada y este navegador sin sesión no ofrece ningún pago y explica qué falta', async () => {
    fakeCloudFor();
    useCloud.setState({ state: { status: 'signed-out' } });
    app = await renderApp(SCREENS.subscription.path);
    expect(
      await screen.findByRole('heading', { name: billingCloudText.needLink.title }),
    ).toBeVisible();
    expect(screen.getByText(billingCloudText.needLink.body)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: t.billing.choose(t.billing.plans.monthly) }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: t.billing.cancel })).toBeNull();
    expect(screen.queryByText(t.billing.confirm)).toBeNull();
    expect(screen.queryByText(t.billing.simulatedNotice)).toBeNull();
  });

  it('pide un enlace nuevo con el correo de la cuenta y dice que se abra en este navegador', async () => {
    const fake = fakeCloudFor();
    useCloud.setState({ state: { status: 'signed-out' } });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.subscription.path, {
      seed: async (api, user) => {
        await api.repos.accounts.put({
          userId: user.id,
          email: 'ana@x.mx',
          ...EMPTY_DETAILS,
          updatedAt: new Date().toISOString(),
        });
      },
    });
    const send = await screen.findByRole('button', { name: billingCloudText.needLink.send });
    // El botón espera a que se lea el correo de la cuenta
    await waitFor(() => {
      expect(send).toBeEnabled();
    });
    await typing.click(send);
    expect(await screen.findByText(billingCloudText.needLink.sent('ana@x.mx'))).toBeVisible();
    expect(fake.otpCalls).toEqual([expect.objectContaining({ email: 'ana@x.mx' })]);
  });

  it('si el servidor rechaza el correo porque no tiene invitación, lo dice con ese motivo', async () => {
    fakeCloudFor({
      otpError: {
        status: 403,
        message:
          'Studiare está abierto solo con invitación y este correo no tiene una (invitation_required)',
      },
    });
    useCloud.setState({ state: { status: 'signed-out' } });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.subscription.path, {
      seed: async (api, user) => {
        await api.repos.accounts.put({
          userId: user.id,
          email: 'ana@x.mx',
          ...EMPTY_DETAILS,
          updatedAt: new Date().toISOString(),
        });
      },
    });
    const send = await screen.findByRole('button', { name: billingCloudText.needLink.send });
    await waitFor(() => {
      expect(send).toBeEnabled();
    });
    await typing.click(send);
    expect(await screen.findByText(t.accounts.signup.invitationRequired)).toBeVisible();
    expect(screen.queryByText(t.cloud.failedBody)).toBeNull();
  });

  it('deja entrar con el código del correo abierto en otro dispositivo', async () => {
    const fake = fakeCloudFor();
    useCloud.setState({ state: { status: 'signed-out' } });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.subscription.path, {
      seed: async (api, user) => {
        await api.repos.accounts.put({
          userId: user.id,
          email: 'Ana@X.mx',
          ...EMPTY_DETAILS,
          updatedAt: new Date().toISOString(),
        });
      },
    });
    await typing.type(await screen.findByLabelText(t.cloud.code.label), '12345678');
    await typing.click(screen.getByRole('button', { name: t.cloud.code.submit }));
    expect(await screen.findByText(t.cloud.code.verified)).toBeVisible();
    expect(fake.verifyCalls).toEqual([{ email: 'ana@x.mx', token: '12345678', type: 'email' }]);
  });

  it('si otro dispositivo tomó la cuenta lo dice y deja pedir el enlace', async () => {
    fakeCloudFor();
    useCloud.setState({ state: { status: 'signed-out', reason: 'other_device' } });
    app = await renderApp(SCREENS.subscription.path);
    expect(await screen.findByText(billingCloudText.needLink.otherDevice)).toBeVisible();
    expect(screen.getByRole('button', { name: billingCloudText.needLink.send })).toBeVisible();
  });

  it('mientras revisa la conexión no ofrece pago ni enlace', async () => {
    fakeCloudFor();
    useCloud.setState({ state: { status: 'checking' } });
    app = await renderApp(SCREENS.subscription.path);
    expect(await screen.findByText(t.cloud.checking)).toBeVisible();
    expect(screen.queryByRole('button', { name: billingCloudText.needLink.send })).toBeNull();
    expect(
      screen.queryByRole('button', { name: t.billing.choose(t.billing.plans.monthly) }),
    ).toBeNull();
  });
});

describe('administrar la suscripción', () => {
  const portal = billingCloudText.portal;

  it('la pantalla Suscripción lo ofrece solo a quien paga con Stripe y con la nube conectada', async () => {
    fakeCloudFor({ plan: 'monthly' });
    app = await renderApp(SCREENS.subscription.path, { seed: mirrored({}) });
    expect(await screen.findByRole('heading', { name: portal.title })).toBeVisible();
    expect(screen.getByRole('button', { name: portal.go })).toBeVisible();
    expect(screen.queryByRole('button', { name: billingCloudText.mercadoPago.cancel })).toBeNull();
  });

  it('Recibos lleva a Facturas, donde están los pagos reales, en lugar de decir que no hay recibos', async () => {
    fakeCloudFor({ plan: 'monthly' });
    app = await renderApp(SCREENS.subscription.path, { seed: mirrored({}) });
    const receipts = await screen.findByRole('region', { name: t.billing.receiptsTitle });
    expect(
      within(receipts).getByText(billingCloudText.receiptsInCloud, { exact: false }),
    ).toBeVisible();
    expect(
      within(receipts).getByRole('link', { name: billingCloudText.receiptsInCloudLink }),
    ).toHaveAttribute('href', `${SCREENS.settings.path}#perfil`);
    expect(within(receipts).queryByText(t.billing.noReceipts)).toBeNull();
  });

  it('un alumno del plan Gratis no ve el portal', async () => {
    fakeCloudFor();
    app = await renderApp(SCREENS.subscription.path);
    await screen.findByRole('heading', { name: t.screens.subscription.title });
    expect(screen.queryByRole('heading', { name: portal.title })).toBeNull();
  });

  it('con un pase o un mes regalado tampoco, porque no hay nada que se renueve', async () => {
    fakeCloudFor({ plan: 'monthly', source: 'pass' });
    app = await renderApp(SCREENS.subscription.path, {
      seed: mirrored({ source: 'pass', passEnd: PERIOD_END, cloudStatus: undefined }),
    });
    await screen.findByRole('heading', { name: t.screens.subscription.title });
    await screen.findByText(billingCloudText.status.pass(longDate(PERIOD_END)));
    expect(screen.queryByRole('heading', { name: portal.title })).toBeNull();
  });

  it('sin la nube conectada tampoco, porque el plan simulado se cambia en la misma pantalla', async () => {
    useCloud.setState({ state: { status: 'off' } });
    app = await renderApp(SCREENS.subscription.path, {
      seed: async (api, user) => {
        await api.repos.subscriptions.put({
          userId: user.id,
          plan: 'monthly',
          status: 'active',
          isSimulated: true,
          periodEnd: null,
          updatedAt: new Date().toISOString(),
        });
      },
    });
    await screen.findByRole('heading', { name: t.screens.subscription.title });
    expect(screen.queryByRole('heading', { name: portal.title })).toBeNull();
  });
});

describe('cancelar la suscripción de Mercado Pago', () => {
  const mp = billingCloudText.mercadoPago;

  it('Suscripción la muestra en lugar del portal a quien paga con Mercado Pago', async () => {
    fakeCloudFor({ plan: 'monthly', extra: { provider: 'mercadopago' } });
    app = await renderApp(SCREENS.subscription.path, {
      seed: mirrored({ provider: 'mercadopago' }),
    });
    expect(await screen.findByRole('button', { name: mp.cancel })).toBeVisible();
    expect(screen.queryByRole('button', { name: billingCloudText.portal.go })).toBeNull();
    // Para cambiar de plan con Mercado Pago se cancela y se contrata el otro al terminar
    expect(
      within(region(t.billing.plans.annual)).getByText(billingCloudText.mercadoPagoChangeNote),
    ).toBeVisible();
  });
});

describe('un solo plan pagado a la vez', () => {
  it('con una suscripción de Stripe vigente las otras tarjetas cambian de plan en el portal (3.1.1)', async () => {
    const state = fakeCloudFor({
      plan: 'annual',
      invoke: () =>
        Promise.resolve({ data: { url: 'https://billing.stripe.com/p/session/x' }, error: null }),
    });
    const typing = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', {
      assign,
      href: window.location.href,
      origin: window.location.origin,
    });
    app = await renderApp(SCREENS.subscription.path, { seed: mirrored({ plan: 'annual' }) });
    const monthly = await screen.findByRole('region', { name: t.billing.plans.monthly });
    expect(await within(monthly).findByText(billingCloudText.changeNote)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: t.billing.choose(t.billing.plans.monthly) }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: t.billing.freeTrialCta })).toBeNull();
    await typing.click(
      within(monthly).getByRole('button', { name: billingCloudText.changeTo.monthly }),
    );
    await waitFor(() => {
      expect(state.invokeCalls).toEqual([['create-portal-session', { body: { flow: 'update' } }]]);
    });
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith('https://billing.stripe.com/p/session/x');
    });
    vi.unstubAllGlobals();
  });

  it('con un pase vigente dice hasta cuándo vale y solo deja sumar otro mes o año', async () => {
    writeStoredFlags({ cashPasses: true });
    fakeCloudFor({ plan: 'monthly', source: 'pass' });
    const typing = userEvent.setup();
    app = await renderApp(SCREENS.subscription.path, {
      seed: mirrored({ source: 'pass', passEnd: PERIOD_END, cloudStatus: undefined }),
    });
    expect(await screen.findByText(billingCloudText.passNote(longDate(PERIOD_END)))).toBeVisible();
    expect(screen.queryByRole('button', { name: t.billing.freeTrialCta })).toBeNull();
    await typing.click(screen.getByRole('button', { name: billingCloudText.addPeriod.annual }));
    expect(
      await screen.findByRole('heading', {
        name: billingCloudText.checkoutTitle(t.billing.plans.annual),
      }),
    ).toBeVisible();
    // Solo los pases. La tarjeta con renovación espera a que termine el pase (8.10)
    expect(
      screen.getByRole('radio', { name: new RegExp(billingCloudText.options.oxxo.label) }),
    ).toBeVisible();
    expect(
      screen.queryByRole('radio', { name: new RegExp(billingCloudText.options.card.label) }),
    ).toBeNull();
    expect(
      screen.getByText(new RegExp(billingCloudText.summary.passAdds(longDate(PERIOD_END)))),
    ).toBeVisible();
  });

  it('con un mes regalado por referido sí deja pagar', async () => {
    fakeCloudFor({ plan: 'monthly', source: 'referral' });
    app = await renderApp(SCREENS.subscription.path, {
      seed: mirrored({ source: 'referral', cloudStatus: undefined }),
    });
    expect(
      await screen.findByRole('button', { name: t.billing.choose(t.billing.plans.annual) }),
    ).toBeVisible();
    expect(screen.queryByText(billingCloudText.changeNote)).toBeNull();
  });
});
