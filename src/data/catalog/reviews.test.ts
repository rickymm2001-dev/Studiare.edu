import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadBookingLinks, loadMyReview, loadPublicReviews, saveReview } from './reviews';

const SUBJECT = '11111111-1111-4111-8111-111111111111';
const AT = '2027-01-10T12:00:00.000Z';

function cloudWith(reply: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

const row = (patch: object = {}) => ({
  rating: 4,
  body: 'Muy clara',
  created_at: AT,
  updated_at: AT,
  display_name: 'Ana',
  average_rating: '4.50',
  review_count: 2,
  ...patch,
});

describe('loadPublicReviews', () => {
  it('arma el promedio y el conteo con el primer renglón y pide la materia con su tope', async () => {
    const { cloud, rpc } = cloudWith({ data: [row(), row({ rating: 5, display_name: 'Alumno' })] });
    const result = await loadPublicReviews(cloud, SUBJECT);
    expect(rpc).toHaveBeenCalledWith('public_reviews', {
      p_subject: SUBJECT,
      p_limit: 20,
      p_offset: 0,
    });
    expect(result).toMatchObject({ ok: true, reviews: { average: 4.5, count: 2 } });
    expect(result.ok && result.reviews?.reviews.map((r) => r.displayName)).toEqual([
      'Ana',
      'Alumno',
    ]);
  });

  it('sin renglones no hay reseñas', async () => {
    const { cloud } = cloudWith({ data: [] });
    expect(await loadPublicReviews(cloud, SUBJECT)).toEqual({ ok: true, reviews: null });
  });

  it('un error, una forma rara o una excepción son un fallo', async () => {
    expect(await loadPublicReviews(cloudWith({ error: { code: 'XX000' } }).cloud, SUBJECT)).toEqual(
      {
        ok: false,
        reason: 'failed',
      },
    );
    expect(
      await loadPublicReviews(cloudWith({ data: [row({ rating: 9 })] }).cloud, SUBJECT),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as SupabaseClient;
    expect(await loadPublicReviews(cloud, SUBJECT)).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('loadMyReview', () => {
  it('lee si puede reseñar y lo que ya escribió', async () => {
    const { cloud } = cloudWith({ data: [{ can_review: true, rating: 3, body: 'Regular' }] });
    expect(await loadMyReview(cloud, SUBJECT)).toEqual({
      ok: true,
      review: { canReview: true, rating: 3, body: 'Regular' },
    });
  });

  it('sin reseña previa trae calificación nula y texto vacío', async () => {
    const { cloud } = cloudWith({ data: [{ can_review: false, rating: null, body: null }] });
    expect(await loadMyReview(cloud, SUBJECT)).toEqual({
      ok: true,
      review: { canReview: false, rating: null, body: '' },
    });
  });

  it('traduce sin sesión y otro dispositivo', async () => {
    expect(await loadMyReview(cloudWith({ error: { code: '28000' } }).cloud, SUBJECT)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(
      await loadMyReview(cloudWith({ error: { code: '42501', message: 'x' } }).cloud, SUBJECT),
    ).toEqual({
      ok: false,
      reason: 'device',
    });
  });
});

describe('saveReview', () => {
  it('manda materia, calificación y texto', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await saveReview(cloud, SUBJECT, 5, 'Excelente')).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('save_review', {
      p_subject: SUBJECT,
      p_rating: 5,
      p_body: 'Excelente',
    });
  });

  it.each(['no_access', 'invalid_rating', 'invalid_text'])('lee el hint %s', async (hint) => {
    const { cloud } = cloudWith({
      error: { code: hint === 'no_access' ? '42501' : '22023', hint },
    });
    expect(await saveReview(cloud, SUBJECT, 5, '')).toEqual({ ok: false, reason: hint });
  });

  it('un 42501 sin hint es otro dispositivo y sin código es un fallo', async () => {
    expect(
      await saveReview(cloudWith({ error: { code: '42501', message: 'x' } }).cloud, SUBJECT, 5, ''),
    ).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await saveReview(cloudWith({ error: {} }).cloud, SUBJECT, 5, '')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('loadBookingLinks', () => {
  const link = (patch: object = {}) => ({
    subject_id: SUBJECT,
    subject_title: 'Materia de prueba',
    instructor_name: 'Profesora de prueba',
    booking_url: 'https://citas.ejemplo.mx/yo',
    ...patch,
  });

  it('devuelve los enlaces de la base', async () => {
    const { cloud, rpc } = cloudWith({ data: [link()] });
    expect(await loadBookingLinks(cloud)).toEqual({
      ok: true,
      links: [
        {
          subjectId: SUBJECT,
          subjectTitle: 'Materia de prueba',
          instructorName: 'Profesora de prueba',
          url: 'https://citas.ejemplo.mx/yo',
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('my_booking_links');
  });

  it.each([
    'http://citas.ejemplo.mx',
    'javascript:alert(1)',
    'https://citas.ejemplo.mx/a b',
    'citas.mx',
  ])('una dirección que no es https (%s) descarta solo esa fila', async (url) => {
    const { cloud } = cloudWith({ data: [link({ booking_url: url })] });
    expect(await loadBookingLinks(cloud)).toEqual({ ok: true, links: [] });
  });

  it('una dirección rara no tira los botones de las demás materias', async () => {
    const other = '99999999-9999-4999-8999-999999999999';
    const { cloud } = cloudWith({
      data: [
        link({ booking_url: 'javascript:alert(1)' }),
        link({ subject_id: other, booking_url: 'HTTPS://Citas.Ejemplo.mx/yo' }),
        { nada: 1 },
      ],
    });
    const result = await loadBookingLinks(cloud);
    expect(result.ok && result.links.map((l) => l.subjectId)).toEqual([other]);
  });

  it('una respuesta que no es una lista es un fallo', async () => {
    expect(await loadBookingLinks(cloudWith({ data: { x: 1 } }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('sin sesión o desde otro dispositivo lo dice', async () => {
    expect(await loadBookingLinks(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
  });
});
