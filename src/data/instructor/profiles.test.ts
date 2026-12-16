import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  instructorPhotoUrl,
  loadMyInstructorProfile,
  loadPublicInstructor,
  loadPublicInstructors,
  publishInstructorProfile,
  saveMyInstructorProfile,
} from './profiles';

const KEY = '11111111-1111-4111-8111-111111111111';
const PATH = `${KEY}/photo.jpg`;

function cloudWith(reply: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

describe('lectura pública de instructores', () => {
  it('arma las tarjetas con la ruta de la foto validada', async () => {
    const { cloud } = cloudWith({
      data: [
        { slug: 'ana-perez', display_name: 'Ana Pérez', tagline: 'Fisiología', photo_path: PATH },
      ],
    });
    expect(await loadPublicInstructors(cloud)).toEqual({
      ok: true,
      instructors: [
        { slug: 'ana-perez', displayName: 'Ana Pérez', tagline: 'Fisiología', photoPath: PATH },
      ],
    });
  });

  it('una ruta de foto con otra forma, como una dirección externa, es un fallo', async () => {
    const { cloud } = cloudWith({
      data: [
        {
          slug: 'ana',
          display_name: 'Ana',
          tagline: '',
          photo_path: 'https://otro.example/foto.jpg',
        },
      ],
    });
    expect(await loadPublicInstructors(cloud)).toEqual({ ok: false, reason: 'failed' });
  });

  it('un perfil que no existe es null y un error es fallo', async () => {
    expect(await loadPublicInstructor(cloudWith({}).cloud, 'nadie')).toEqual({
      ok: true,
      instructor: null,
    });
    expect(await loadPublicInstructor(cloudWith({ error: { code: 'XX' } }).cloud, 'x')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('trae la semblanza y los cursos', async () => {
    const { cloud, rpc } = cloudWith({
      data: {
        slug: 'ana',
        display_name: 'Ana',
        tagline: '',
        bio: 'Texto',
        photo_path: null,
        courses: [
          {
            subject_slug: 'fisio',
            subject_title: 'Fisiología',
            block_slug: 'b1',
            block_title: 'Bloque 1',
          },
        ],
      },
    });
    const result = await loadPublicInstructor(cloud, 'ana');
    expect(rpc).toHaveBeenCalledWith('public_instructor', { p_slug: 'ana' });
    expect(result.ok && result.instructor?.courses[0]?.blockSlug).toBe('b1');
    // La versión anterior de la función no trae la formación
    expect(result.ok && result.instructor).toMatchObject({
      discipline: null,
      license: null,
      university: null,
    });
  });

  it('trae la formación autorizada y nunca pasa una fecha de nacimiento', async () => {
    const { cloud } = cloudWith({
      data: {
        slug: 'ana',
        display_name: 'Ana',
        tagline: '',
        bio: '',
        photo_path: null,
        discipline: 'Fisiología',
        license: '12345678',
        university: 'Universidad de Prueba',
        birth_date: '1980-05-04',
        courses: [],
      },
    });
    const result = await loadPublicInstructor(cloud, 'ana');
    expect(result.ok && result.instructor).toMatchObject({
      discipline: 'Fisiología',
      license: '12345678',
      university: 'Universidad de Prueba',
    });
    expect(JSON.stringify(result)).not.toContain('1980');
  });
});

describe('instructorPhotoUrl', () => {
  const storage = (url: string) =>
    ({
      storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: url } }) }) },
    }) as unknown as Pick<SupabaseClient, 'storage'>;

  it('solo arma la dirección de una ruta con la forma esperada', () => {
    expect(instructorPhotoUrl(storage(`https://x.example/${PATH}`), PATH)).toBe(
      `https://x.example/${PATH}`,
    );
    expect(
      instructorPhotoUrl(storage('https://x.example/a'), 'https://malo.example/a.jpg'),
    ).toBeNull();
    expect(instructorPhotoUrl(storage('https://x.example/a'), null)).toBeNull();
  });

  it('descarta una dirección que no sea https', () => {
    expect(instructorPhotoUrl(storage(`javascript:alert(1)`), PATH)).toBeNull();
  });
});

describe('lo del instructor', () => {
  const file = {
    slug: 'ana',
    display_name: 'Ana',
    tagline: '',
    bio: 'Texto',
    photo_path: PATH,
    discipline: null,
    license: '12345678',
    university: null,
    birth_date: '1980-05-04',
    bio_state: 'review',
    photo_state: 'approved',
    bio_requested_at: null,
    photo_requested_at: '2026-12-10T10:00:00+00:00',
    published: true,
  };

  it('lee su ficha, cómo va cada parte y lo que le pidieron', async () => {
    const { cloud, rpc } = cloudWith({ data: file });
    expect(await loadMyInstructorProfile(cloud)).toEqual({
      ok: true,
      requests: { bio: false, photo: true },
      profile: {
        slug: 'ana',
        displayName: 'Ana',
        tagline: '',
        bio: 'Texto',
        photoPath: PATH,
        discipline: null,
        license: '12345678',
        university: null,
        extras: {},
        birthDate: '1980-05-04',
        bioState: 'review',
        photoState: 'approved',
        published: true,
      },
    });
    expect(rpc).toHaveBeenCalledWith('my_instructor_file');
  });

  it('sin perfil también sabe si le pidieron algo', async () => {
    expect(await loadMyInstructorProfile(cloudWith({}).cloud)).toEqual({
      ok: true,
      profile: null,
      requests: { bio: false, photo: false },
    });
    const asked = { ...file, slug: null, photo_path: null, photo_requested_at: null };
    const { cloud } = cloudWith({
      data: { ...asked, bio_requested_at: '2026-12-10T10:00:00+00:00' },
    });
    expect(await loadMyInstructorProfile(cloud)).toEqual({
      ok: true,
      profile: null,
      requests: { bio: true, photo: false },
    });
  });
});

describe('escritura', () => {
  const input = {
    slug: 'ana',
    displayName: 'Ana',
    tagline: '',
    bio: '',
    discipline: 'Fisiología',
    license: '12345678',
    university: '',
    birthDate: '',
  };

  it('guardar dice si lo guardado ya está autorizado', async () => {
    expect(await saveMyInstructorProfile(cloudWith({ data: 'approved' }).cloud, input)).toEqual({
      ok: true,
      approved: true,
    });
    expect(await saveMyInstructorProfile(cloudWith({ data: 'review' }).cloud, input)).toEqual({
      ok: true,
      approved: false,
    });
  });

  it('guardar manda los campos y traduce la pista del servidor', async () => {
    const { cloud, rpc } = cloudWith({
      error: { code: '22023', hint: 'slug_taken', message: 'x' },
    });
    const result = await saveMyInstructorProfile(cloud, input);
    expect(rpc).toHaveBeenCalledWith('save_my_instructor_file', {
      p_slug: 'ana',
      p_display_name: 'Ana',
      p_tagline: '',
      p_bio: '',
      p_discipline: 'Fisiología',
      p_license: '12345678',
      p_university: '',
      p_birth_date: null,
    });
    expect(result).toEqual({ ok: false, reason: 'slug_taken' });
  });

  it('publicar distingue cambio de sin cambio y pistas conocidas', async () => {
    expect(await publishInstructorProfile(cloudWith({ data: true }).cloud, KEY, true)).toEqual({
      ok: true,
      changed: true,
    });
    expect(await publishInstructorProfile(cloudWith({ data: false }).cloud, KEY, true)).toEqual({
      ok: true,
      changed: false,
    });
    expect(
      await publishInstructorProfile(
        cloudWith({ error: { code: '22023', hint: 'not_instructor' } }).cloud,
        KEY,
        true,
      ),
    ).toEqual({ ok: false, reason: 'not_instructor' });
  });
});
