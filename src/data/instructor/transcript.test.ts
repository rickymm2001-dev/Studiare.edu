import { describe, expect, it, vi } from 'vitest';
import {
  createTranscriptEditorApi,
  getLessonTranscript,
  publishLessonTranscript,
  saveLessonTranscript,
  type TranscriptEditorCloud,
} from './transcript';

const cloudWith = (reply: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error: null, ...reply }));
  return { cloud: { rpc } as unknown as TranscriptEditorCloud, rpc };
};

const LESSON = '22222222-2222-4222-8222-222222222222';
const state = {
  lesson_id: LESSON,
  part: 1,
  source: 'upload',
  corrected: false,
  published: false,
  published_at: null,
  updated_at: '2026-12-10T12:00:00.123456+00:00',
};

describe('transcripción del instructor', () => {
  it('lee la parte con sus frases, o null si no tiene', async () => {
    const { cloud, rpc } = cloudWith({
      data: { ...state, segments: [{ start: 1, end: 2, text: 'Frase de relleno' }] },
    });
    const result = await getLessonTranscript(cloud, LESSON, 1);
    expect(rpc).toHaveBeenCalledWith('instructor_lesson_transcript', {
      p_lesson: LESSON,
      p_part: 1,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        source: 'upload',
        corrected: false,
        published: false,
        publishedAt: null,
        updatedAt: state.updated_at,
        // Una base sin 20270209000002 no manda video_changed
        videoChanged: false,
        cues: [{ start: 1, end: 2, text: 'Frase de relleno' }],
      },
    });
    expect(await getLessonTranscript(cloudWith({ data: null }).cloud, LESSON, 1)).toEqual({
      ok: true,
      value: null,
    });
  });

  it('lee el aviso de que el video de la parte cambió, y guardar lo devuelve quitado', async () => {
    const changed = await getLessonTranscript(
      cloudWith({
        data: {
          ...state,
          video_changed: true,
          segments: [{ start: 1, end: 2, text: 'Frase de relleno' }],
        },
      }).cloud,
      LESSON,
      1,
    );
    expect(changed.ok && changed.value?.videoChanged).toBe(true);
    const saved = await saveLessonTranscript(
      cloudWith({ data: { ...state, segment_count: 1, corrected: true, video_changed: false } })
        .cloud,
      LESSON,
      1,
      [{ start: 1, end: 2, text: 'Frase de relleno' }],
      'edit',
    );
    expect(saved).toEqual({
      ok: true,
      value: {
        source: 'upload',
        corrected: true,
        published: false,
        publishedAt: null,
        updatedAt: state.updated_at,
        videoChanged: false,
      },
    });
    // Un valor que no es sí o no es una respuesta que no se entiende
    expect(
      await getLessonTranscript(
        cloudWith({ data: { ...state, video_changed: 'sí', segments: [] } }).cloud,
        LESSON,
        1,
      ),
    ).toEqual({ ok: false, reason: 'unknown' });
  });

  it('guarda las frases limpias, con su origen', async () => {
    const { cloud, rpc } = cloudWith({ data: { ...state, segment_count: 1 } });
    const result = await saveLessonTranscript(
      cloud,
      LESSON,
      1,
      [{ start: 1.23456, end: 2, text: '  Hola   mundo ' }],
      'edit',
    );
    expect(rpc).toHaveBeenCalledWith('instructor_save_lesson_transcript', {
      p_lesson: LESSON,
      p_part: 1,
      p_segments: [{ start: 1.235, end: 2, text: 'Hola mundo' }],
      p_source: 'edit',
    });
    expect(result.ok).toBe(true);
  });

  it('publica y devuelve si cambió algo', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await publishLessonTranscript(cloud, LESSON, 3, true)).toEqual({
      ok: true,
      value: true,
    });
    expect(rpc).toHaveBeenCalledWith('instructor_publish_lesson_transcript', {
      p_lesson: LESSON,
      p_part: 3,
      p_publish: true,
    });
    expect(await publishLessonTranscript(cloudWith({ data: 'sí' }).cloud, LESSON, 3, true)).toEqual(
      {
        ok: false,
        reason: 'unknown',
      },
    );
  });

  it('traduce los errores de la base con su hint', async () => {
    const cases: [unknown, unknown][] = [
      [{ code: 'PGRST202' }, { ok: false, reason: 'unavailable' }],
      [
        { code: '42501', hint: 'not_found' },
        { ok: false, reason: 'not_found', hint: 'not_found' },
      ],
      [{ code: '42501' }, { ok: false, reason: 'not_instructor' }],
      [{ code: '28000' }, { ok: false, reason: 'no_session' }],
      [
        { code: '22023', hint: 'segment_order' },
        { ok: false, reason: 'invalid', hint: 'segment_order' },
      ],
      [
        { code: '22023', hint: 'desconocido' },
        { ok: false, reason: 'invalid' },
      ],
      [{ message: 'sin código' }, { ok: false, reason: 'network' }],
      [{ code: 'XX000' }, { ok: false, reason: 'unknown' }],
    ];
    for (const [error, expected] of cases) {
      expect(await publishLessonTranscript(cloudWith({ error }).cloud, LESSON, 1, false)).toEqual(
        expected,
      );
    }
  });

  it('una respuesta fuera del esquema es unknown y una excepción es network', async () => {
    expect(
      await getLessonTranscript(cloudWith({ data: { ...state, segments: 'no' } }).cloud, LESSON, 1),
    ).toEqual({
      ok: false,
      reason: 'unknown',
    });
    const rpc = vi.fn(() => Promise.reject(new Error('red')));
    expect(
      await getLessonTranscript({ rpc } as unknown as TranscriptEditorCloud, LESSON, 1),
    ).toEqual({
      ok: false,
      reason: 'network',
    });
  });

  it('sin nube configurada cada llamada es network', async () => {
    const api = createTranscriptEditorApi(() => Promise.resolve(null));
    expect(await api.get(LESSON, 1)).toEqual({ ok: false, reason: 'network' });
    expect(await api.save(LESSON, 1, [], 'upload')).toEqual({ ok: false, reason: 'network' });
    expect(await api.publish(LESSON, 1, true)).toEqual({ ok: false, reason: 'network' });
  });
});
