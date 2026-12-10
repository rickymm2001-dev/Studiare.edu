import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadMyCourseRefunds, requestCourseRefund } from './courseRefunds';

const cloudWith = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)));
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};
const ORDER = '11111111-1111-4111-8111-111111111111';
const row = (patch: Record<string, unknown> = {}) => ({
  order_id: ORDER,
  title: 'Mediastino',
  charged_mxn: '120.00',
  paid_at: '2027-01-12T12:00:00+00:00',
  order_status: 'paid',
  request_id: null,
  request_status: null,
  resolution_note: null,
  can_request: true,
  reason: null,
  deadline_on: '2027-01-19',
  ...patch,
});

describe('loadMyCourseRefunds', () => {
  it('lee my_course_refunds y pasa a camelCase', async () => {
    const { cloud, rpc } = cloudWith({ data: [row(), row({ can_request: false, reason: 'raro' })], error: null });
    const result = await loadMyCourseRefunds(cloud);
    expect(rpc).toHaveBeenCalledWith('my_course_refunds');
    expect(result.ok && result.refunds[0]).toMatchObject({ orderId: ORDER, chargedMxn: 120, canRequest: true, reason: null });
    // Un motivo que no se conoce no rompe la lista
    expect(result.ok && result.refunds[1]?.reason).toBeNull();
  });

  it('distingue sin sesión, otro dispositivo, datos raros y fallos', async () => {
    expect(await loadMyCourseRefunds(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await loadMyCourseRefunds(cloudWith({ error: { code: '42501', message: 'Este dispositivo' } }).cloud)).toEqual({ ok: false, reason: 'device' });
    expect(await loadMyCourseRefunds(cloudWith({ data: [{ nada: 1 }], error: null }).cloud)).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyCourseRefunds(cloudWith(new Error('red')).cloud)).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('requestCourseRefund', () => {
  it('manda la orden y el motivo', async () => {
    const { cloud, rpc } = cloudWith({ data: { ok: true, request_id: ORDER }, error: null });
    expect(await requestCourseRefund(cloud, ORDER, 'No la uso')).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('request_course_refund', { p_order: ORDER, p_reason: 'No la uso' });
  });

  it('traduce lo que contesta el servidor', async () => {
    const reply = (data: unknown) => requestCourseRefund(cloudWith({ data, error: null }).cloud, ORDER, 'x');
    expect(await reply({ ok: false, reason: 'outside_window' })).toEqual({ ok: false, reason: 'outside_window' });
    expect(await reply({ ok: false, reason: 'ni idea' })).toEqual({ ok: false, reason: 'failed' });
    expect(await reply('basura')).toEqual({ ok: false, reason: 'failed' });
    expect(await requestCourseRefund(cloudWith({ error: { code: '22023' } }).cloud, ORDER, ' ')).toEqual({ ok: false, reason: 'invalid_reason' });
    expect(await requestCourseRefund(cloudWith({ error: { code: '28000' } }).cloud, ORDER, 'x')).toEqual({ ok: false, reason: 'unauthorized' });
  });
});
