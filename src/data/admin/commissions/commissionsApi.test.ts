import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createCommissionsApi } from './api';
import * as api from './commissionsApi';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const AT = '2027-03-01T10:00:00.000Z';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

describe('errores', () => {
  it.each([
    ['42501', 'not_admin'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
    [undefined, 'network'],
  ])('traduce %s como %s', async (code, reason) => {
    const { cloud } = rpcCloud({ error: { code } });
    expect(await api.listBalances(cloud)).toEqual({ ok: false, reason });
  });

  it('deja pasar el texto de un dato inválido para decirle qué corregir', async () => {
    const { cloud } = rpcCloud({ error: { code: '22023', message: 'Ese pago ya está registrado' } });
    expect(await api.recordPayout(cloud, U1, U2, 'SPEI-1')).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Ese pago ya está registrado',
    });
  });

  it('una excepción de red no lanza', async () => {
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as CourseAdminCloud;
    expect(await api.listCuts(cloud)).toEqual({ ok: false, reason: 'network' });
  });
});

describe('lecturas', () => {
  it('convierte los saldos, con montos como texto', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [
        {
          promoter_id: U1, alias: 'Ana', email: 'ana@x.mx', active: true, direct_pct: '20.00', second_pct: '10.00',
          available_mxn: '60.00', pending_mxn: '0', paid_mxn: '-10.00', balance_mxn: '50.00',
        },
      ],
    });
    const result = await api.listBalances(cloud);
    expect(rpc).toHaveBeenCalledWith('admin_list_commission_balances', undefined);
    expect(result).toEqual({
      ok: true,
      value: [
        {
          promoterId: U1, alias: 'Ana', email: 'ana@x.mx', active: true, directPct: 20, secondPct: 10,
          availableMxn: 60, pendingMxn: 0, paidMxn: -10, balanceMxn: 50,
        },
      ],
    });
  });

  it('una respuesta con otra forma es unknown', async () => {
    const { cloud } = rpcCloud({ data: [{ promoter_id: 'no-es-uuid' }] });
    expect(await api.listBalances(cloud)).toEqual({ ok: false, reason: 'unknown' });
  });

  it('lista los cortes y sus renglones', async () => {
    const cuts = rpcCloud({
      data: [
        { id: U1, month: '2027-02-01', cutoff_at: AT, status: 'closed', promoters: 1, payable_mxn: '60', paid_mxn: '0', created_at: AT, closed_at: AT },
      ],
    });
    expect(await api.listCuts(cuts.cloud)).toMatchObject({ ok: true, value: [{ month: '2027-02-01', status: 'closed', payableMxn: 60 }] });
    const lines = rpcCloud({
      data: [
        { promoter_id: U2, alias: null, email: 'a@x.mx', accrued_mxn: 50, reversed_mxn: -50, previous_paid_mxn: -50, balance_mxn: -50, payable_mxn: 0, paid_mxn: 0, reference: null, paid_at: null },
      ],
    });
    const result = await api.listCutLines(lines.cloud, U1);
    expect(lines.rpc).toHaveBeenCalledWith('admin_commission_cut_lines', { p_cut: U1 });
    expect(result).toMatchObject({ ok: true, value: [{ balanceMxn: -50, payableMxn: 0 }] });
  });

  it('pagina las comisiones omitidas', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [{ order_id: U1, promoter_id: U2, alias: 'Ana', reason: 'inactive', created_at: AT, total: 30 }],
    });
    const result = await api.listSkipped(cloud, 1);
    expect(rpc).toHaveBeenCalledWith('admin_list_commission_skips', {
      p_limit: api.COMMISSIONS_PAGE_SIZE,
      p_offset: api.COMMISSIONS_PAGE_SIZE,
    });
    expect(result).toMatchObject({ ok: true, value: { total: 30, rows: [{ reason: 'inactive' }] } });
  });
});

describe('escrituras', () => {
  it('arma el borrador, cierra y registra el pago con los parámetros de la base', async () => {
    const draft = rpcCloud({ data: { cut_id: U1, status: 'draft', month: '2027-02-01' } });
    expect(await api.draftCut(draft.cloud, '2027-02-01')).toEqual({ ok: true, value: { cutId: U1, status: 'draft' } });
    expect(draft.rpc).toHaveBeenCalledWith('admin_commission_cut_draft', { p_month: '2027-02-01' });
    const close = rpcCloud({ data: { cut_id: U1, status: 'closed' } });
    expect(await api.closeCut(close.cloud, U1)).toEqual({ ok: true, value: { cutId: U1, status: 'closed' } });
    expect(close.rpc).toHaveBeenCalledWith('admin_close_commission_cut', { p_cut: U1 });
    const pay = rpcCloud({ data: 12 });
    expect(await api.recordPayout(pay.cloud, U1, U2, 'SPEI-1')).toEqual({ ok: true, value: 12 });
    expect(pay.rpc).toHaveBeenCalledWith('admin_record_commission_payout', {
      p_cut: U1,
      p_promoter: U2,
      p_reference: 'SPEI-1',
    });
  });
});

describe('terminar un corte y reintentar', () => {
  it('manda la nota y lee lo no pagado', async () => {
    const { cloud, rpc } = rpcCloud({ data: { cut_id: U1, status: 'abandoned', unpaid_mxn: '40.00' } });
    expect(await api.abandonCut(cloud, U1, 'Sin cuenta')).toEqual({ ok: true, value: { unpaidMxn: 40 } });
    expect(rpc).toHaveBeenCalledWith('admin_abandon_commission_cut', { p_cut: U1, p_note: 'Sin cuenta' });
  });
  it('repite la comisión de una orden', async () => {
    const { cloud, rpc } = rpcCloud({ data: { order_id: U1, rows_added: 1, reversed: false } });
    expect(await api.retryCommission(cloud, U1)).toEqual({ ok: true, value: { rowsAdded: 1 } });
    expect(rpc).toHaveBeenCalledWith('admin_retry_commission', { p_order: U1 });
  });
});

describe('createCommissionsApi', () => {
  it('sin la nube configurada cada llamada regresa network', async () => {
    const commissions = createCommissionsApi(() => Promise.resolve(null));
    expect(await commissions.listCuts()).toEqual({ ok: false, reason: 'network' });
    expect(await commissions.closeCut(U1)).toEqual({ ok: false, reason: 'network' });
  });
});
