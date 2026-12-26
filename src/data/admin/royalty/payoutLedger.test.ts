// El libro de pagos a instructores con un cliente falso. Montos, fechas y referencias de prueba
import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import {
  closeRoyaltyMonth,
  createPayoutLedgerApi,
  loadPayoutLedger,
  recordInstructorPayout,
  voidInstructorPayout,
} from './payoutLedger';
import { SERVER_UPDATE_NEEDED } from './royaltyReport';

const INSTRUCTOR = '00000000-0000-4000-8000-0000000000b1';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { rpc, cloud: { rpc } as unknown as CourseAdminCloud };
}

const reply = {
  current_month: '2027-04-01',
  closed_through: '2027-02-01',
  next_month: '2027-03-01',
  closes: [
    {
      month: '2027-02-01',
      closed_at: '2027-03-02T15:00:00+00:00',
      closed_by: 'Admin de prueba',
      owed_mxn: '387.93',
      adjustments_mxn: 0,
    },
  ],
  rows: [
    {
      instructor_id: INSTRUCTOR,
      name: null,
      owed_mxn: '775.86',
      paid_mxn: '300.00',
      pending_mxn: '475.86',
    },
  ],
  unassigned_mxn: '-862.07',
  payouts: [
    {
      id: '12',
      instructor_id: INSTRUCTOR,
      name: null,
      month: '2027-02-01',
      amount_mxn: '300.00',
      paid_on: '2027-03-05',
      reference: 'SPEI de prueba',
      receipt_path: null,
      note: null,
      corrects_id: null,
      voided: false,
      created_at: '2027-03-05T18:00:00+00:00',
      created_by: null,
    },
  ],
};

describe('el saldo de cada instructor', () => {
  it('trae los cierres, el saldo, lo de cursos sin instructor y los pagos, aunque lleguen como texto', async () => {
    const { cloud, rpc } = rpcCloud({ data: reply });
    expect(await loadPayoutLedger(cloud)).toEqual({
      ok: true,
      value: {
        currentMonth: '2027-04-01',
        closedThrough: '2027-02-01',
        nextMonth: '2027-03-01',
        closes: [
          {
            month: '2027-02-01',
            closedAt: '2027-03-02T15:00:00+00:00',
            closedBy: 'Admin de prueba',
            owedMxn: 387.93,
            adjustmentsMxn: 0,
          },
        ],
        rows: [
          {
            instructorId: INSTRUCTOR,
            name: null,
            owedMxn: 775.86,
            paidMxn: 300,
            pendingMxn: 475.86,
          },
        ],
        unassignedMxn: -862.07,
        payouts: [
          {
            id: 12,
            instructorId: INSTRUCTOR,
            name: null,
            month: '2027-02-01',
            amountMxn: 300,
            paidOn: '2027-03-05',
            reference: 'SPEI de prueba',
            receiptPath: null,
            note: null,
            correctsId: null,
            voided: false,
            createdAt: '2027-03-05T18:00:00+00:00',
            createdBy: null,
          },
        ],
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_instructor_balance', undefined);
  });

  it('una respuesta incompleta es unknown, así nadie ve un saldo a medias', async () => {
    const { rows: _rows, ...partial } = reply;
    for (const data of [null, partial, { ...reply, closed_through: 'febrero' }]) {
      expect(await loadPayoutLedger(rpcCloud({ data }).cloud)).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });

  it.each([
    ['42501', { reason: 'not_admin' }],
    ['28000', { reason: 'no_session' }],
    ['PGRST202', { reason: 'unknown', message: SERVER_UPDATE_NEEDED }],
    ['42883', { reason: 'unknown', message: SERVER_UPDATE_NEEDED }],
    [undefined, { reason: 'network' }],
  ])('traduce %s', async (code, expected) => {
    const { cloud } = rpcCloud({ error: code === undefined ? {} : { code } });
    expect(await loadPayoutLedger(cloud)).toEqual({ ok: false, ...expected });
  });
});

describe('cerrar, pagar y anular', () => {
  it('cierra el mes y devuelve el mes cerrado', async () => {
    const { cloud, rpc } = rpcCloud({ data: '2027-03-01' });
    expect(await closeRoyaltyMonth(cloud, '2027-03-01')).toEqual({
      ok: true,
      value: '2027-03-01',
    });
    expect(rpc).toHaveBeenCalledWith('admin_close_royalty_month', { p_month: '2027-03-01' });
  });

  it('manda el pago con todos sus datos y lee el id aunque llegue como texto', async () => {
    const { cloud, rpc } = rpcCloud({ data: '41' });
    const draft = {
      instructorId: INSTRUCTOR,
      month: '2027-02-01',
      amountMxn: 300,
      paidOn: '2027-03-05',
      reference: 'SPEI de prueba',
      receiptPath: null,
    };
    expect(await recordInstructorPayout(cloud, draft)).toEqual({ ok: true, value: 41 });
    expect(rpc).toHaveBeenCalledWith('admin_record_instructor_payout', {
      p_instructor: INSTRUCTOR,
      p_month: '2027-02-01',
      p_amount: 300,
      p_paid_on: '2027-03-05',
      p_reference: 'SPEI de prueba',
      p_receipt_path: null,
    });
  });

  it('anula con su motivo', async () => {
    const { cloud, rpc } = rpcCloud({ data: 42 });
    expect(await voidInstructorPayout(cloud, 41, 'Monto equivocado')).toEqual({
      ok: true,
      value: 42,
    });
    expect(rpc).toHaveBeenCalledWith('admin_void_instructor_payout', {
      p_payout: 41,
      p_reason: 'Monto equivocado',
    });
  });

  it('deja pasar el texto del rechazo de la base', async () => {
    const message = 'Ese mes no está cerrado. Ciérralo antes de registrar su pago';
    const { cloud } = rpcCloud({ error: { code: '22023', message } });
    expect(await voidInstructorPayout(cloud, 41, 'Motivo')).toEqual({
      ok: false,
      reason: 'invalid',
      message,
    });
  });

  it('sin la nube o sin red regresa network y no lanza', async () => {
    const offline = createPayoutLedgerApi(() => Promise.resolve(null));
    expect(await offline.balance()).toEqual({ ok: false, reason: 'network' });
    expect(await offline.closeMonth('2027-03-01')).toEqual({ ok: false, reason: 'network' });
    expect(await offline.voidPayout(1, 'Motivo')).toEqual({ ok: false, reason: 'network' });
    const broken = {
      rpc: vi.fn().mockRejectedValue(new Error('x')),
    } as unknown as CourseAdminCloud;
    expect(await closeRoyaltyMonth(broken, '2027-03-01')).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});
