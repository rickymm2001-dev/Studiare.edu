import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLessonProgressMemo } from './lessonProgress';
import {
  hasPaymentSlip,
  isAwaitingPayment,
  loadMyAccess,
  loadMyCourseLessons,
  loadMyExpiredAccess,
  loadMyOrders,
  type MyOrder,
  needsOpenedAt,
  pendingOrders,
} from './myCourses';

const U = (n: number) => {
  const d = n.toString(16);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
};

type Reply = { data?: unknown; error?: unknown; status?: number } | Error;

/** Un servidor que todavía no tiene my_lesson_progress (antes de la migración 20270121000009) */
const NO_PROGRESS_YET: Reply = { data: null, error: { code: 'PGRST202' }, status: 404 };

/** Una nube falsa. my_lesson_progress contesta aparte, y por omisión todavía no existe en el servidor */
const cloudWith = (result: Reply, progress: Reply = NO_PROGRESS_YET) => {
  const rpc = vi.fn((name: string) => {
    const reply = name === 'my_lesson_progress' ? progress : result;
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  });
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

beforeEach(() => {
  resetLessonProgressMemo();
});

const lessonRow = (over: Record<string, unknown>) => ({
  subject_id: U(1),
  subject_slug: 'anatomia',
  subject_title: 'Anatomía',
  subject_position: 1,
  block_id: U(2),
  block_slug: 'torax',
  block_title: 'Tórax',
  block_position: 1,
  lesson_id: U(3),
  lesson_title: 'Mediastino',
  lesson_description: '',
  lesson_position: 1,
  duration_seconds: 1000,
  ends_at: '2027-06-01T00:00:00+00:00',
  watched_seconds: 500,
  watched_percent: 50,
  ...over,
});

describe('loadMyAccess', () => {
  it('llama a my_access y pasa a camelCase', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        {
          scope: 'subject',
          subject_id: U(1),
          block_id: null,
          lesson_id: null,
          title: 'Anatomía',
          subject_title: 'Anatomía',
          starts_at: '2027-01-01T00:00:00+00:00',
          ends_at: '2027-06-01T00:00:00+00:00',
          source: 'purchase',
        },
      ],
      error: null,
    });
    const result = await loadMyAccess(cloud);
    expect(rpc).toHaveBeenCalledWith('my_access');
    expect(result).toEqual({
      ok: true,
      access: [
        {
          scope: 'subject',
          subjectId: U(1),
          blockId: null,
          lessonId: null,
          title: 'Anatomía',
          subjectTitle: 'Anatomía',
          startsAt: '2027-01-01T00:00:00+00:00',
          endsAt: '2027-06-01T00:00:00+00:00',
          source: 'purchase',
        },
      ],
    });
  });

  it('sin accesos da una lista vacía', async () => {
    expect(await loadMyAccess(cloudWith({ data: [], error: null }).cloud)).toEqual({
      ok: true,
      access: [],
    });
  });

  it('distingue sin sesión, otro dispositivo y fallo', async () => {
    expect(await loadMyAccess(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyAccess(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await loadMyAccess(cloudWith({ error: { code: 'XX000' } }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await loadMyAccess(cloudWith({ data: [{ scope: 'otro' }], error: null }).cloud)).toEqual(
      { ok: false, reason: 'failed' },
    );
    expect(await loadMyAccess(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('loadMyCourseLessons', () => {
  it('agrupa en materia, bloque y clases respetando el orden', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        lessonRow({}),
        lessonRow({
          lesson_id: U(4),
          lesson_title: 'Faringe',
          lesson_position: 2,
          watched_seconds: 0,
          watched_percent: null,
        }),
        lessonRow({
          block_id: U(5),
          block_slug: 'abdomen',
          block_title: 'Abdomen',
          block_position: 2,
          lesson_id: U(6),
          lesson_title: 'Hígado',
          lesson_position: 1,
          watched_percent: '12.5',
        }),
        lessonRow({
          subject_id: U(7),
          subject_slug: 'bioquimica',
          subject_title: 'Bioquímica',
          subject_position: 2,
          block_id: U(8),
          lesson_id: U(9),
          lesson_title: 'Lípidos',
        }),
      ],
      error: null,
    });
    const result = await loadMyCourseLessons(cloud);
    expect(rpc).toHaveBeenCalledWith('my_course_lessons');
    if (!result.ok) throw new Error('debía salir bien');
    const { subjects } = result.courses;
    expect(subjects.map((subject) => subject.slug)).toEqual(['anatomia', 'bioquimica']);
    expect(subjects[0]?.blocks.map((block) => block.slug)).toEqual(['torax', 'abdomen']);
    expect(subjects[0]?.blocks[0]?.lessons.map((lesson) => lesson.title)).toEqual([
      'Mediastino',
      'Faringe',
    ]);
    expect(subjects[0]?.blocks[0]?.lessons[0]).toEqual({
      id: U(3),
      title: 'Mediastino',
      description: '',
      position: 1,
      durationSeconds: 1000,
      endsAt: '2027-06-01T00:00:00+00:00',
      watchedSeconds: 500,
      watchedPercent: 50,
      seenMarked: false,
      lastWatchedAt: null,
    });
    // El servidor todavía no guarda marcas, así que no se ofrece marcar
    expect(result.courses.seenMarksAvailable).toBe(false);
    // Desconocido sigue siendo null y un decimal en texto pasa a número
    expect(subjects[0]?.blocks[0]?.lessons[1]?.watchedPercent).toBeNull();
    expect(subjects[0]?.blocks[1]?.lessons[0]?.watchedPercent).toBe(12.5);
  });

  it('sin clases da un árbol vacío', async () => {
    expect(await loadMyCourseLessons(cloudWith({ data: [], error: null }).cloud)).toEqual({
      ok: true,
      courses: { subjects: [], seenMarksAvailable: false },
    });
  });

  it('suma el avance del servidor. La marca de vista, el porcentaje que faltaba y el último aviso', async () => {
    const { cloud, rpc } = cloudWith(
      {
        data: [
          // Con duración conocida manda el porcentaje de my_course_lessons
          lessonRow({}),
          // Sin duración en el servidor my_course_lessons no sabe, y my_lesson_progress sí
          lessonRow({
            lesson_id: U(4),
            lesson_title: 'Faringe',
            lesson_position: 2,
            duration_seconds: null,
            watched_seconds: 60,
            watched_percent: null,
          }),
          // Sin nada en my_lesson_progress queda como venía
          lessonRow({
            lesson_id: U(6),
            lesson_title: 'Laringe',
            lesson_position: 3,
            watched_seconds: 0,
            watched_percent: 0,
          }),
        ],
        error: null,
      },
      {
        data: [
          {
            lesson_id: U(3),
            watched_seconds: 500,
            watched_percent: '50.0',
            seen_marked: true,
            last_watched_at: '2027-01-20T18:30:00+00:00',
          },
          {
            lesson_id: U(4),
            watched_seconds: 60,
            watched_percent: 20,
            seen_marked: false,
            last_watched_at: '2027-01-21T09:00:00+00:00',
          },
          // Una clase que ya no está entre las que el alumno tiene no se agrega
          {
            lesson_id: U(9),
            watched_seconds: 10,
            watched_percent: null,
            seen_marked: true,
            last_watched_at: null,
          },
        ],
        error: null,
      },
    );
    const result = await loadMyCourseLessons(cloud);
    expect(rpc.mock.calls.map(([name]) => name).sort()).toEqual([
      'my_course_lessons',
      'my_lesson_progress',
    ]);
    if (!result.ok) throw new Error('debía salir bien');
    expect(result.courses.seenMarksAvailable).toBe(true);
    const lessons = result.courses.subjects[0]?.blocks[0]?.lessons ?? [];
    expect(lessons.map((lesson) => lesson.id)).toEqual([U(3), U(4), U(6)]);
    expect(lessons[0]).toMatchObject({
      watchedSeconds: 500,
      watchedPercent: 50,
      seenMarked: true,
      lastWatchedAt: '2027-01-20T18:30:00+00:00',
    });
    expect(lessons[1]).toMatchObject({
      watchedSeconds: 60,
      watchedPercent: 20,
      seenMarked: false,
      lastWatchedAt: '2027-01-21T09:00:00+00:00',
    });
    expect(lessons[2]).toMatchObject({
      watchedSeconds: 0,
      watchedPercent: 0,
      seenMarked: false,
      lastWatchedAt: null,
    });
  });

  it('si el avance falla o llega con otra forma, las clases salen igual y no se ofrece marcar', async () => {
    const lessons = { data: [lessonRow({})], error: null };
    for (const progress of [
      { data: null, error: { code: '42501', message: 'otro dispositivo' } },
      { data: [{ lesson_id: 'x' }], error: null },
      new Error('red'),
    ]) {
      const result = await loadMyCourseLessons(cloudWith(lessons, progress).cloud);
      if (!result.ok) throw new Error('debía salir bien');
      expect(result.courses.seenMarksAvailable).toBe(false);
      expect(result.courses.subjects[0]?.blocks[0]?.lessons[0]).toMatchObject({
        watchedPercent: 50,
        seenMarked: false,
      });
    }
  });

  it('con un servidor sin la función nueva pregunta una sola vez y después ni lo intenta', async () => {
    const { cloud, rpc } = cloudWith({ data: [lessonRow({})], error: null });
    await loadMyCourseLessons(cloud);
    await loadMyCourseLessons(cloud);
    await loadMyCourseLessons(cloud);
    expect(rpc.mock.calls.filter(([name]) => name === 'my_lesson_progress')).toHaveLength(1);
    expect(rpc.mock.calls.filter(([name]) => name === 'my_course_lessons')).toHaveLength(3);
  });

  it('distingue sin sesión, otro dispositivo y fallo', async () => {
    expect(await loadMyCourseLessons(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyCourseLessons(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(
      await loadMyCourseLessons(
        cloudWith({ data: [lessonRow({ ends_at: 'ayer' })], error: null }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyCourseLessons(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

const orderRow = (over: Record<string, unknown>) => ({
  id: U(1),
  product_id: U(2),
  kind: 'subject',
  title: 'Anatomía',
  list_price_mxn: 1000,
  credits_applied_mxn: 0,
  charged_mxn: 1000,
  method: 'oxxo',
  status: 'pending',
  created_at: '2027-02-01T10:00:00+00:00',
  paid_at: null,
  expires_at: '2027-02-04T10:00:00+00:00',
  ...over,
});

describe('loadMyExpiredAccess', () => {
  const expiredRow = (over: Record<string, unknown> = {}) => ({
    scope: 'subject',
    subject_id: U(1),
    subject_slug: 'anatomia',
    subject_title: 'Anatomía',
    block_id: null,
    block_title: null,
    lesson_id: null,
    lesson_title: null,
    ended_at: '2026-11-01T06:00:00+00:00',
    state: 'expired',
    listed: true,
    ...over,
  });

  it('llama a my_expired_access y pasa a camelCase, con el estado y sin ningún motivo', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        expiredRow(),
        expiredRow({
          scope: 'lesson',
          block_id: U(2),
          block_title: 'Tórax',
          lesson_id: U(3),
          lesson_title: 'Mediastino',
          state: 'refunded',
          listed: false,
        }),
      ],
    });
    const result = await loadMyExpiredAccess(cloud);
    expect(rpc).toHaveBeenCalledWith('my_expired_access');
    expect(result).toEqual({
      ok: true,
      expired: [
        {
          scope: 'subject',
          subjectId: U(1),
          subjectSlug: 'anatomia',
          subjectTitle: 'Anatomía',
          blockId: null,
          blockTitle: null,
          lessonId: null,
          lessonTitle: null,
          endedAt: '2026-11-01T06:00:00+00:00',
          state: 'expired',
          listed: true,
        },
        {
          scope: 'lesson',
          subjectId: U(1),
          subjectSlug: 'anatomia',
          subjectTitle: 'Anatomía',
          blockId: U(2),
          blockTitle: 'Tórax',
          lessonId: U(3),
          lessonTitle: 'Mediastino',
          endedAt: '2026-11-01T06:00:00+00:00',
          state: 'refunded',
          listed: false,
        },
      ],
    });
  });

  it('sin renglones contesta una lista vacía', async () => {
    expect(await loadMyExpiredAccess(cloudWith({ data: null }).cloud)).toEqual({
      ok: true,
      expired: [],
    });
  });

  it('con un servidor que todavía no tiene la función contesta failed y no lanza', async () => {
    const missing = { data: null, error: { code: 'PGRST202' }, status: 404 };
    expect(await loadMyExpiredAccess(cloudWith(missing).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await loadMyExpiredAccess(cloudWith(new Error('sin red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('distingue sin sesión y otro dispositivo, y rechaza un estado o un alcance que no conoce', async () => {
    expect(await loadMyExpiredAccess(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(
      await loadMyExpiredAccess(cloudWith({ error: { code: '42501', message: 'DV' } }).cloud),
    ).toEqual({ ok: false, reason: 'device' });
    for (const bad of [{ state: 'chargeback' }, { scope: 'all_courses' }, { ended_at: 'ayer' }]) {
      expect(await loadMyExpiredAccess(cloudWith({ data: [expiredRow(bad)] }).cloud)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
  });
});

describe('loadMyOrders y pendingOrders', () => {
  it('lee las compras y deja ver las que siguen en espera', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        orderRow({}),
        orderRow({
          id: U(3),
          status: 'paid',
          paid_at: '2027-02-01T11:00:00+00:00',
          method: 'card',
        }),
        orderRow({ id: U(4), expires_at: '2027-02-01T09:00:00+00:00' }),
        orderRow({ id: U(5), expires_at: null, method: null }),
      ],
      error: null,
    });
    const result = await loadMyOrders(cloud);
    expect(rpc).toHaveBeenCalledWith('my_orders');
    if (!result.ok) throw new Error('debía salir bien');
    expect(result.orders).toHaveLength(4);
    expect(result.orders[0]).toMatchObject({
      id: U(1),
      productId: U(2),
      chargedMxn: 1000,
      status: 'pending',
      method: 'oxxo',
    });
    // La que no tiene forma de pago no espera nada. La de OXXO con la fecha pasada sigue en espera, porque en Stripe
    // la compra la cierra el aviso de pago y no esa fecha
    const pending: MyOrder[] = pendingOrders(result.orders, new Date('2027-02-02T00:00:00Z'));
    expect(pending.map((order) => order.id)).toEqual([U(1), U(4)]);
  });

  it('una compra con tarjeta que no se terminó no cuenta como pago en espera', async () => {
    const { cloud } = cloudWith({
      data: [orderRow({ id: U(6), method: 'card' }), orderRow({ id: U(7), method: 'spei' })],
      error: null,
    });
    const result = await loadMyOrders(cloud);
    if (!result.ok) throw new Error('debía salir bien');
    const pending = pendingOrders(result.orders, new Date('2027-02-02T00:00:00Z'));
    expect(pending.map((order) => order.id)).toEqual([U(7)]);
  });

  it('con Mercado Pago solo cuenta la que sacó ficha, que vence días después de abrirse', async () => {
    const { cloud } = cloudWith({
      data: [
        // La preferencia que nadie pagó vence a los 60 minutos
        orderRow({ id: U(6), method: 'mercadopago', expires_at: '2027-02-01T11:00:00+00:00' }),
        // Con ficha de OXXO o transferencia el servidor alarga el vencimiento
        orderRow({ id: U(7), method: 'mercadopago', expires_at: '2027-02-04T10:00:00+00:00' }),
        orderRow({ id: U(8), method: 'mercadopago', expires_at: null }),
      ],
      error: null,
    });
    const result = await loadMyOrders(cloud);
    if (!result.ok) throw new Error('debía salir bien');
    // A los 20 minutos de abrirla, la que no tiene ficha tampoco cuenta aunque no haya vencido
    const pending = pendingOrders(result.orders, new Date('2027-02-01T10:20:00Z'));
    expect(pending.map((order) => order.id)).toEqual([U(7)]);
  });

  it('distingue los errores y rechaza montos que no cuadran', async () => {
    expect(await loadMyOrders(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyOrders(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(
      // Cobrar más que el precio de lista no cuadra nunca. Cobrar menos sí puede, por el cupón
      await loadMyOrders(cloudWith({ data: [orderRow({ charged_mxn: 1001 })], error: null }).cloud),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyOrders(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('isAwaitingPayment y hasPaymentSlip', () => {
  const now = new Date('2027-02-01T10:20:00Z');
  const wait = (over: Partial<Parameters<typeof isAwaitingPayment>[0]>) => ({
    status: 'pending',
    method: 'oxxo',
    createdAt: '2027-02-01T10:00:00Z',
    expiresAt: '2027-02-04T10:00:00Z',
    ...over,
  });

  it('espera pago solo lo pendiente y con ficha', () => {
    expect(isAwaitingPayment(wait({}), now)).toBe(true);
    expect(isAwaitingPayment(wait({ status: 'paid' }), now)).toBe(false);
    expect(isAwaitingPayment(wait({ status: 'canceled' }), now)).toBe(false);
    expect(isAwaitingPayment(wait({ method: 'card' }), now)).toBe(false);
    expect(isAwaitingPayment(wait({ method: null }), now)).toBe(false);
  });

  it('un SPEI o un OXXO de Stripe sigue en espera aunque la fecha guardada ya haya pasado', () => {
    // La transferencia guarda el fin de la sesión, un día después de abrirla, pero su CLABE no vence
    const later = new Date('2027-02-05T10:00:00Z');
    const spei = wait({ method: 'spei', expiresAt: '2027-02-02T10:00:00Z' });
    expect(isAwaitingPayment(spei, later)).toBe(true);
    expect(isAwaitingPayment(wait({ method: 'oxxo' }), later)).toBe(true);
    // Cuando el aviso de pago la cierra deja de estar pendiente y ya no espera nada
    expect(isAwaitingPayment({ ...spei, status: 'expired' }, later)).toBe(false);
  });

  it('con Mercado Pago una ficha vencida ya no espera, porque ahí nadie cierra la compra', () => {
    const slip = wait({ method: 'mercadopago' });
    expect(isAwaitingPayment(slip, now)).toBe(true);
    expect(isAwaitingPayment(slip, new Date('2027-02-05T10:00:00Z'))).toBe(false);
  });

  it('con Mercado Pago la ficha se reconoce por un vencimiento a más de dos horas de abrir la compra', () => {
    expect(hasPaymentSlip(wait({ method: 'mercadopago' }), now)).toBe(true);
    expect(
      hasPaymentSlip(wait({ method: 'mercadopago', expiresAt: '2027-02-01T11:00:00Z' }), now),
    ).toBe(false);
    expect(
      hasPaymentSlip(wait({ method: 'mercadopago', expiresAt: '2027-02-01T12:00:00Z' }), now),
    ).toBe(false);
    expect(hasPaymentSlip(wait({ method: 'mercadopago', expiresAt: null }), now)).toBe(false);
  });

  it('sin esa fecha, solo hace falta pedirla con una de Mercado Pago pendiente a menos de dos horas', () => {
    const soon = wait({
      method: 'mercadopago',
      createdAt: null,
      expiresAt: '2027-02-01T11:00:00Z',
    });
    expect(needsOpenedAt(soon, now)).toBe(true);
    expect(needsOpenedAt({ ...soon, createdAt: '2027-01-29T10:00:00Z' }, now)).toBe(false);
    expect(needsOpenedAt({ ...soon, status: 'paid' }, now)).toBe(false);
    expect(needsOpenedAt({ ...soon, method: 'oxxo' }, now)).toBe(false);
    expect(needsOpenedAt({ ...soon, expiresAt: '2027-02-04T10:00:00Z' }, now)).toBe(false);
    expect(needsOpenedAt({ ...soon, expiresAt: '2027-02-01T09:00:00Z' }, now)).toBe(false);
  });

  it('sin la fecha en que se abrió mide el plazo desde ahora', () => {
    const open = { method: 'mercadopago', createdAt: null };
    expect(hasPaymentSlip({ ...open, expiresAt: '2027-02-01T11:00:00Z' }, now)).toBe(false);
    expect(hasPaymentSlip({ ...open, expiresAt: '2027-02-04T10:00:00Z' }, now)).toBe(true);
  });
});
