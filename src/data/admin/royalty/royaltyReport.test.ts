// El reporte de regalías del mes y sus tasas, con un cliente falso. Los montos y las tasas son de prueba
import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import {
  createRoyaltyReportApi,
  loadRoyaltyReport,
  saveRoyaltyTaxes,
  SERVER_UPDATE_NEEDED,
} from './royaltyReport';

const INSTRUCTOR = '00000000-0000-4000-8000-0000000000b1';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { rpc, cloud: { rpc } as unknown as CourseAdminCloud };
}

const steps = {
  orders: 1,
  gross_mxn: '1000.00',
  iva_mxn: 137.93,
  net_of_iva_mxn: 862.07,
  refunded_mxn: 0,
  commission_mxn: 0,
  royalty_base_mxn: 862.07,
  royalty_mxn: 86.21,
  balance_mxn: 775.86,
  unassigned_mxn: 0,
  isr_withholding_mxn: 0,
  iva_withholding_mxn: 0,
};
const reply = {
  month: '2027-03-01',
  taxes: {
    ivaPct: 16,
    isrWithholdingPct: 0,
    ivaWithholdingPct: 0,
    since: '2027-02-01',
    configured: true,
  },
  history: [
    {
      ivaPct: 16,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since: '2027-02-01',
      changedAt: '2027-02-03T12:00:00+00:00',
      changedBy: 'Admin de prueba',
    },
    {
      ivaPct: 8,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since: null,
      changedAt: '2027-01-01T12:00:00+00:00',
      changedBy: null,
    },
  ],
  rows: [
    { ...steps, instructor_id: INSTRUCTOR, name: 'Instructor de prueba', courses: ['Curso A'] },
    { ...steps, instructor_id: null, name: null, courses: ['Curso B'] },
  ],
  instructors: steps,
  total: { ...steps, unassigned_mxn: '862.07' },
  unassigned: ['Curso B'],
};
const read = {
  orders: 1,
  grossMxn: 1000,
  ivaMxn: 137.93,
  netOfIvaMxn: 862.07,
  refundedMxn: 0,
  commissionMxn: 0,
  royaltyBaseMxn: 862.07,
  royaltyMxn: 86.21,
  balanceMxn: 775.86,
  unassignedMxn: 0,
  isrWithholdingMxn: 0,
  ivaWithholdingMxn: 0,
};

describe('el reporte del mes', () => {
  it('trae cada paso de la cuenta, el total y los cursos sin instructor', async () => {
    const { cloud, rpc } = rpcCloud({ data: reply });
    expect(await loadRoyaltyReport(cloud, '2027-03-01')).toEqual({
      ok: true,
      value: {
        month: '2027-03-01',
        taxes: reply.taxes,
        history: reply.history,
        rows: [
          {
            ...read,
            instructorId: INSTRUCTOR,
            name: 'Instructor de prueba',
            courses: ['Curso A'],
          },
          { ...read, instructorId: null, name: null, courses: ['Curso B'] },
        ],
        instructors: read,
        total: { ...read, unassignedMxn: 862.07 },
        unassigned: ['Curso B'],
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_royalty_report', { p_month: '2027-03-01' });
  });

  it('una respuesta incompleta es unknown, así nadie ve una cuenta a medias', async () => {
    const { total: _total, ...partial } = reply;
    for (const data of [null, partial, { ...reply, taxes: { ivaPct: 16 } }]) {
      expect(await loadRoyaltyReport(rpcCloud({ data }).cloud, '2027-03-01')).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });

  it.each([
    ['42501', { reason: 'not_admin' }],
    ['28000', { reason: 'no_session' }],
    ['PGRST202', { reason: 'unknown', message: SERVER_UPDATE_NEEDED }],
    ['XX000', { reason: 'unknown' }],
    [undefined, { reason: 'network' }],
  ])('traduce %s', async (code, expected) => {
    const { cloud } = rpcCloud({ error: code === undefined ? {} : { code } });
    expect(await loadRoyaltyReport(cloud, '2027-03-01')).toEqual({ ok: false, ...expected });
  });
});

describe('las tasas', () => {
  const taxes = { ivaPct: 16, isrWithholdingPct: 1.25, ivaWithholdingPct: 10.6667 };

  const FROM = '2027-04-01';

  it('manda las tres con su mes y dice si algo cambió', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    expect(await saveRoyaltyTaxes(cloud, taxes, FROM)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_set_royalty_taxes', {
      p_iva_pct: 16,
      p_isr_withholding_pct: 1.25,
      p_iva_withholding_pct: 10.6667,
      p_from: FROM,
    });
    expect(await saveRoyaltyTaxes(rpcCloud({ data: false }).cloud, taxes, FROM)).toEqual({
      ok: true,
      value: false,
    });
  });

  it('deja pasar el texto del rechazo', async () => {
    const message = 'Cada porcentaje va de 0 a 50';
    expect(
      await saveRoyaltyTaxes(rpcCloud({ error: { code: '22023', message } }).cloud, taxes, FROM),
    ).toEqual({ ok: false, reason: 'invalid', message });
  });

  it('sin la nube o sin red regresa network y no lanza', async () => {
    const offline = createRoyaltyReportApi(() => Promise.resolve(null));
    expect(await offline.report('2027-03-01')).toEqual({ ok: false, reason: 'network' });
    expect(await offline.saveTaxes(taxes, FROM)).toEqual({ ok: false, reason: 'network' });
    const broken = {
      rpc: vi.fn().mockRejectedValue(new Error('x')),
    } as unknown as CourseAdminCloud;
    expect(await loadRoyaltyReport(broken, '2027-03-01')).toEqual({ ok: false, reason: 'network' });
    expect(await saveRoyaltyTaxes(broken, taxes, FROM)).toEqual({ ok: false, reason: 'network' });
  });
});
