import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SERVER_UPDATE_NEEDED,
  createQuiz,
  getBookingUrl,
  getQuiz,
  getSubject,
  lessonDeleteCheck,
  lessonVideoStatus,
  listStudentDates,
  listStudents,
  removeLessonFile,
  saveQuestion,
  setBookingUrl,
  setStatus,
  uploadLessonFile,
  uploadLessonVideo,
  withdrawFromApproval,
  type InstructorCloud,
} from './instructorApi';

const cloudWith = (rpc: unknown, invoke?: unknown) =>
  ({
    rpc: vi.fn(rpc as never),
    functions: {
      invoke: vi.fn((invoke ?? (() => Promise.resolve({ data: null, error: null }))) as never),
    },
  }) as unknown as InstructorCloud & {
    rpc: ReturnType<typeof vi.fn>;
    functions: { invoke: ReturnType<typeof vi.fn> };
  };

describe('instructorApi', () => {
  it('traduce los códigos de la base, con la materia ajena como no encontrada', async () => {
    const foreign = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '42501', hint: 'not_found', message: 'x' } }),
    );
    expect(await setStatus(foreign, 'lesson', 'a', 'published')).toMatchObject({
      ok: false,
      reason: 'not_found',
    });
    const role = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '42501', message: 'x' } }),
    );
    expect(await setStatus(role, 'lesson', 'a', 'published')).toMatchObject({
      ok: false,
      reason: 'not_instructor',
    });
    const invalid = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '22023', hint: 'needs_content' } }),
    );
    expect(await setStatus(invalid, 'lesson', 'a', 'published')).toMatchObject({
      ok: false,
      reason: 'invalid',
      hint: 'needs_content',
    });
    const session = cloudWith(() => Promise.resolve({ data: null, error: { code: '28000' } }));
    expect(await setStatus(session, 'lesson', 'a', 'published')).toMatchObject({
      reason: 'no_session',
    });
    const down = cloudWith(() => Promise.reject(new Error('sin red')));
    expect(await setStatus(down, 'lesson', 'a', 'published')).toMatchObject({ reason: 'network' });
  });

  it('lo que pide publicar un instructor regresa como quedó, también si espera aprobación', async () => {
    for (const status of ['published', 'hidden', 'pending']) {
      const cloud = cloudWith(() => Promise.resolve({ data: status, error: null }));
      expect(await setStatus(cloud, 'lesson', 'a', 'published')).toEqual({
        ok: true,
        value: status,
      });
    }
    const odd = cloudWith(() => Promise.resolve({ data: 'draft', error: null }));
    expect(await setStatus(odd, 'lesson', 'a', 'published')).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('retirar de aprobación pide el estado draft y lo devuelve', async () => {
    const cloud = cloudWith(() => Promise.resolve({ data: 'draft', error: null }));
    expect(await withdrawFromApproval(cloud, 'block', 'b')).toEqual({ ok: true, value: 'draft' });
    expect(cloud.rpc).toHaveBeenCalledWith('instr_set_status', {
      p_kind: 'block',
      p_id: 'b',
      p_status: 'draft',
    });
    // Otra respuesta no se da por buena
    const odd = cloudWith(() => Promise.resolve({ data: 'pending', error: null }));
    expect(await withdrawFromApproval(odd, 'lesson', 'a')).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('un servidor que todavía no deja retirar contesta invalid, y sale como actualización pendiente', async () => {
    // La función de antes solo conoce published y hidden. A draft le contesta 22023 con el hint invalid
    const old = cloudWith(() =>
      Promise.resolve({
        data: null,
        error: { code: '22023', hint: 'invalid', message: 'Datos no válidos' },
      }),
    );
    expect(await withdrawFromApproval(old, 'lesson', 'a')).toEqual({
      ok: false,
      reason: 'unknown',
      hint: SERVER_UPDATE_NEEDED,
    });
    // El servidor nuevo dice por qué no se puede, y eso pasa tal cual
    const late = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '22023', hint: 'not_pending', message: 'x' } }),
    );
    expect(await withdrawFromApproval(late, 'lesson', 'a')).toMatchObject({
      ok: false,
      reason: 'invalid',
      hint: 'not_pending',
    });
    const foreign = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '42501', hint: 'not_found', message: 'x' } }),
    );
    expect(await withdrawFromApproval(foreign, 'lesson', 'a')).toMatchObject({
      ok: false,
      reason: 'not_found',
    });
  });

  it('un curso puede esperar aprobación y un cuestionario no', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const tree = { id, title: 'Curso', description: '', status: 'pending', blocks: [] };
    expect(
      await getSubject(
        cloudWith(() => Promise.resolve({ data: tree, error: null })),
        id,
      ),
    ).toMatchObject({ ok: true, value: { status: 'pending' } });
    const quiz = {
      id,
      title: 'Cuestionario',
      status: 'pending',
      time_limit_seconds: null,
      question_count: 0,
      scope: 'lesson',
      has_attempts: false,
      questions: [],
    };
    expect(
      await getQuiz(
        cloudWith(() => Promise.resolve({ data: quiz, error: null })),
        id,
      ),
    ).toEqual({ ok: false, reason: 'unknown' });
  });

  it('manda los parámetros con el nombre de la función de la base', async () => {
    const cloud = cloudWith(() =>
      Promise.resolve({ data: '00000000-0000-4000-8000-000000000001', error: null }),
    );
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
      expect.objectContaining({
        p_id: null,
        p_bias_tags: [{ tag: 'anclaje', ai_generated: true }],
      }),
    );
  });

  it('pagina alumnos de 50 en 50 y rechaza filas con otra forma', async () => {
    const ok = cloudWith(() => Promise.resolve({ data: [], error: null }));
    await listStudents(ok, { page: 2 });
    expect(ok.rpc).toHaveBeenCalledWith('instr_students', {
      p_subject: null,
      p_limit: 50,
      p_offset: 100,
    });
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
    const good = cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () => Promise.resolve({ data: { assetId: 'a', kind: 'pdf' }, error: null }),
    );
    const file = new File(['%PDF-'], 'a.pdf');
    expect(await uploadLessonFile(good, 'L', file, 'Apuntes')).toEqual({ ok: true });
    expect(good.functions.invoke.mock.calls[0]?.[0]).toBe('lesson-file-upload');
    const rejected = cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () =>
        Promise.resolve({
          data: null,
          error: { context: new Response(JSON.stringify({ error: 'type' }), { status: 415 }) },
        }),
    );
    expect(await uploadLessonFile(rejected, 'L', file, 'x')).toEqual({ ok: false, reason: 'type' });
    const limited = cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () =>
        Promise.resolve({
          data: null,
          error: { context: new Response('{"error":"rate_limited"}', { status: 429 }) },
        }),
    );
    expect(await uploadLessonFile(limited, 'L', file, 'x')).toEqual({
      ok: false,
      reason: 'rate_limited',
    });
    expect(await removeLessonFile(good, 'a')).toEqual({ ok: true });
  });

  it('antes de eliminar una clase pregunta qué va a pasar, y sin la función del servidor lo dice', async () => {
    const cloud = cloudWith(() =>
      Promise.resolve({
        data: { mode: 'archive', students: 4, blocked: 'has_students' },
        error: null,
      }),
    );
    expect(await lessonDeleteCheck(cloud, 'L')).toEqual({
      ok: true,
      value: { mode: 'archive', students: 4, blocked: 'has_students' },
    });
    expect(cloud.rpc).toHaveBeenCalledWith('instr_lesson_delete_check', { p_lesson: 'L' });
    for (const code of ['PGRST202', '42883']) {
      const missing = cloudWith(() => Promise.resolve({ data: null, error: { code } }));
      expect(await lessonDeleteCheck(missing, 'L')).toEqual({
        ok: false,
        reason: 'unknown',
        hint: 'server_update_needed',
      });
    }
    const foreign = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '42501', hint: 'not_found' } }),
    );
    expect(await lessonDeleteCheck(foreign, 'L')).toMatchObject({ reason: 'not_found' });
    const odd = cloudWith(() => Promise.resolve({ data: { mode: 'otro' }, error: null }));
    expect(await lessonDeleteCheck(odd, 'L')).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('listStudentDates', () => {
  const SUBJECT = '22222222-2222-4222-8222-222222222222';
  const row = {
    student_name: 'Ana Prueba',
    subject_id: SUBJECT,
    subject_title: 'Bioquímica',
    kind: 'partial',
    day: '2027-02-03',
    note: 'Temas 1 a 4',
  };

  it('lee por páginas y deja solo nombre, curso, tipo, día y nota', async () => {
    let page = 0;
    const cloud = cloudWith(() => {
      page += 1;
      // Aunque la base mandara algo de más, no pasa a la pantalla
      const rows =
        page === 1 ? Array.from({ length: 500 }, () => row) : [{ ...row, email: 'x@x.mx' }];
      return Promise.resolve({ data: rows, error: null });
    });
    const result = await listStudentDates(cloud, SUBJECT);
    if (!result.ok) throw new Error('debía salir bien');
    expect(result.value.truncated).toBe(false);
    expect(result.value.rows).toHaveLength(501);
    expect(result.value.rows.at(-1)).toEqual({
      name: 'Ana Prueba',
      subjectId: SUBJECT,
      subjectTitle: 'Bioquímica',
      kind: 'partial',
      day: '2027-02-03',
      note: 'Temas 1 a 4',
    });
    expect(cloud.rpc).toHaveBeenLastCalledWith('instr_student_dates', {
      p_subject: SUBJECT,
      p_limit: 500,
      p_offset: 500,
    });
  });

  it('sin la migración lo dice con su hint, y una materia ajena es no encontrada', async () => {
    const missing = cloudWith(() => Promise.resolve({ data: null, error: { code: 'PGRST202' } }));
    expect(await listStudentDates(missing)).toEqual({
      ok: false,
      reason: 'unknown',
      hint: SERVER_UPDATE_NEEDED,
    });
    const foreign = cloudWith(() =>
      Promise.resolve({ data: null, error: { code: '42501', hint: 'not_found' } }),
    );
    expect(await listStudentDates(foreign, SUBJECT)).toMatchObject({ reason: 'not_found' });
  });
});

describe('uploadLessonVideo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Lo que firma lesson-video-upload. Cuando llega, el servidor ya anotó la subida
  const TARGET = {
    videoId: '9a8b7c6d-1111-4222-8333-444455556666',
    part: 1,
    tus: {
      endpoint: 'https://video.bunnycdn.com/tusupload',
      headers: {
        AuthorizationSignature: 'firma',
        AuthorizationExpire: '1798000000',
        VideoId: '9a8b7c6d-1111-4222-8333-444455556666',
        LibraryId: '123456',
      },
    },
    expiresAt: '2026-12-21T00:00:00.000Z',
  };
  const signed = () =>
    cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () => Promise.resolve({ data: TARGET, error: null }),
    );
  const video = () => new File([new Uint8Array(20)], 'clase.mp4', { type: 'video/mp4' });
  const input = (extra: { signal?: AbortSignal } = {}) => ({
    lessonId: 'L',
    part: 1,
    title: 'Corazón',
    file: video(),
    ...extra,
  });

  it('si el servidor no firma la subida, la clase no cambió', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const denied = cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () =>
        Promise.resolve({
          data: null,
          error: { context: new Response('{"error":"forbidden"}', { status: 403 }) },
        }),
    );
    expect(await uploadLessonVideo(denied, input())).toEqual({
      ok: false,
      reason: 'forbidden',
      incomplete: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sube el archivo a Bunny con lo que firmó el servidor', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === 'POST'
          ? new Response(null, { status: 201, headers: { location: '/tusupload/abc' } })
          : new Response(null, { status: 204, headers: { 'upload-offset': '20' } }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const cloud = signed();
    const progress = vi.fn();
    expect(await uploadLessonVideo(cloud, { ...input(), onProgress: progress })).toEqual({
      ok: true,
    });
    expect(cloud.functions.invoke.mock.calls[0]).toEqual([
      'lesson-video-upload',
      { body: { lessonId: 'L', part: 1, title: 'Corazón' } },
    ]);
    expect(progress).toHaveBeenLastCalledWith(20, 20);
  });

  it('si Bunny rechaza o se cae la red después de firmar, el video quedó incompleto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    );
    expect(await uploadLessonVideo(signed(), input())).toEqual({
      ok: false,
      reason: 'failed',
      incomplete: true,
      videoId: TARGET.videoId,
    });
  });

  it('cancelar después de firmar también lo deja incompleto', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        controller.abort();
        return Promise.reject(new DOMException('cancelada', 'AbortError'));
      }),
    );
    expect(await uploadLessonVideo(signed(), input({ signal: controller.signal }))).toEqual({
      ok: false,
      reason: 'aborted',
      incomplete: true,
      videoId: TARGET.videoId,
    });
  });
});

describe('lessonVideoStatus', () => {
  it('le pregunta a la función del servidor y pasa lo que contesta', async () => {
    const cloud = cloudWith(
      () => Promise.resolve({ data: null, error: null }),
      () => Promise.resolve({ data: { parts: [], checked: true }, error: null }),
    );
    expect(await lessonVideoStatus(cloud, { lessonId: 'L' })).toEqual({
      ok: true,
      parts: [],
      checked: true,
    });
    expect(cloud.functions.invoke.mock.calls[0]).toEqual([
      'lesson-video-status',
      { body: { lessonId: 'L', action: 'check' } },
    ]);
  });
});
