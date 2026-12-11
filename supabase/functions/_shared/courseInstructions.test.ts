import { describe, expect, it } from 'vitest';
import { handleCourseEvent, type CourseRpcResult } from './courseCheckout.ts';
import { handleInstructionsEvent, instructionsOf } from './courseInstructions.ts';

const ORDER = '33333333-3333-4333-8333-333333333333';
const VOUCHER = 'https://payments.stripe.com/oxxo/voucher/test_YWNjdF8x';
const TRANSFER = 'https://payments.stripe.com/mx_bank_transfer/instructions/test_YWNjdF8y';

const intent = (over: Record<string, unknown> = {}) => ({
  id: 'pi_test_1',
  metadata: { mode: 'course', order_id: ORDER, method: 'oxxo' },
  next_action: {
    type: 'oxxo_display_details',
    oxxo_display_details: {
      hosted_voucher_url: VOUCHER,
      expires_after: 1796100000,
      number: '1234',
    },
  },
  ...over,
});
const event = (object: Record<string, unknown>, type = 'payment_intent.requires_action') => ({
  id: 'evt_1',
  type,
  data: { object },
});

function fakeRpc(reply: CourseRpcResult | Error) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc = (name: string, args: unknown): Promise<CourseRpcResult> => {
    calls.push({ name, args: args as Record<string, unknown> });
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  const lines: string[] = [];
  return { rpc, calls, deps: { rpc, log: (line: string) => lines.push(line) }, lines };
}

describe('instructionsOf', () => {
  it('lee el enlace y el vencimiento de OXXO', () => {
    expect(instructionsOf(intent())).toEqual({
      kind: 'oxxo',
      url: VOUCHER,
      expiresAt: new Date(1796100000 * 1000).toISOString(),
    });
  });

  it('lee el enlace de las instrucciones de SPEI', () => {
    const spei = intent({
      next_action: {
        type: 'display_bank_transfer_instructions',
        display_bank_transfer_instructions: {
          hosted_instructions_url: TRANSFER,
          financial_addresses: [{ spei: { clabe: '000000000000000001' } }],
        },
      },
    });
    expect(instructionsOf(spei)).toEqual({ kind: 'spei', url: TRANSFER, expiresAt: null });
  });

  it('sin enlace o con otra acción no hay ficha', () => {
    expect(instructionsOf(intent({ next_action: null }))).toBeNull();
    expect(instructionsOf(intent({ next_action: { type: 'redirect_to_url' } }))).toBeNull();
    expect(
      instructionsOf(
        intent({ next_action: { type: 'oxxo_display_details', oxxo_display_details: {} } }),
      ),
    ).toBeNull();
  });
});

describe('handleInstructionsEvent', () => {
  it('guarda el enlace de la orden con el vencimiento y el cobro', async () => {
    const db = fakeRpc({ ok: true, data: true });
    const response = await handleInstructionsEvent(event(intent()), db.deps);
    expect(response?.status).toBe(200);
    expect(db.calls).toEqual([
      {
        name: 'record_course_payment_instructions',
        args: {
          p_order: ORDER,
          p_kind: 'oxxo',
          p_url: VOUCHER,
          p_expires_at: new Date(1796100000 * 1000).toISOString(),
          p_payment_intent: 'pi_test_1',
        },
      },
    ]);
    expect(JSON.stringify(db.calls)).not.toContain('1234');
  });

  it('no atiende otros avisos ni cobros del carrito ni de otra cosa', async () => {
    const db = fakeRpc({ ok: true, data: true });
    expect(
      await handleInstructionsEvent(event(intent(), 'payment_intent.succeeded'), db.deps),
    ).toBeNull();
    expect(
      await handleInstructionsEvent(
        event(intent({ metadata: { mode: 'course_cart', checkout_id: ORDER } })),
        db.deps,
      ),
    ).toBeNull();
    expect(await handleInstructionsEvent(event(intent({ metadata: {} })), db.deps)).toBeNull();
    expect(db.calls).toEqual([]);
  });

  it('un aviso de curso sin orden válida o sin enlace se ignora con 200 y no toca la base', async () => {
    const db = fakeRpc({ ok: true, data: true });
    const noOrder = await handleInstructionsEvent(
      event(intent({ metadata: { mode: 'course', order_id: 'no-es-uuid' } })),
      db.deps,
    );
    const noLink = await handleInstructionsEvent(event(intent({ next_action: null })), db.deps);
    expect(noOrder?.status).toBe(200);
    expect(noLink?.status).toBe(200);
    expect(db.calls).toEqual([]);
  });

  it('la base que rechaza el dato contesta 200 y la que falla contesta 500 para que Stripe reintente', async () => {
    const rejected = fakeRpc({ ok: false, status: 400, code: '22023' });
    expect((await handleInstructionsEvent(event(intent()), rejected.deps))?.status).toBe(200);
    const failing = fakeRpc({ ok: false, status: 500, code: 'XX000' });
    expect((await handleInstructionsEvent(event(intent()), failing.deps))?.status).toBe(500);
    const down = fakeRpc(new Error('red'));
    expect((await handleInstructionsEvent(event(intent()), down.deps))?.status).toBe(500);
    // El registro lleva ids y estados, nunca el enlace de la ficha
    expect([...rejected.lines, ...failing.lines].join('\n')).not.toContain('stripe.com');
  });

  it('una orden que ya no está pendiente contesta 200 sin guardar', async () => {
    const db = fakeRpc({ ok: true, data: false });
    const response = await handleInstructionsEvent(event(intent()), db.deps);
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('Sin cambios');
  });
});

describe('handleCourseEvent con payment_intent.requires_action', () => {
  it('lo desvía a la ficha y lo demás de payment_intent sigue sin atenderse', async () => {
    const db = fakeRpc({ ok: true, data: true });
    const ctx = {
      env: { STRIPE_SECRET_KEY: 'sk_test_falsa' },
      fetch: (() => Promise.reject(new Error('no se llama a Stripe'))) as unknown as typeof fetch,
      now: () => 0,
      log: db.deps.log,
      rpc: db.rpc,
    };
    const stored = await handleCourseEvent(event(intent()), ctx);
    expect(stored?.status).toBe(200);
    expect(db.calls.map((call) => call.name)).toEqual(['record_course_payment_instructions']);
    expect(await handleCourseEvent(event(intent(), 'payment_intent.succeeded'), ctx)).toBeNull();
    expect(db.calls).toHaveLength(1);
  });
});
