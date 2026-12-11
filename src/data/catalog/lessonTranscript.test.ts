import { describe, expect, it, vi } from 'vitest';
import { loadLessonTranscript, type TranscriptCloud } from './lessonTranscript';

const cloudWith = (reply: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error: null, ...reply }));
  return { cloud: { rpc } as unknown as TranscriptCloud, rpc };
};

const LESSON = '11111111-1111-4111-8111-111111111111';

describe('transcripción del alumno', () => {
  it('pide la parte y devuelve las frases con su id y el aviso de corrección', async () => {
    const { cloud, rpc } = cloudWith({
      data: {
        ok: true,
        part: 2,
        corrected: false,
        updated_at: '2026-12-10T12:00:00+00:00',
        segments: [
          { start: 0, end: 2.5, text: 'Frase de prueba uno' },
          { start: 3, end: 2, text: 'Frase de prueba dos' },
        ],
      },
    });
    const result = await loadLessonTranscript(cloud, LESSON, 2);
    expect(rpc).toHaveBeenCalledWith('lesson_transcript', { p_lesson: LESSON, p_part: 2 });
    expect(result).toEqual({
      ok: true,
      corrected: false,
      segments: [
        { id: '2-0', start: 0, end: 2.5, text: 'Frase de prueba uno' },
        // Un fin antes del inicio se corrige al inicio
        { id: '2-1', start: 3, end: 3, text: 'Frase de prueba dos' },
      ],
    });
  });

  it.each(['none', 'no_access', 'device'] as const)(
    'pasa la razón %s del servidor',
    async (reason) => {
      const { cloud } = cloudWith({ data: { ok: false, reason } });
      expect(await loadLessonTranscript(cloud, LESSON, 1)).toEqual({ ok: false, reason });
    },
  );

  it('sin la función en el servidor es como si no hubiera transcripción', async () => {
    for (const error of [{ code: 'PGRST202' }, { code: '42883' }, { status: 404, message: 'x' }]) {
      const { cloud } = cloudWith({ error });
      expect(await loadLessonTranscript(cloud, LESSON, 1)).toEqual({ ok: false, reason: 'none' });
    }
  });

  it('otro dispositivo es device y lo demás es un fallo con reintento', async () => {
    expect(
      await loadLessonTranscript(
        cloudWith({ error: { code: '42501', message: 'no' } }).cloud,
        LESSON,
        1,
      ),
    ).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(
      await loadLessonTranscript(cloudWith({ error: { code: '28000' } }).cloud, LESSON, 1),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(
      await loadLessonTranscript(cloudWith({ error: { code: 'XX000' } }).cloud, LESSON, 1),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('una respuesta que no cumple el esquema es un fallo y nada lanza', async () => {
    const bad = [
      { ok: true, corrected: true, segments: [{ start: 0, end: 1, text: '' }] },
      { ok: true, corrected: true, segments: [{ start: -1, end: 1, text: 'x' }] },
      { ok: true, corrected: true, segments: [{ start: 0, end: 1, text: 'x'.repeat(501) }] },
      { ok: false, reason: 'otra' },
      'texto',
    ];
    for (const data of bad) {
      expect(await loadLessonTranscript(cloudWith({ data }).cloud, LESSON, 1)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    const rpc = vi.fn(() => Promise.reject(new Error('red')));
    expect(await loadLessonTranscript({ rpc } as unknown as TranscriptCloud, LESSON, 1)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
