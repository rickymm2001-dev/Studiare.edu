import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createInstructorFileApi } from './instructorFileApi';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const PATH = '11111111-1111-4111-8111-111111111111/photo.jpg';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';

interface Reply {
  data?: unknown;
  error?: unknown;
}

function apiWith(replies: Record<string, Reply>, uploadError: unknown = null) {
  const rpc = vi.fn((name: string) =>
    Promise.resolve({
      data: replies[name]?.data ?? null,
      error: replies[name]?.error ?? null,
    }),
  );
  const upload = vi.fn().mockResolvedValue({ data: {}, error: uploadError });
  const from = vi.fn(() => ({
    upload,
    getPublicUrl: (path: string) => ({
      data: { publicUrl: `https://nube.test/instructor-photos/${path}` },
    }),
  }));
  const cloud = { rpc, storage: { from } } as unknown as SupabaseClient;
  return { rpc, upload, from, api: createInstructorFileApi(() => Promise.resolve(cloud)) };
}

const file = {
  user_id: USER,
  slug: 'ana-de-prueba',
  display_name: 'Ana de Prueba',
  tagline: 'Fisióloga',
  bio: 'Semblanza de prueba',
  photo_path: PATH,
  discipline: 'Fisiología',
  license: '12345678',
  university: 'Universidad de Prueba',
  birth_date: '1980-05-04',
  courses: ['Fisiología de prueba'],
  member_since: '2026-11-01T10:00:00+00:00',
  bio_state: 'review',
  photo_state: 'approved',
  bio_requested_at: '2026-12-10T10:00:00+00:00',
  photo_requested_at: null,
  published: true,
};

describe('ficha del instructor', () => {
  it('lee la ficha con la dirección pública de la foto', async () => {
    const { api, rpc } = apiWith({ admin_instructor_file: { data: file } });
    const result = await api.read(USER);
    expect(rpc).toHaveBeenCalledWith('admin_instructor_file', { p_user: USER });
    expect(result).toEqual({
      ok: true,
      value: {
        userId: USER,
        slug: 'ana-de-prueba',
        displayName: 'Ana de Prueba',
        tagline: 'Fisióloga',
        bio: 'Semblanza de prueba',
        photoUrl: `https://nube.test/instructor-photos/${PATH}`,
        discipline: 'Fisiología',
        license: '12345678',
        university: 'Universidad de Prueba',
        extras: {},
        birthDate: '1980-05-04',
        courses: ['Fisiología de prueba'],
        memberSince: '2026-11-01T10:00:00+00:00',
        bioState: 'review',
        photoState: 'approved',
        bioRequestedAt: '2026-12-10T10:00:00+00:00',
        photoRequestedAt: null,
        published: true,
      },
    });
  });

  it('sin perfil es null, y una ficha con otra forma es una falla', async () => {
    expect(await apiWith({}).api.read(USER)).toEqual({ ok: true, value: null });
    const strange = { ...file, photo_path: 'https://otro.example/foto.jpg' };
    expect(await apiWith({ admin_instructor_file: { data: strange } }).api.read(USER)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('guarda los datos y trae el texto de la base si algo no pasa', async () => {
    const input = {
      displayName: 'Ana de Prueba',
      tagline: '',
      bio: '',
      discipline: 'Fisiología',
      license: 'abc',
      university: '',
      birthDate: '',
    };
    const { api, rpc } = apiWith({
      admin_save_instructor_file: {
        error: { code: '22023', message: 'La cédula lleva de 5 a 10 números', hint: 'x' },
      },
    });
    expect(await api.save(USER, input)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'La cédula lleva de 5 a 10 números',
    });
    expect(rpc).toHaveBeenCalledWith('admin_save_instructor_file', {
      p_user: USER,
      p_display_name: 'Ana de Prueba',
      p_tagline: '',
      p_bio: '',
      p_discipline: 'Fisiología',
      p_license: 'abc',
      p_university: '',
      p_birth_date: null,
    });
  });

  it('los seis datos del perfil van en su función, limpios, solo si vienen', async () => {
    const input = {
      displayName: 'Ana de Prueba',
      tagline: '',
      bio: '',
      discipline: '',
      license: '',
      university: '',
      birthDate: '',
    };
    const { api, rpc } = apiWith({
      admin_save_instructor_file: { data: 'approved' },
      admin_save_instructor_extras: { data: 'approved' },
    });
    expect(await api.save(USER, input)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(
      await api.save(USER, { ...input, extras: { education: ' UNAM ', teaching: '' } }),
    ).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenLastCalledWith('admin_save_instructor_extras', {
      p_user: USER,
      p_extras: { education: 'UNAM' },
    });
  });

  it('sube la foto a la ruta que da la base y la marca', async () => {
    const { api, rpc, upload, from } = apiWith({
      admin_begin_instructor_photo: { data: PATH },
      admin_set_instructor_photo: { data: 'approved' },
    });
    expect(await api.savePhoto(USER, JPEG)).toEqual({ ok: true, value: true });
    expect(from).toHaveBeenCalledWith('instructor-photos');
    expect(upload).toHaveBeenCalledWith(PATH, expect.any(Blob), {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(rpc).toHaveBeenLastCalledWith('admin_set_instructor_photo', {
      p_user: USER,
      p_present: true,
    });
  });

  it('no sube a una ruta extraña, ni marca una foto que no subió, ni acepta otra cosa', async () => {
    const odd = apiWith({ admin_begin_instructor_photo: { data: 'otra/ruta.jpg' } });
    expect(await odd.api.savePhoto(USER, JPEG)).toEqual({ ok: false, reason: 'unknown' });
    expect(odd.upload).not.toHaveBeenCalled();
    const broken = apiWith({ admin_begin_instructor_photo: { data: PATH } }, { message: 'no' });
    expect(await broken.api.savePhoto(USER, JPEG)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(broken.rpc).toHaveBeenCalledTimes(1);
    const text = apiWith({});
    expect(await text.api.savePhoto(USER, 'hola')).toMatchObject({ ok: false, reason: 'invalid' });
    const heavy = `data:image/jpeg;base64,${'A'.repeat(600_000)}`;
    expect(await text.api.savePhoto(USER, heavy)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(text.rpc).not.toHaveBeenCalled();
  });

  it('autoriza, pide y publica, aunque la base conteste que no cambió nada', async () => {
    const { api, rpc } = apiWith({
      admin_review_instructor_part: { data: false },
      admin_request_instructor_part: { data: false },
      admin_publish_instructor_profile: { data: true },
    });
    expect(await api.review(USER, 'bio', 'approved')).toEqual({ ok: true, value: true });
    expect(await api.request(USER, 'photo')).toEqual({ ok: true, value: true });
    expect(await api.publish(USER, false)).toEqual({ ok: true, value: true });
    expect(rpc.mock.calls).toEqual([
      ['admin_review_instructor_part', { p_user: USER, p_part: 'bio', p_state: 'approved' }],
      ['admin_request_instructor_part', { p_user: USER, p_part: 'photo' }],
      ['admin_publish_instructor_profile', { p_user: USER, p_publish: false }],
    ]);
  });

  it('traduce las fallas', async () => {
    const denied = apiWith({ admin_instructor_file: { error: { code: '42501' } } });
    expect(await denied.api.read(USER)).toEqual({ ok: false, reason: 'not_admin' });
    const off = createInstructorFileApi(() => Promise.resolve(null));
    expect(await off.read(USER)).toEqual({ ok: false, reason: 'network' });
  });
});
