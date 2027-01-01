import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createSalesInsightsApi } from './api';
import * as api from './salesInsightsApi';

const ORDER = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const AT = '2027-03-01T10:00:00.000Z';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

/** Una base que contesta distinto a cada función. La que no está en la lista no existe, con el código que se pida */
function baseWith(replies: Record<string, unknown>, missing = 'PGRST202') {
  const rpc = vi.fn((name: string) =>
    Promise.resolve(
      name in replies
        ? { data: replies[name], error: null }
        : { data: null, error: { code: missing, message: 'no existe' } },
    ),
  );
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

describe('la gráfica', () => {
  const WIRE = {
    bucket: 'month',
    points: [
      { start: '2027-02-01T00:00:00-06:00', income_mxn: 0, students: 0 },
      { start: '2027-03-01T00:00:00-06:00', income_mxn: 450.5, students: 3 },
    ],
    total_mxn: 450.5,
    previous_mxn: 0,
  };
  const SERIES = {
    bucket: 'month',
    points: [
      { start: '2027-02-01T00:00:00-06:00', incomeMxn: 0, students: 0 },
      { start: '2027-03-01T00:00:00-06:00', incomeMxn: 450.5, students: 3 },
    ],
    totalMxn: 450.5,
    previousMxn: 0,
  };

  it('con el detalle en la base pide solo ese y trae las ventas y los totales de alumnos', async () => {
    const { cloud, rpc } = baseWith({
      admin_sales_series_detail: {
        bucket: 'hour',
        points: [
          { start: '2027-03-01T10:00:00-06:00', income_mxn: 0, sales: 1, students: 1 },
          { start: '2027-03-01T11:00:00-06:00', income_mxn: 450.5, sales: 3, students: 2 },
        ],
        total_mxn: 450.5,
        previous_mxn: 90,
        total_sales: 4,
        previous_sales: 1,
        total_students: 2,
        previous_students: 1,
      },
      admin_sales_series: WIRE,
    });
    expect(await api.series(cloud, '5D')).toEqual({
      ok: true,
      value: {
        bucket: 'hour',
        points: [
          { start: '2027-03-01T10:00:00-06:00', incomeMxn: 0, sales: 1, students: 1 },
          { start: '2027-03-01T11:00:00-06:00', incomeMxn: 450.5, sales: 3, students: 2 },
        ],
        totalMxn: 450.5,
        previousMxn: 90,
        totalSales: 4,
        previousSales: 1,
        totalStudents: 2,
        previousStudents: 1,
      },
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('admin_sales_series_detail', { p_range: '5D' });
  });

  it.each(['PGRST202', '42883'])(
    'sin el detalle en la base (%s) usa la serie de siempre, sin inventar las ventas',
    async (code) => {
      const { cloud, rpc } = baseWith({ admin_sales_series: WIRE }, code);
      expect(await api.series(cloud, '6M')).toEqual({ ok: true, value: SERIES });
      expect(rpc.mock.calls).toEqual([
        ['admin_sales_series_detail', { p_range: '6M' }],
        ['admin_sales_series', { p_range: '6M' }],
      ]);
    },
  );

  it('una falla del detalle que no es que falte se dice, sin pedir la otra serie', async () => {
    const { cloud, rpc } = baseWith({ admin_sales_series: WIRE }, '42501');
    expect(await api.series(cloud, '6M')).toEqual({ ok: false, reason: 'not_admin' });
    expect(rpc).toHaveBeenCalledTimes(1);
    // Si tampoco está la de siempre, es una falla y no un intento sin fin
    const empty = baseWith({});
    expect(await api.series(empty.cloud, '6M')).toEqual({ ok: false, reason: 'unknown' });
    expect(empty.rpc).toHaveBeenCalledTimes(2);
  });

  it('en MAX el rango anterior es null y no cero', async () => {
    const { cloud } = rpcCloud({
      data: {
        bucket: 'day',
        points: [],
        total_mxn: 0,
        previous_mxn: null,
        total_sales: 0,
        previous_sales: null,
        total_students: 0,
        previous_students: null,
      },
    });
    expect(await api.series(cloud, 'MAX')).toMatchObject({
      ok: true,
      value: { previousMxn: null, previousSales: null, previousStudents: null },
    });
  });

  it('una respuesta con otra forma es unknown', async () => {
    const { cloud } = rpcCloud({ data: { bucket: 'siglo', points: [], total_mxn: 0 } });
    expect(await api.series(cloud, '1D')).toEqual({ ok: false, reason: 'unknown' });
    expect(await api.series(rpcCloud({}).cloud, '1D')).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('por instructor', () => {
  it('convierte los renglones, con montos como texto y cursos sin instructor', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [
        {
          instructor_id: USER,
          name: 'Instructora de prueba',
          students: '4',
          promoter_pct: '25.0',
          refund_pct: '10.5',
          royalty_mxn: '35.55',
          balance_mxn: '320.00',
        },
        {
          instructor_id: null,
          name: null,
          students: 1,
          promoter_pct: 0,
          refund_pct: 0,
          royalty_mxn: 0,
          balance_mxn: -20,
        },
      ],
    });
    expect(await api.byInstructor(cloud, '1A')).toEqual({
      ok: true,
      value: [
        {
          instructorId: USER,
          name: 'Instructora de prueba',
          students: 4,
          promoterPct: 25,
          refundPct: 10.5,
          royaltyMxn: 35.55,
          balanceMxn: 320,
        },
        {
          instructorId: null,
          name: null,
          students: 1,
          promoterPct: 0,
          refundPct: 0,
          royaltyMxn: 0,
          balanceMxn: -20,
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('admin_sales_by_instructor', { p_range: '1A' });
  });
});

// Las partes y los porcentajes son inventados
describe('la regalía de la plataforma', () => {
  const shares = [
    { label: 'Parte A', pct: 6 },
    { label: 'Parte B', pct: 4 },
  ];

  it('lee las partes vigentes y las guarda sin nada de más', async () => {
    const read = rpcCloud({ data: shares });
    expect(await api.royalty(read.cloud)).toEqual({ ok: true, value: shares });
    expect(read.rpc).toHaveBeenCalledWith('admin_royalty', undefined);
    const save = rpcCloud({ data: true });
    const typed = shares.map((share) => ({ ...share, key: 'fila-1' }));
    expect(await api.saveRoyalty(save.cloud, typed)).toEqual({ ok: true, value: true });
    expect(save.rpc).toHaveBeenCalledWith('admin_set_royalty', { p_shares: shares });
  });

  it('vacío es una lista y las mismas partes son false, no una falla', async () => {
    expect(await api.royalty(rpcCloud({ data: [] }).cloud)).toEqual({ ok: true, value: [] });
    expect(await api.saveRoyalty(rpcCloud({ data: false }).cloud, shares)).toEqual({
      ok: true,
      value: false,
    });
  });

  it('una respuesta rara es unknown, así nadie ve una regalía en cero que no es', async () => {
    expect(await api.royalty(rpcCloud({ data: null }).cloud)).toEqual({
      ok: false,
      reason: 'unknown',
    });
    expect(await api.saveRoyalty(rpcCloud({}).cloud, shares)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('dice lo que le toca a cada parte y deja pasar el texto del rechazo', async () => {
    const split = rpcCloud({ data: [{ label: 'Parte A', amount_mxn: '30.79' }] });
    expect(await api.royaltySplit(split.cloud, '1M')).toEqual({
      ok: true,
      value: [{ label: 'Parte A', amountMxn: 30.79 }],
    });
    expect(split.rpc).toHaveBeenCalledWith('admin_royalty_split', { p_range: '1M' });
    const message = 'Dos partes tienen el mismo nombre';
    const refused = rpcCloud({ error: { code: '22023', message } });
    expect(await api.saveRoyalty(refused.cloud, shares)).toEqual({
      ok: false,
      reason: 'invalid',
      message,
    });
  });
});

describe('una compra', () => {
  it('la da con la forma de la lista de compras', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [
        {
          id: ORDER,
          user_id: USER,
          alias: 'Alumno de prueba',
          email: 'alumno@ejemplo.mx',
          kind: 'lesson',
          title: 'Clase de prueba',
          list_price_mxn: '100.00',
          credits_applied_mxn: '0.00',
          charged_mxn: '90.00',
          method: 'card',
          status: 'paid',
          created_at: AT,
          paid_at: AT,
          incident_count: 1,
          total: 1,
        },
      ],
    });
    expect(await api.order(cloud, ORDER)).toEqual({
      ok: true,
      value: {
        id: ORDER,
        userId: USER,
        alias: 'Alumno de prueba',
        email: 'alumno@ejemplo.mx',
        kind: 'lesson',
        title: 'Clase de prueba',
        listPriceMxn: 100,
        creditsAppliedMxn: 0,
        chargedMxn: 90,
        method: 'card',
        status: 'paid',
        createdAt: AT,
        paidAt: AT,
        incidentCount: 1,
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_order', { p_order: ORDER });
  });

  it('una que no existe es null, no una falla', async () => {
    expect(await api.order(rpcCloud({ data: [] }).cloud, ORDER)).toEqual({ ok: true, value: null });
  });
});

describe('errores', () => {
  it.each([
    ['42501', 'not_admin'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
    [undefined, 'network'],
  ])('traduce %s como %s', async (code, reason) => {
    expect(await api.byInstructor(rpcCloud({ error: { code } }).cloud, '1M')).toEqual({
      ok: false,
      reason,
    });
  });

  it('una excepción de red no lanza y sin la nube configurada regresa network', async () => {
    const broken = {
      rpc: vi.fn().mockRejectedValue(new Error('x')),
    } as unknown as CourseAdminCloud;
    expect(await api.series(broken, '1M')).toEqual({ ok: false, reason: 'network' });
    const offline = createSalesInsightsApi(() => Promise.resolve(null));
    expect(await offline.series('1M')).toEqual({ ok: false, reason: 'network' });
    expect(await offline.byInstructor('1M')).toEqual({ ok: false, reason: 'network' });
    expect(await offline.order(ORDER)).toEqual({ ok: false, reason: 'network' });
    expect(await offline.royalty()).toEqual({ ok: false, reason: 'network' });
    expect(await offline.saveRoyalty([])).toEqual({ ok: false, reason: 'network' });
    expect(await offline.royaltySplit('1M')).toEqual({ ok: false, reason: 'network' });
  });
});
