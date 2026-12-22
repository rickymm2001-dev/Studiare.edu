import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  PAYMENT_RECHECK_STATUSES,
  createPaymentRecheck,
  recheckCoursePayment,
} from './paymentRecheck';

const CHECKOUT = '33333333-3333-4333-8333-333333333333';
const EXPIRES = '2027-03-10T12:30:00.000Z';

type Reply = { data?: unknown; error?: unknown } | Error;

function fakeCloud(reply: Reply) {
  const invoke = vi.fn(() =>
    reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null }),
  );
  return {
    cloud: { functions: { invoke } } as unknown as Pick<SupabaseClient, 'functions'>,
    invoke,
  };
}

/** El error que arma supabase-js cuando la función contesta con un estado que no es 2xx */
const httpError = (status: number, body: unknown) => ({
  name: 'FunctionsHttpError',
  context: new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
});

describe('recheckCoursePayment', () => {
  it('llama a course-payment-recheck solo con la compra', async () => {
    const { cloud, invoke } = fakeCloud({ data: { status: 'paid' } });
    expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({
      ok: true,
      status: 'paid',
      expiresAt: null,
    });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('course-payment-recheck', {
      body: { checkoutId: CHECKOUT },
    });
  });

  it('lee cada respuesta de la función', async () => {
    for (const status of PAYMENT_RECHECK_STATUSES) {
      const { cloud } = fakeCloud({ data: { status } });
      expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({
        ok: true,
        status,
        expiresAt: null,
      });
    }
  });

  it('una pendiente trae su vencimiento, si lo hay', async () => {
    const withDate = fakeCloud({ data: { status: 'still_pending', expiresAt: EXPIRES } });
    expect(await recheckCoursePayment(withDate.cloud, CHECKOUT)).toEqual({
      ok: true,
      status: 'still_pending',
      expiresAt: EXPIRES,
    });
    const without = fakeCloud({ data: { status: 'still_pending', expiresAt: null } });
    expect(await recheckCoursePayment(without.cloud, CHECKOUT)).toEqual({
      ok: true,
      status: 'still_pending',
      expiresAt: null,
    });
  });

  it('una respuesta que no conoce no se da por buena', async () => {
    for (const data of [null, {}, { status: 'otra_cosa' }, { status: 7 }, 'paid']) {
      const { cloud } = fakeCloud({ data });
      expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({ ok: false, reason: 'failed' });
    }
  });

  it('la función sin publicar (404 de la puerta de Supabase) es que la herramienta no está disponible', async () => {
    for (const body of [
      { code: 'NOT_FOUND', message: 'Requested function was not found' },
      'no es json',
    ]) {
      const { cloud } = fakeCloud({ error: httpError(404, body) });
      expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({
        ok: false,
        reason: 'unavailable',
      });
    }
  });

  it('not_configured también es que la herramienta no está disponible, no un fallo de conexión', async () => {
    const { cloud } = fakeCloud({ error: httpError(503, { error: 'not_configured' }) });
    expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('distingue la pasarela caída y la falta de permiso', async () => {
    const cases = [
      [502, 'provider', 'provider'],
      [401, 'unauthorized', 'unauthorized'],
      [403, 'forbidden', 'forbidden'],
      [429, 'rate_limited', 'rate_limited'],
      [500, 'database', 'failed'],
      [400, 'invalid', 'failed'],
    ] as const;
    for (const [status, error, reason] of cases) {
      const { cloud } = fakeCloud({ error: httpError(status, { error }) });
      expect(await recheckCoursePayment(cloud, CHECKOUT), error).toEqual({ ok: false, reason });
    }
  });

  it('un 404 con el código de la función no se confunde con la función sin publicar', async () => {
    const { cloud } = fakeCloud({ error: httpError(404, { error: 'otro' }) });
    expect(await recheckCoursePayment(cloud, CHECKOUT)).toEqual({ ok: false, reason: 'failed' });
  });

  it('sin respuesta del servidor es un fallo de conexión, y nunca lanza', async () => {
    const noContext = fakeCloud({ error: { name: 'FunctionsFetchError' } });
    expect(await recheckCoursePayment(noContext.cloud, CHECKOUT)).toEqual({
      ok: false,
      reason: 'network',
    });
    const thrown = fakeCloud(new Error('sin red'));
    expect(await recheckCoursePayment(thrown.cloud, CHECKOUT)).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});

describe('createPaymentRecheck', () => {
  it('usa la nube que le dan', async () => {
    const { cloud, invoke } = fakeCloud({ data: { status: 'already_paid' } });
    const recheck = createPaymentRecheck(() => Promise.resolve(cloud));
    expect(await recheck(CHECKOUT)).toEqual({ ok: true, status: 'already_paid', expiresAt: null });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('sin la nube configurada contesta que no hubo conexión', async () => {
    const recheck = createPaymentRecheck(() => Promise.resolve(null));
    expect(await recheck(CHECKOUT)).toEqual({ ok: false, reason: 'network' });
  });
});
