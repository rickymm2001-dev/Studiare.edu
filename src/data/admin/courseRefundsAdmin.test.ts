import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  closeIncidentByTransfer,
  completeRefundTransfer,
  dismissMoneyIncident,
  divertRefundToTransfer,
  grantIncidentAccess,
  reopenRefund,
  loadMoneyIncidents,
  loadRefundQueue,
  resolveRefund,
  sendCourseRefund,
} from './courseRefundsAdmin';

const cloudWith = (result: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve(result));
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};
const U = '11111111-1111-4111-8111-111111111111';
const queueRow = {
  request_id: U,
  order_id: U,
  status: 'requested',
  student_alias: 'Ana',
  student_email: null,
  title: 'Mediastino',
  method: 'card',
  charged_mxn: '120.00',
  paid_at: '2027-01-12T12:00:00+00:00',
  requested_at: '2027-01-13T12:00:00+00:00',
  request_reason: 'No la uso',
  is_exception: false,
  manual_review: true,
  review_reasons: ['files_downloaded'],
  payout: null,
  resolution_note: null,
  resolved_at: null,
  stripe_refund_id: null,
  transfer_reference: null,
  attempts: 0,
  order_status: 'paid',
  days_since_paid: 1,
  watched_percent_at_request: '4.5',
  current_watched_percent: null,
  files_downloaded: 1,
  current_eligible: true,
  current_reason: null,
  stale: true,
  refunding_since: '2027-01-10T12:00:00Z',
};

describe('courseRefundsAdmin', () => {
  it('lee la lista de solicitudes y la pasa a camelCase', async () => {
    const { cloud, rpc } = cloudWith({ data: [queueRow], error: null });
    const result = await loadRefundQueue(cloud);
    expect(rpc).toHaveBeenCalledWith('admin_course_refund_queue', undefined);
    expect(result.ok && result.value[0]).toMatchObject({
      requestId: U,
      chargedMxn: 120,
      watchedPercentAtRequest: 4.5,
      reviewReasons: ['files_downloaded'],
      filesDownloaded: 1,
    });
  });

  it('traduce los errores de la base', async () => {
    expect(await loadRefundQueue(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(await loadRefundQueue(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(
      await resolveRefund(cloudWith({ error: { code: '22023' } }).cloud, U, 'reject', ''),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(await loadRefundQueue(cloudWith({ data: [{ x: 1 }], error: null }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('manda los parámetros de cada acción', async () => {
    const approve = cloudWith({ data: { ok: true, status: 'approved' }, error: null });
    await resolveRefund(approve.cloud, U, 'approve', 'nota');
    expect(approve.rpc).toHaveBeenCalledWith('admin_resolve_course_refund', {
      p_request: U,
      p_decision: 'approve',
      p_note: 'nota',
    });
    const transfer = cloudWith({ data: { ok: true }, error: null });
    await completeRefundTransfer(transfer.cloud, U, 'SPEI-1');
    expect(transfer.rpc).toHaveBeenCalledWith('admin_complete_course_refund_transfer', {
      p_request: U,
      p_reference: 'SPEI-1',
    });
    const reopen = cloudWith({ data: { ok: true }, error: null });
    await reopenRefund(reopen.cloud, U, 'nota');
    expect(reopen.rpc).toHaveBeenCalledWith('admin_reopen_course_refund', {
      p_request: U,
      p_note: 'nota',
    });
    const divert = cloudWith({ data: { ok: true }, error: null });
    await divertRefundToTransfer(divert.cloud, U, 'nota');
    expect(divert.rpc).toHaveBeenCalledWith('admin_divert_course_refund_to_transfer', {
      p_request: U,
      p_note: 'nota',
    });
  });

  it('lee los incidentes de dinero', async () => {
    const { cloud } = cloudWith({
      data: [
        {
          incident_id: '7',
          order_id: U,
          kind: 'paid_after_close',
          payment_intent: 'pi_1',
          amount_cents: '12000',
          student_alias: null,
          created_at: '2027-01-12T12:00:00+00:00',
        },
      ],
      error: null,
    });
    const result = await loadMoneyIncidents(cloud);
    expect(result.ok && result.value[0]).toMatchObject({
      incidentId: 7,
      amountCents: 12000,
      kind: 'paid_after_close',
    });
  });
});

describe('cobros por revisar', () => {
  const legacyRow = {
    incident_id: '7',
    order_id: U,
    kind: 'paid_after_close',
    payment_intent: 'pi_1',
    amount_cents: '12000',
    student_alias: null,
    created_at: '2027-01-12T12:00:00+00:00',
  };
  /** Contesta según la función que se pida */
  const cloudBy = (replies: Record<string, { data?: unknown; error?: unknown }>) => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(replies[name] ?? { data: null, error: { code: 'PGRST202' } }),
    );
    return { cloud: { rpc } as unknown as SupabaseClient, rpc };
  };

  it('lee la lista nueva, con lo comprado, la pasarela, lo esperado y la cuenta', async () => {
    const { cloud, rpc } = cloudBy({
      admin_money_attention: {
        data: [
          {
            ...legacyRow,
            incident_id: 9,
            kind: 'amount_mismatch',
            amount_cents: 9900,
            expected_cents: '12000',
            title: 'Mediastino',
            items: 2,
            provider: 'mercadopago',
            order_status: 'pending',
            checkout_id: null,
            user_id: U,
            student_email: 'ana@x.mx',
          },
        ],
        error: null,
      },
    });
    const result = await loadMoneyIncidents(cloud);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('admin_money_attention');
    expect(result).toEqual({
      ok: true,
      value: [
        {
          incidentId: 9,
          orderId: U,
          kind: 'amount_mismatch',
          paymentIntent: 'pi_1',
          amountCents: 9900,
          expectedCents: 12000,
          studentAlias: null,
          studentEmail: 'ana@x.mx',
          userId: U,
          createdAt: '2027-01-12T12:00:00+00:00',
          title: 'Mediastino',
          items: 2,
          provider: 'mercadopago',
          orderStatus: 'pending',
          extended: true,
        },
      ],
    });
  });

  it.each(['PGRST202', '42883'])(
    'si el servidor todavía no tiene la lista nueva (%s) cae a la de antes y lo marca',
    async (code) => {
      const { cloud, rpc } = cloudBy({
        admin_money_attention: { data: null, error: { code } },
        admin_money_incidents: { data: [legacyRow], error: null },
      });
      const result = await loadMoneyIncidents(cloud);
      expect(rpc).toHaveBeenNthCalledWith(2, 'admin_money_incidents', undefined);
      expect(result.ok && result.value).toEqual([
        expect.objectContaining({
          incidentId: 7,
          kind: 'paid_after_close',
          amountCents: 12000,
          provider: null,
          title: null,
          userId: null,
          expectedCents: null,
          extended: false,
        }),
      ]);
    },
  );

  it('un permiso negado o una forma rara no caen a la lista de antes', async () => {
    const denied = cloudBy({ admin_money_attention: { data: null, error: { code: '42501' } } });
    expect(await loadMoneyIncidents(denied.cloud)).toEqual({ ok: false, reason: 'forbidden' });
    expect(denied.rpc).toHaveBeenCalledTimes(1);
    const odd = cloudBy({ admin_money_attention: { data: [{ x: 1 }], error: null } });
    expect(await loadMoneyIncidents(odd.cloud)).toEqual({ ok: false, reason: 'failed' });
    expect(odd.rpc).toHaveBeenCalledTimes(1);
    const broken = { rpc: vi.fn(() => Promise.reject(new Error('red'))) };
    expect(await loadMoneyIncidents(broken as unknown as SupabaseClient)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('manda los parámetros de descartar, dar el acceso y cerrar como devuelto', async () => {
    const dismiss = cloudWith({ data: { ok: true }, error: null });
    await dismissMoneyIncident(dismiss.cloud, 7, 'nota');
    expect(dismiss.rpc).toHaveBeenCalledWith('admin_resolve_money_incident', {
      p_incident: 7,
      p_note: 'nota',
    });
    const grant = cloudWith({ data: { ok: true, grants: 2, skipped: 0 }, error: null });
    expect(await grantIncidentAccess(grant.cloud, 7, 'nota')).toMatchObject({
      ok: true,
      value: { ok: true, grants: 2 },
    });
    expect(grant.rpc).toHaveBeenCalledWith('admin_grant_incident_access', {
      p_incident: 7,
      p_note: 'nota',
    });
    const refused = cloudWith({ data: { ok: false, reason: 'order_paid' }, error: null });
    expect(await grantIncidentAccess(refused.cloud, 7, 'nota')).toEqual({
      ok: true,
      value: { ok: false, reason: 'order_paid' },
    });
    const close = cloudWith({ data: { ok: true }, error: null });
    await closeIncidentByTransfer(close.cloud, 7, 'SPEI 1');
    expect(close.rpc).toHaveBeenCalledWith('admin_close_money_incident_by_transfer', {
      p_incident: 7,
      p_note: 'SPEI 1',
    });
    // Sin la migración la acción falla con un fallo normal, no con otra cosa
    const missing = cloudWith({ data: null, error: { code: 'PGRST202' } });
    expect(await closeIncidentByTransfer(missing.cloud, 7, 'SPEI 1')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('sendCourseRefund', () => {
  const functionsWith = (reply: { data?: unknown; error?: unknown }) => {
    const invoke = vi.fn(() => Promise.resolve(reply));
    return { cloud: { functions: { invoke } } as unknown as SupabaseClient, invoke };
  };
  it('llama a course-refund con el objetivo y lee el estado', async () => {
    const { cloud, invoke } = functionsWith({ data: { status: 'submitted' }, error: null });
    expect(await sendCourseRefund(cloud, { requestId: U })).toEqual({
      ok: true,
      status: 'submitted',
    });
    expect(invoke).toHaveBeenCalledWith('course-refund', { body: { requestId: U } });
    expect(
      await sendCourseRefund(functionsWith({ data: { status: 'transfer' } }).cloud, {
        incidentId: 3,
      }),
    ).toEqual({ ok: true, status: 'transfer' });
  });

  it('traduce los errores de la función', async () => {
    const error = (body: unknown, status: number) => ({
      error: { context: new Response(JSON.stringify(body), { status }) },
    });
    expect(
      await sendCourseRefund(functionsWith(error({ error: 'forbidden' }, 403)).cloud, {
        requestId: U,
      }),
    ).toEqual({ ok: false, reason: 'forbidden' });
    expect(
      await sendCourseRefund(
        functionsWith(error({ error: 'conflict', reason: 'not_approved' }, 409)).cloud,
        { requestId: U },
      ),
    ).toEqual({ ok: false, reason: 'conflict' });
    expect(
      await sendCourseRefund(functionsWith(error({ error: 'rate_limited' }, 429)).cloud, {
        requestId: U,
      }),
    ).toEqual({ ok: false, reason: 'rate_limited' });
    expect(
      await sendCourseRefund(functionsWith({ error: new Error('x') }).cloud, { requestId: U }),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await sendCourseRefund(functionsWith({ data: { status: 'otra' } }).cloud, { requestId: U }),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});
