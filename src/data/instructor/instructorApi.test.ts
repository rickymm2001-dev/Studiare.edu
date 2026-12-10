import { describe, expect, it, vi } from 'vitest';
import {
  createQuiz,
  getBookingUrl,
  listStudents,
  removeLessonFile,
  saveQuestion,
  setBookingUrl,
  setStatus,
  uploadLessonFile,
  type InstructorCloud,
} from './instructorApi';

const cloudWith = (rpc: unknown, invoke?: unknown) =>
  ({
    rpc: vi.fn(rpc as never),
    functions: { invoke: vi.fn((invoke ?? (() => Promise.resolve({ data: null, error: null }))) as never) },
  }) as unknown as InstructorCloud & { rpc: ReturnType<typeof vi.fn>; functions: { invoke: ReturnType<typeof vi.fn> } };

describe('instructorApi', () => {
  it('traduce los códigos de la base, con la materia ajena como no encontrada', async () => {
    const foreign = cloudWith(() => Promise.resolve({ data: null, error: { code: '42501', hint: 'not_found', message: 'x' } }));
    expect(await setStatus(foreign, 'lesson', 'a', 'published')).toMatchObject({ ok: false, reason: 'not_found' });
    const role = cloudWith(() => Promise.resolve({ data: null, error: { code: '42501', message: 'x' } }));
    expect(await setStatus(role, 'lesson', 'a', 'published')).toMatchObject({ ok: false, reason: 'not_instructor' });
    const invalid = cloudWith(() => Promise.resolve({ data: null, error: { code: '22023', hint: 'needs_content' } }));
    expect(await setStatus(invalid, 'lesson', 'a', 'published')).toMatchObject({ ok: false, reason: 'invalid', hint: 'needs_content' });
    const session = cloudWith(() => Promise.resolve({ data: null, error: { code: '28000' } }));
    expect(await setStatus(session, 'lesson', 'a', 'published')).toMatchObject({ reason: 'no_session' });
    const down = cloudWith(() => Promise.reject(new Error('sin red')));
    expect(await setStatus(down, 'lesson', 'a', 'published')).toMatchObject({ reason: 'network' });
  });

  it('manda los parámetros con el nombre de la función de la base', async () => {
    const cloud = cloudWith(() => Promise.resolve({ data: '00000000-0000-4000-8000-000000000001', error: null }));
    await createQuiz(cloud, 'lesson', 'L', 'Repaso', 600);
    expect(cloud.rpc).toHaveBeenCalledWith('instr_create_quiz', {
      p_scope: 'lesson',
      p_scope_id: 'L',
      p_title: 'Repaso',
      p_time_limit_seconds: 600,
    });
    await saveQuestion(cloud, 'Q', {
      kind: 'true_false',
      prompt: 'p',
      options: [],
      correct: ['true'],
      explanation: '',
      biasTags: [{ tag: 'anclaje', aiGenerated: true }],
    });
    expect(cloud.rpc).toHaveBeenLastCalledWith(
      'instr_save_question',
      expect.objectContaining({ p_id: null, p_bias_tags: [{ tag: 'anclaje', ai_generated: true }] }),
    );
  });

  it('pagina alumnos de 50 en 50 y rechaza filas con otra forma', async () => {
    const ok = cloudWith(() => Promise.resolve({ data: [], error: null }));
    await listStudents(ok, { page: 2 });
    expect(ok.rpc).toHaveBeenCalledWith('instr_students', { p_subject: null, p_limit: 50, p_offset: 100 });
    const bad = cloudWith(() => Promise.resolve({ data: [{ alias: 1 }], error: null }));
    expect(await listStudents(bad)).toMatchObject({ ok: false, reason: 'unknown' });
  });

  it('la página de citas devuelve texto vacío cuando no hay', async () => {
    const none = cloudWith(() => Promise.resolve({ data: { booking_url: null }, error: null }));
    expect(await getBookingUrl(none)).toEqual({ ok: true, value: '' });
    const removed = cloudWith(() => Promise.resolve({ data: null, error: null }));
    expect(await setBookingUrl(removed, '')).toEqual({ ok: true, value: '' });
  });

  it('sube y quita archivos por la función y traduce su código de error', async () => {
    const good = cloudWith(() => Promise.resolve({ data: null, error: null }), () =>
      Promise.resolve({ data: { assetId: 'a', kind: 'pdf' }, error: null }),
    );
    const file = new File(['%PDF-'], 'a.pdf');
    expect(await uploadLessonFile(good, 'L', file, 'Apuntes')).toEqual({ ok: true });
    expect(good.functions.invoke.mock.calls[0]?.[0]).toBe('lesson-file-upload');
    const rejected = cloudWith(() => Promise.resolve({ data: null, error: null }), () =>
      Promise.resolve({
        data: null,
        error: { context: new Response(JSON.stringify({ error: 'type' }), { status: 415 }) },
      }),
    );
    expect(await uploadLessonFile(rejected, 'L', file, 'x')).toEqual({ ok: false, reason: 'type' });
    expect(await removeLessonFile(good, 'a')).toEqual({ ok: true });
  });
});
