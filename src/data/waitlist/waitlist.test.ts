import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyJoinError,
  joinWaitlist,
  loadUpcomingCourses,
  type WaitlistInput,
} from './waitlist';

function cloudWith(reply: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

const row = (patch: object = {}) => ({
  slug: 'investigacion',
  title: 'Investigación',
  blurb: 'Metodología.',
  discount_pct: 20,
  discount_days: 14,
  terms: 'Condiciones de prueba.',
  ...patch,
});

const input = (patch: Partial<WaitlistInput> = {}): WaitlistInput => ({
  name: 'Ana Pérez',
  email: 'ana@ejemplo.mx',
  interest: 'thesis',
  interestOther: '',
  stage: 'clinical',
  semester: null,
  university: '',
  specialty: null,
  specialtyOther: '',
  consent: true,
  privacyVersion: '2026-10-22b',
  referralCode: null,
  ...patch,
});

describe('loadUpcomingCourses', () => {
  it('lee la oferta del servidor, sin escribir ningún número aquí', async () => {
    const { cloud, rpc } = cloudWith({ data: [row({ discount_pct: 35, discount_days: 7 })] });
    const result = await loadUpcomingCourses(cloud);
    expect(rpc).toHaveBeenCalledWith('public_upcoming_courses');
    expect(result).toEqual({
      ok: true,
      courses: [
        {
          slug: 'investigacion',
          title: 'Investigación',
          blurb: 'Metodología.',
          discountPct: 35,
          discountDays: 7,
          terms: 'Condiciones de prueba.',
        },
      ],
    });
  });

  it('con la bandera apagada el servidor no devuelve renglones y no hay cursos próximos', async () => {
    expect(await loadUpcomingCourses(cloudWith({ data: [] }).cloud)).toEqual({
      ok: true,
      courses: [],
    });
    expect(await loadUpcomingCourses(cloudWith({ data: null }).cloud)).toEqual({
      ok: true,
      courses: [],
    });
  });

  it('un error, una forma rara o una excepción son un fallo sin lanzar', async () => {
    expect(await loadUpcomingCourses(cloudWith({ error: { code: 'XX000' } }).cloud)).toEqual({
      ok: false,
    });
    expect(
      await loadUpcomingCourses(cloudWith({ data: [row({ discount_pct: 120 })] }).cloud),
    ).toEqual({ ok: false });
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as SupabaseClient;
    expect(await loadUpcomingCourses(cloud)).toEqual({ ok: false });
  });
});

describe('joinWaitlist', () => {
  it('manda los trece parámetros de la función y el texto de Otro solo con ese interés', async () => {
    const { cloud, rpc } = cloudWith({ data: { ok: true } });
    expect(await joinWaitlist(cloud, 'investigacion', input({ referralCode: 'abc123' }))).toEqual({
      ok: true,
    });
    expect(rpc).toHaveBeenCalledWith('join_course_waitlist', {
      p_slug: 'investigacion',
      p_name: 'Ana Pérez',
      p_email: 'ana@ejemplo.mx',
      p_interest: 'thesis',
      p_interest_other: null,
      p_stage: 'clinical',
      p_consent: true,
      p_privacy_version: '2026-10-22b',
      p_referral_code: 'abc123',
      p_semester: null,
      p_university: null,
      p_specialty: null,
      p_specialty_other: null,
    });
    await joinWaitlist(
      cloud,
      'investigacion',
      input({ interest: 'other', interestOther: ' Un congreso ' }),
    );
    expect(rpc).toHaveBeenLastCalledWith(
      'join_course_waitlist',
      expect.objectContaining({ p_interest: 'other', p_interest_other: ' Un congreso ' }),
    );
    await joinWaitlist(cloud, 'investigacion', input({ interestOther: 'no va' }));
    expect(rpc).toHaveBeenLastCalledWith(
      'join_course_waitlist',
      expect.objectContaining({ p_interest_other: null }),
    );
  });

  it('manda semestre, universidad y especialidad, y el texto de Otra solo con esa especialidad', async () => {
    const { cloud, rpc } = cloudWith({ data: { ok: true } });
    await joinWaitlist(
      cloud,
      'investigacion',
      input({ semester: 4, university: 'UADY', specialty: 'other', specialtyOther: 'Genética' }),
    );
    expect(rpc).toHaveBeenLastCalledWith(
      'join_course_waitlist',
      expect.objectContaining({
        p_semester: 4,
        p_university: 'UADY',
        p_specialty: 'other',
        p_specialty_other: 'Genética',
      }),
    );
    await joinWaitlist(
      cloud,
      'investigacion',
      input({ university: '   ', specialty: 'pediatrics', specialtyOther: 'no va' }),
    );
    expect(rpc).toHaveBeenLastCalledWith(
      'join_course_waitlist',
      expect.objectContaining({
        p_university: null,
        p_specialty: 'pediatrics',
        p_specialty_other: null,
      }),
    );
  });

  it.each([
    [{ code: '54000' }, 'rate_limited'],
    [{ code: 'P0002' }, 'unavailable'],
    [{ code: '22023', message: 'Escribe un correo válido' }, 'invalid'],
    [{ code: '' }, 'network'],
    [{ message: 'Failed to fetch' }, 'network'],
    [{ code: 'XX000' }, 'failed'],
  ])('traduce el error %j como %s', async (error, reason) => {
    expect(await joinWaitlist(cloudWith({ error }).cloud, 'investigacion', input())).toEqual({
      ok: false,
      reason,
    });
  });

  it('una respuesta que no es {ok: true} o una excepción son un fallo', async () => {
    expect(
      await joinWaitlist(cloudWith({ data: { ok: false } }).cloud, 'investigacion', input()),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as SupabaseClient;
    expect(await joinWaitlist(cloud, 'investigacion', input())).toEqual({
      ok: false,
      reason: 'network',
    });
  });

  it('classifyJoinError no se cae con basura', () => {
    expect(classifyJoinError(null)).toBe('failed');
    expect(classifyJoinError('x')).toBe('failed');
    expect(classifyJoinError({ status: 429 })).toBe('rate_limited');
  });
});
