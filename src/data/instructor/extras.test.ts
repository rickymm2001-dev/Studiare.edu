import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { cleanExtras, ExtrasSchema, sameExtras } from './extras';
import { loadPublicInstructor, saveMyInstructorProfile } from './profiles';

const input = {
  slug: 'ana',
  displayName: 'Ana',
  tagline: '',
  bio: '',
  discipline: '',
  license: '',
  university: '',
  birthDate: '',
};

describe('los seis datos del perfil del instructor', () => {
  it('lee solo las llaves conocidas con texto, y sin la llave da vacío', () => {
    expect(ExtrasSchema.parse(undefined)).toEqual({});
    expect(ExtrasSchema.parse(null)).toEqual({});
    expect(ExtrasSchema.parse(['x'])).toEqual({});
    expect(
      ExtrasSchema.parse({ education: 'UNAM', specialty: 5, motivation: '  ', correo: 'x@x.mx' }),
    ).toEqual({ education: 'UNAM' });
  });

  it('limpia los espacios y quita los vacíos antes de guardar', () => {
    expect(cleanExtras({ education: '  Medicina,   UNAM ', teaching: ' ' })).toEqual({
      education: 'Medicina, UNAM',
    });
    expect(sameExtras({ education: 'UNAM ' }, { education: 'UNAM', teaching: '' })).toBe(true);
    expect(sameExtras({ education: 'UNAM' }, { education: 'IPN' })).toBe(false);
  });

  it('el perfil público de una base sin la migración llega con los datos vacíos', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        slug: 'ana',
        display_name: 'Ana',
        tagline: '',
        bio: '',
        photo_path: null,
        courses: [],
      },
      error: null,
    });
    const result = await loadPublicInstructor({ rpc } as unknown as SupabaseClient, 'ana');
    expect(result).toMatchObject({ ok: true, instructor: { extras: {} } });
  });

  it('guardar sin los datos no llama su función, y con ellos dice cómo quedó la semblanza', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'approved', error: null });
    const cloud = { rpc } as unknown as SupabaseClient;
    expect(await saveMyInstructorProfile(cloud, input)).toEqual({ ok: true, approved: true });
    expect(rpc).toHaveBeenCalledTimes(1);

    rpc.mockResolvedValueOnce({ data: 'approved', error: null });
    rpc.mockResolvedValueOnce({ data: 'review', error: null });
    const result = await saveMyInstructorProfile(cloud, {
      ...input,
      extras: { education: ' UNAM ', motivation: '' },
    });
    expect(rpc).toHaveBeenLastCalledWith('save_my_instructor_extras', {
      p_extras: { education: 'UNAM' },
    });
    expect(result).toEqual({ ok: true, approved: false });
  });

  it('un dato que la base rechaza se dice con su pista', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: 'review', error: null })
      .mockResolvedValueOnce({ data: null, error: { code: '22023', hint: 'invalid_extras' } });
    const result = await saveMyInstructorProfile({ rpc } as unknown as SupabaseClient, {
      ...input,
      extras: { education: 'U' },
    });
    expect(result).toEqual({ ok: false, reason: 'invalid_extras' });
  });
});
