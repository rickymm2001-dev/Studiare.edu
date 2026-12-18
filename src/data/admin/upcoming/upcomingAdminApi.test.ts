import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createUpcomingAdminApi } from './api';
import type { UpcomingSurveyInput } from './types';
import {
  create,
  list,
  notifyOpen,
  openPreview,
  remove,
  setActive,
  update,
} from './upcomingAdminApi';

const ID = '11111111-1111-4111-8111-111111111111';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

const row = {
  id: ID,
  slug: 'curso-de-prueba',
  title: 'Curso de prueba',
  blurb: 'Solo para la prueba.',
  terms: '',
  active: false,
  coupon_code: 'PRUEBA15',
  discount_pct: 15,
  discount_days: 14,
  code_limit: 50,
  codes_sent: 2,
  registered: 3,
  interests: { thesis: 2, other: 1 },
  stages: { none: 2, internship: 1 },
  created_at: '2027-01-12T10:00:00+00:00',
};

const input: UpcomingSurveyInput = {
  title: 'Curso de prueba',
  blurb: 'Solo para la prueba.',
  terms: '',
  couponCode: 'PRUEBA15',
  discountPct: 15,
  discountDays: 14,
  codeLimit: null,
};

describe('la lista', () => {
  it('trae cada curso con sus conteos, y null sigue siendo sin tope y sin código', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [row, { ...row, coupon_code: null, code_limit: null }],
    });
    const result = await list(cloud);
    expect(rpc).toHaveBeenCalledWith('admin_list_upcoming', undefined);
    expect(result).toMatchObject({
      ok: true,
      value: [
        {
          id: ID,
          active: false,
          couponCode: 'PRUEBA15',
          codeLimit: 50,
          registered: 3,
          interests: { thesis: 2, other: 1 },
          stages: { none: 2, internship: 1 },
        },
        { couponCode: null, codeLimit: null },
      ],
    });
  });

  it('una respuesta con otra forma no pasa por buena', async () => {
    const broken = rpcCloud({ data: [{ ...row, interests: null }] });
    expect(await list(broken.cloud)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('las escrituras', () => {
  it('crear y editar mandan todos los campos con los nombres de la base', async () => {
    const wire = {
      p_title: 'Curso de prueba',
      p_blurb: 'Solo para la prueba.',
      p_terms: '',
      p_coupon_code: 'PRUEBA15',
      p_discount_pct: 15,
      p_discount_days: 14,
      p_code_limit: null,
    };
    const made = rpcCloud({ data: ID });
    expect(await create(made.cloud, input)).toEqual({ ok: true, value: ID });
    expect(made.rpc).toHaveBeenCalledWith('admin_create_upcoming', wire);
    const saved = rpcCloud({ data: true });
    expect(await update(saved.cloud, ID, input)).toEqual({ ok: true, value: true });
    expect(saved.rpc).toHaveBeenCalledWith('admin_update_upcoming', { p_id: ID, ...wire });
  });

  it('repetir un clic también es que quedó como se pidió', async () => {
    const off = rpcCloud({ data: false });
    expect(await setActive(off.cloud, ID, false)).toEqual({ ok: true, value: true });
    expect(off.rpc).toHaveBeenCalledWith('admin_set_upcoming_active', {
      p_id: ID,
      p_active: false,
    });
    const gone = rpcCloud({ data: false });
    expect(await remove(gone.cloud, ID)).toEqual({ ok: true, value: true });
    expect(gone.rpc).toHaveBeenCalledWith('admin_remove_upcoming', { p_id: ID });
  });

  it('una respuesta vacía no pasa por un guardado', async () => {
    expect(await update(rpcCloud({}).cloud, ID, input)).toEqual({ ok: false, reason: 'unknown' });
    expect(await create(rpcCloud({ data: 'x' }).cloud, input)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });
});

describe('el aviso de que el curso ya abrió', () => {
  const preview = {
    total: 5,
    already: 1,
    pending: 3,
    with_code: 2,
    opted_out: 1,
    coupon_code: 'PRUEBA15',
    coupon_ready: true,
    delivery: 'on',
    suggested: 'curso-de-prueba',
    subjects: [{ slug: 'curso-de-prueba', title: 'Curso de prueba' }],
  };

  it('la lectura previa trae solo conteos, el cupón, el estado del envío y los cursos publicados', async () => {
    const { cloud, rpc } = rpcCloud({ data: preview });
    expect(await openPreview(cloud, ID)).toEqual({
      ok: true,
      value: {
        total: 5,
        already: 1,
        pending: 3,
        withCode: 2,
        optedOut: 1,
        couponCode: 'PRUEBA15',
        couponReady: true,
        delivery: 'on',
        suggested: 'curso-de-prueba',
        subjects: [{ slug: 'curso-de-prueba', title: 'Curso de prueba' }],
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_upcoming_open_preview', { p_upcoming: ID });
  });

  it('una lectura previa con otra forma no pasa por buena', async () => {
    for (const data of [null, { ...preview, pending: -1 }, { ...preview, delivery: 'maybe' }]) {
      expect(await openPreview(rpcCloud({ data }).cloud, ID)).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });

  it('avisar manda el curso próximo y el curso que abrió, y dice cuántos encoló', async () => {
    const { cloud, rpc } = rpcCloud({ data: { ok: true, queued: 3, with_code: 2 } });
    expect(await notifyOpen(cloud, ID, 'curso-de-prueba')).toEqual({
      ok: true,
      value: { sent: true, queued: 3, withCode: 2 },
    });
    expect(rpc).toHaveBeenCalledWith('admin_notify_upcoming_open', {
      p_upcoming: ID,
      p_subject_slug: 'curso-de-prueba',
    });
  });

  it.each(['subject_not_published', 'delivery_off', 'coupon_missing'] as const)(
    'si la base se niega por %s, lo dice y no pasa por enviado',
    async (reason) => {
      const { cloud } = rpcCloud({ data: { ok: false, reason } });
      expect(await notifyOpen(cloud, ID, 'x')).toEqual({
        ok: true,
        value: { sent: false, reason },
      });
    },
  );

  it('una respuesta que no se entiende no pasa por un envío', async () => {
    for (const data of [true, { ok: true }, { ok: false, reason: 'otra' }]) {
      expect(await notifyOpen(rpcCloud({ data }).cloud, ID, 'x')).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });
});

describe('las fallas', () => {
  it.each([
    [{ code: '42501' }, { ok: false, reason: 'not_admin' }],
    [{ code: '28000' }, { ok: false, reason: 'no_session' }],
    [
      { code: '22023', message: 'Escribe el título, hasta 120 caracteres' },
      { ok: false, reason: 'invalid', message: 'Escribe el título, hasta 120 caracteres' },
    ],
    [{ code: '22023' }, { ok: false, reason: 'invalid' }],
    [{ code: '23514' }, { ok: false, reason: 'unknown' }],
    [{ message: 'Failed to fetch' }, { ok: false, reason: 'network' }],
  ])('%j', async (error, expected) => {
    expect(await create(rpcCloud({ error }).cloud, input)).toEqual(expected);
  });

  it('sin red o sin la nube configurada regresa network y no lanza', async () => {
    const broken = {
      rpc: vi.fn().mockRejectedValue(new Error('x')),
    } as unknown as CourseAdminCloud;
    expect(await list(broken)).toEqual({ ok: false, reason: 'network' });
    const offline = createUpcomingAdminApi(() => Promise.resolve(null));
    for (const result of [
      await offline.list(),
      await offline.create(input),
      await offline.update(ID, input),
      await offline.setActive(ID, true),
      await offline.remove(ID),
      await offline.openPreview(ID),
      await offline.notifyOpen(ID, 'anatomia'),
    ]) {
      expect(result).toEqual({ ok: false, reason: 'network' });
    }
  });
});
