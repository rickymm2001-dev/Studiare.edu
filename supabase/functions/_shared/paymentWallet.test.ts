// La billetera de una compra de curso (paymentWallet.ts). Stripe y la base son falsos
import { describe, expect, it } from 'vitest';
import type { FunctionEnv } from './billingTypes.ts';
import type { CourseRpcResult } from './courseCheckout.ts';
import {
  intentWithChargeParams,
  noteSessionWallet,
  walletOfCharge,
  type WalletDeps,
} from './paymentWallet.ts';

const ENV: FunctionEnv = { STRIPE_SECRET_KEY: 'sk_test_falsa' };

const charge = (walletType: string | null) => ({
  id: 'ch_1',
  payment_method_details: {
    type: 'card',
    card: { brand: 'visa', last4: '4242', wallet: walletType ? { type: walletType } : null },
  },
});

function fakeStripe(reply: { status?: number; body: unknown } | 'network') {
  const calls: string[] = [];
  const impl = (input: unknown): Promise<Response> => {
    calls.push(String(input));
    if (reply === 'network') return Promise.reject(new Error('sin red'));
    return Promise.resolve(
      new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 }),
    );
  };
  return { fetch: impl as unknown as typeof fetch, calls };
}

function fakeRpc(result: CourseRpcResult = { ok: true, data: 1 }) {
  const calls: { name: string; args: unknown }[] = [];
  const rpc = (name: string, args: unknown): Promise<CourseRpcResult> => {
    calls.push({ name, args });
    return Promise.resolve(result);
  };
  return { rpc, calls };
}

function deps(stripe: ReturnType<typeof fakeStripe>, db: ReturnType<typeof fakeRpc>, env = ENV) {
  const lines: string[] = [];
  const value: WalletDeps = {
    env,
    fetch: stripe.fetch,
    log: (line) => lines.push(line),
    rpc: db.rpc,
  };
  return { value, lines };
}

const session = (extra: Record<string, unknown> = {}) => ({
  id: 'cs_test_1',
  payment_status: 'paid',
  payment_intent: 'pi_1',
  metadata: { mode: 'course_cart', checkout_id: 'x', method: 'card' },
  ...extra,
});

describe('walletOfCharge', () => {
  it('lee Apple Pay y Google Pay del cargo', () => {
    expect(walletOfCharge(charge('apple_pay'))).toBe('apple_pay');
    expect(walletOfCharge(charge('google_pay'))).toBe('google_pay');
  });

  it('la tarjeta directa, otra billetera o un cargo sin leer no son billetera', () => {
    expect(walletOfCharge(charge(null))).toBeNull();
    expect(walletOfCharge(charge('link'))).toBeNull();
    expect(walletOfCharge(charge('samsung_pay'))).toBeNull();
    expect(walletOfCharge('ch_1')).toBeNull();
    expect(walletOfCharge(null)).toBeNull();
    expect(walletOfCharge({ payment_method_details: { type: 'oxxo', oxxo: {} } })).toBeNull();
  });

  it('pide el PaymentIntent con su último cargo', () => {
    expect(intentWithChargeParams().getAll('expand[]')).toEqual(['latest_charge']);
  });
});

describe('noteSessionWallet', () => {
  it('con Apple Pay lee el cobro y lo anota en la base', async () => {
    const stripe = fakeStripe({ body: { id: 'pi_1', latest_charge: charge('apple_pay') } });
    const db = fakeRpc();
    const { value, lines } = deps(stripe, db);
    expect(await noteSessionWallet(value, session())).toBe('apple_pay');
    expect(stripe.calls).toHaveLength(1);
    const url = new URL(stripe.calls[0] ?? '');
    expect(url.pathname).toBe('/v1/payment_intents/pi_1');
    expect(url.searchParams.getAll('expand[]')).toEqual(['latest_charge']);
    expect(db.calls).toEqual([
      { name: 'record_payment_wallet', args: { p_payment_intent: 'pi_1', p_wallet: 'apple_pay' } },
    ]);
    expect(lines).toEqual([]);
  });

  it('con el PaymentIntent ya expandido en la sesión usa su id', async () => {
    const stripe = fakeStripe({ body: { id: 'pi_9', latest_charge: charge('google_pay') } });
    const db = fakeRpc();
    const { value } = deps(stripe, db);
    expect(await noteSessionWallet(value, session({ payment_intent: { id: 'pi_9' } }))).toBe(
      'google_pay',
    );
    expect(db.calls[0]?.args).toEqual({ p_payment_intent: 'pi_9', p_wallet: 'google_pay' });
  });

  it('con la tarjeta directa no anota nada', async () => {
    const stripe = fakeStripe({ body: { id: 'pi_1', latest_charge: charge(null) } });
    const db = fakeRpc();
    const { value } = deps(stripe, db);
    expect(await noteSessionWallet(value, session())).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it('OXXO, SPEI, sin cobro o sin llave no leen a Stripe', async () => {
    for (const extra of [
      { metadata: { method: 'oxxo' } },
      { metadata: { method: 'spei' } },
      { metadata: {} },
      { payment_intent: null },
    ]) {
      const stripe = fakeStripe({ body: {} });
      const db = fakeRpc();
      expect(await noteSessionWallet(deps(stripe, db).value, session(extra))).toBeNull();
      expect(stripe.calls).toHaveLength(0);
      expect(db.calls).toHaveLength(0);
    }
    const stripe = fakeStripe({ body: {} });
    const db = fakeRpc();
    expect(await noteSessionWallet(deps(stripe, db, {}).value, session())).toBeNull();
    expect(stripe.calls).toHaveLength(0);
  });

  it('si Stripe falla o no hay red, deja una línea y no lanza', async () => {
    let stripe = fakeStripe({ status: 500, body: { error: { type: 'api_error' } } });
    let db = fakeRpc();
    let run = deps(stripe, db);
    expect(await noteSessionWallet(run.value, session())).toBeNull();
    expect(db.calls).toHaveLength(0);
    expect(run.lines[0]).toContain('No se pudo leer la billetera del cobro pi_1');

    stripe = fakeStripe('network');
    db = fakeRpc();
    run = deps(stripe, db);
    expect(await noteSessionWallet(run.value, session())).toBeNull();
    expect(run.lines).toEqual(['No se pudo anotar la billetera del cobro pi_1']);
  });

  it('si la base todavía no tiene la función, o falla, deja una línea y no lanza', async () => {
    const body = { id: 'pi_1', latest_charge: charge('apple_pay') };
    let run = deps(fakeStripe({ body }), fakeRpc({ ok: false, status: 404, code: 'PGRST202' }));
    expect(await noteSessionWallet(run.value, session())).toBeNull();
    expect(run.lines).toEqual(['record_payment_wallet no existe todavía en la base']);

    run = deps(fakeStripe({ body }), fakeRpc({ ok: false, status: 500, code: 'XX000' }));
    expect(await noteSessionWallet(run.value, session())).toBeNull();
    expect(run.lines).toEqual(['record_payment_wallet falló 500 XX000']);
  });

  it('el registro no lleva datos del pagador', async () => {
    const stripe = fakeStripe({ status: 400, body: { error: { type: 'invalid_request_error' } } });
    const run = deps(stripe, fakeRpc());
    await noteSessionWallet(
      run.value,
      session({ customer_details: { email: 'alumno@ejemplo.mx' } }),
    );
    expect(run.lines.join(' ')).not.toContain('alumno@ejemplo.mx');
  });
});
