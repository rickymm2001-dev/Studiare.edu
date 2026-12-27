// @vitest-environment jsdom
// La tanda de Subir varias clases sin pantalla. Crea y sube en orden, una falla no detiene a las demás, se detiene cuando
// las demás fallarían igual, sin conexión espera y vuelve a intentar, y cancelar deja la subida cortada para seguirla.
// jsdom es por el almacenamiento de la pestaña, donde la subida recuerda lo que se cortó, y por el aviso de que volvió la red
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { forgetUpload, KEEP_UPLOAD } from '@/data/video/uploadMemory';
import {
  createdLesson,
  retryable,
  runBulkUpload,
  tallyOf,
  waitForConnection,
  type BulkItem,
  type BulkRowState,
  type LessonsNow,
  type WaitToRetry,
} from './bulkUpload';

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

const B1 = '22222222-2222-4222-8222-222222222222';

const item = (key: string): BulkItem => ({
  key,
  // La fecha es la que guarda keepCut, para que la subida guardada sea de este mismo archivo
  file: new File(['x'], `${key}.mp4`, { type: 'video/mp4', lastModified: 5 }),
  title: `Clase ${key}`,
});
const ITEMS = [item('a'), item('b'), item('c')];

/** La API falsa con un id por clase, a partir de su título */
const withIds = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    createLesson: (_block: string, title: string) => Promise.resolve(ok(`id-${title.slice(-1)}`)),
    ...overrides,
  });

/** Corre la tanda y junta el último estado de cada renglón */
async function run(
  api: ReturnType<typeof fakeApi>,
  options: {
    items?: readonly BulkItem[];
    readDuration?: (file: Blob) => Promise<number | null>;
    controller?: AbortController;
    waitToRetry?: WaitToRetry;
    knownLessons?: readonly string[];
    lessonsNow?: LessonsNow;
  } = {},
) {
  const last = new Map<string, BulkRowState>();
  const seen: [string, BulkRowState][] = [];
  const onCreated = vi.fn();
  const end = await runBulkUpload({
    api,
    blockId: B1,
    items: options.items ?? ITEMS,
    knownLessons: options.knownLessons ?? [],
    // Por omisión la unidad no trae ninguna clase que la tanda haya creado sin saberlo
    lessonsNow: options.lessonsNow ?? (() => Promise.resolve(ok([]))),
    readDuration: options.readDuration ?? (() => Promise.resolve(null)),
    signal: (options.controller ?? new AbortController()).signal,
    onState: (key, state) => {
      last.set(key, state);
      seen.push([key, state]);
    },
    onCreated,
    // Sin esperar de verdad. Cada prueba que la necesita dice cuántas veces se vuelve a intentar
    waitToRetry: options.waitToRetry ?? (() => Promise.resolve(false)),
  });
  return { end, last, seen, onCreated };
}

describe('runBulkUpload', () => {
  it('crea cada clase y sube su video en orden, una por una, con la duración leída del archivo', async () => {
    const api = withIds();
    const durations: Record<string, number | null> = {
      'a.mp4': 3600,
      'b.mp4': null,
      // Más de cuatro horas no es una clase, así que no se manda
      'c.mp4': 99_999,
    };
    const { end, last, onCreated } = await run(api, {
      readDuration: (file) => Promise.resolve(durations[(file as File).name] ?? null),
    });
    expect(end).toBe('done');
    expect(api.createLesson.mock.calls).toEqual([
      [B1, 'Clase a', '', 3600],
      [B1, 'Clase b', '', null],
      [B1, 'Clase c', '', null],
    ]);
    expect(api.uploadLessonVideo.mock.calls.map((call): unknown => call[0])).toEqual([
      expect.objectContaining({ lessonId: 'id-a', part: 1, title: '', file: ITEMS[0]?.file }),
      expect.objectContaining({ lessonId: 'id-b', part: 1, title: '', file: ITEMS[1]?.file }),
      expect.objectContaining({ lessonId: 'id-c', part: 1, title: '', file: ITEMS[2]?.file }),
    ]);
    // Cada creación va antes de su subida, y la siguiente clase no se crea hasta que sube la anterior
    const created = api.createLesson.mock.invocationCallOrder;
    const uploaded = api.uploadLessonVideo.mock.invocationCallOrder;
    expect([created[0], uploaded[0], created[1], uploaded[1], created[2], uploaded[2]]).toEqual(
      [...created, ...uploaded].sort((x, y) => x - y),
    );
    expect([...last.values()]).toEqual([
      { kind: 'done', lessonId: 'id-a' },
      { kind: 'done', lessonId: 'id-b' },
      { kind: 'done', lessonId: 'id-c' },
    ]);
    // El curso se vuelve a leer en cuanto existe cada clase, antes de subir su video, y no al terminar de subirlo
    expect(onCreated).toHaveBeenCalledTimes(3);
    const read = onCreated.mock.invocationCallOrder;
    expect(created[0]).toBeLessThan(read[0] ?? 0);
    expect(read[0]).toBeLessThan(uploaded[0] ?? 0);
    expect(read[1]).toBeLessThan(uploaded[1] ?? 0);
    expect(read[2]).toBeLessThan(uploaded[2] ?? 0);
  });

  it('avisa el avance de la subida en por ciento, sin repetir el mismo número', async () => {
    const api = withIds({
      uploadLessonVideo: (input: { onProgress?: (sent: number, total: number) => void }) => {
        input.onProgress?.(0, 1000);
        input.onProgress?.(10, 1000);
        input.onProgress?.(500, 1000);
        input.onProgress?.(504, 1000);
        return Promise.resolve({ ok: true });
      },
    });
    const { seen } = await run(api, { items: [item('a')] });
    expect(seen.map(([, state]) => state)).toEqual([
      { kind: 'creating' },
      { kind: 'uploading', lessonId: 'id-a', percent: 0 },
      { kind: 'uploading', lessonId: 'id-a', percent: 1 },
      { kind: 'uploading', lessonId: 'id-a', percent: 50 },
      { kind: 'done', lessonId: 'id-a' },
    ]);
  });

  it('una clase que no se crea y un video que no sube no detienen a las demás', async () => {
    const api = withIds({
      createLesson: (_block: string, title: string) =>
        Promise.resolve(title === 'Clase a' ? fail('invalid', 'invalid_title') : ok(`id-${title}`)),
      uploadLessonVideo: (input: { lessonId: string }) =>
        Promise.resolve(
          input.lessonId === 'id-Clase b'
            ? { ok: false, reason: 'failed', incomplete: true, videoId: 'V1' }
            : { ok: true },
        ),
    });
    const { end, last, onCreated } = await run(api);
    expect(end).toBe('done');
    expect(api.createLesson).toHaveBeenCalledTimes(3);
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(2);
    expect(last.get('a')).toEqual({
      kind: 'createFailed',
      reason: 'invalid',
      hint: 'invalid_title',
    });
    expect(last.get('b')).toEqual({
      kind: 'uploadFailed',
      lessonId: 'id-Clase b',
      reason: 'failed',
      kept: false,
    });
    expect(last.get('c')).toEqual({ kind: 'done', lessonId: 'id-Clase c' });
    // La que no se creó no tiene nada que volver a leer
    expect(onCreated).toHaveBeenCalledTimes(2);
    expect(tallyOf(last.values())).toEqual({
      done: 1,
      withoutVideo: 1,
      notCreated: 1,
      notResumed: 0,
    });
  });

  it('dice si la subida cortada se puede seguir desde la clase', async () => {
    const api = withIds({
      uploadLessonVideo: () => {
        // Lo que guarda la subida de verdad cuando se corta por la red
        localStorage.setItem(
          'studiare.videoUpload.v1.id-a.1',
          JSON.stringify({
            job: 'J1',
            uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
            name: 'a.mp4',
            size: 1,
            lastModified: 5,
            sent: 0,
            expiresAt: '2100-01-01T00:00:00.000Z',
          }),
        );
        return Promise.resolve({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
      },
    });
    const { last } = await run(api, { items: [item('a')] });
    expect(last.get('a')).toMatchObject({ kind: 'uploadFailed', kept: true });
  });

  it.each(['not_configured', 'unauthorized', 'forbidden', 'rate_limited'])(
    'con %s se detiene, porque con las demás pasaría lo mismo',
    async (reason) => {
      const api = withIds({
        uploadLessonVideo: () => Promise.resolve({ ok: false, reason, incomplete: false }),
      });
      const { end, last } = await run(api);
      expect(end).toBe(reason);
      expect(api.createLesson).toHaveBeenCalledTimes(1);
      expect(last.get('a')).toMatchObject({ kind: 'uploadFailed', reason });
      expect(last.get('b')).toEqual({ kind: 'skipped' });
      expect(last.get('c')).toEqual({ kind: 'skipped' });
    },
  );

  it('si la sesión terminó al crear, no intenta las demás', async () => {
    const api = withIds({ createLesson: () => Promise.resolve(fail('no_session')) });
    const { end, last } = await run(api);
    expect(end).toBe('no_session');
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    expect(last.get('b')).toEqual({ kind: 'skipped' });
  });

  it('cancelar corta la subida en curso para poder seguirla, y ya no crea las que faltan', async () => {
    const controller = new AbortController();
    const reasons: unknown[] = [];
    const api = withIds({
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            reasons.push(input.signal?.reason);
            resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
          });
          controller.abort(KEEP_UPLOAD);
        }),
    });
    const { end, last, onCreated } = await run(api, { controller });
    expect(end).toBe('cancelled');
    expect(reasons).toEqual([KEEP_UPLOAD]);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: 'id-a', kept: false });
    expect(last.get('b')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(last.get('c')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(tallyOf(last.values())).toEqual({
      done: 0,
      withoutVideo: 1,
      notCreated: 0,
      notResumed: 0,
    });
  });

  it('cancelar mientras se lee la duración no espera a que termine ni crea la clase', async () => {
    const controller = new AbortController();
    const api = withIds();
    const { end, last } = await run(api, {
      controller,
      readDuration: () => {
        controller.abort(KEEP_UPLOAD);
        return new Promise(() => undefined);
      },
    });
    expect(end).toBe('cancelled');
    expect(api.createLesson).not.toHaveBeenCalled();
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
  });

  it('si se cancela mientras se crea la clase, queda creada sin video y no se sube', async () => {
    const controller = new AbortController();
    const api = withIds({
      createLesson: () => {
        controller.abort(KEEP_UPLOAD);
        return Promise.resolve(ok('id-a'));
      },
    });
    const { end, last } = await run(api, { controller, items: [item('a')] });
    expect(end).toBe('cancelled');
    expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: 'id-a', kept: false });
  });

  it('sin conexión al crear una clase espera a que regrese y la vuelve a intentar, sin perder las demás', async () => {
    let calls = 0;
    const api = withIds({
      createLesson: (_block: string, title: string) => {
        calls += 1;
        // La primera clase choca dos veces con el corte
        return Promise.resolve(calls <= 2 ? fail('network') : ok(`id-${title.slice(-1)}`));
      },
    });
    const waits: number[] = [];
    const { end, last, seen } = await run(api, {
      waitToRetry: (attempt) => {
        waits.push(attempt);
        return Promise.resolve(true);
      },
    });
    expect(end).toBe('done');
    expect(waits).toEqual([0, 1]);
    expect(api.createLesson).toHaveBeenCalledTimes(5);
    expect(seen.filter(([key]) => key === 'a').map(([, state]) => state.kind)).toEqual([
      'creating',
      'offline',
      'creating',
      'offline',
      'creating',
      'uploading',
      'done',
    ]);
    expect([...last.values()].map((state) => state.kind)).toEqual(['done', 'done', 'done']);
  });

  it('si la conexión no regresa se detiene y deja las que faltan para reintentarlas', async () => {
    const api = withIds({ createLesson: () => Promise.resolve(fail('network')) });
    const { end, last } = await run(api, {
      waitToRetry: (attempt) => Promise.resolve(attempt < 2),
    });
    expect(end).toBe('network');
    // Tres intentos con la primera, y ninguno con las demás
    expect(api.createLesson).toHaveBeenCalledTimes(3);
    expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    expect(last.get('a')).toEqual({ kind: 'createFailed', reason: 'network', hint: undefined });
    expect(last.get('b')).toEqual({ kind: 'skipped' });
    expect(last.get('c')).toEqual({ kind: 'skipped' });
    expect([...last.values()].every(retryable)).toBe(true);
  });

  it('cancelar mientras espera la conexión no crea nada más', async () => {
    const controller = new AbortController();
    const api = withIds({ createLesson: () => Promise.resolve(fail('network')) });
    const { end, last } = await run(api, {
      controller,
      waitToRetry: () => {
        controller.abort(KEEP_UPLOAD);
        return Promise.resolve(false);
      },
    });
    expect(end).toBe('cancelled');
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(last.get('c')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
  });

  it('si la petición que se cortó sí creó la clase, no la crea otra vez y sube su video a esa', async () => {
    // La base guarda la clase, pero la respuesta se pierde, o la puerta contesta con una página de error
    const base: { id: string; title: string }[] = [{ id: 'vieja', title: 'Riñón' }];
    let calls = 0;
    const api = fakeApi({
      createLesson: (_block: string, title: string) => {
        calls += 1;
        base.push({ id: `nueva-${String(calls)}`, title });
        return Promise.resolve(calls === 1 ? fail('network') : ok(`nueva-${String(calls)}`));
      },
    });
    const items = [{ ...item('a'), title: 'Nefrona' }];
    const { end, last, seen } = await run(api, {
      items,
      knownLessons: ['vieja'],
      lessonsNow: () => Promise.resolve(ok([...base])),
      waitToRetry: () => Promise.resolve(true),
    });
    expect(end).toBe('done');
    expect(base.map((lesson) => lesson.title)).toEqual(['Riñón', 'Nefrona']);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).toHaveBeenCalledWith(
      expect.objectContaining({ lessonId: 'nueva-1' }),
    );
    expect(last.get('a')).toEqual({ kind: 'done', lessonId: 'nueva-1' });
    expect(seen.map(([, state]) => state.kind)).toEqual([
      'creating',
      'offline',
      'creating',
      'uploading',
      'done',
    ]);
  });

  it('no toma por suya una clase que ya estaba ni una que ya creó la tanda con el mismo nombre', async () => {
    const base: { id: string; title: string }[] = [{ id: 'vieja', title: 'Repaso' }];
    let calls = 0;
    const api = fakeApi({
      createLesson: (_block: string, title: string) => {
        calls += 1;
        // La segunda petición se corta antes de llegar a la base
        if (calls === 2) return Promise.resolve(fail('network'));
        base.push({ id: `nueva-${String(calls)}`, title });
        return Promise.resolve(ok(`nueva-${String(calls)}`));
      },
    });
    const items = [
      { ...item('a'), title: 'Repaso' },
      { ...item('b'), title: ' repaso ' },
    ];
    const { end, last } = await run(api, {
      items,
      knownLessons: ['vieja'],
      lessonsNow: () => Promise.resolve(ok([...base])),
      waitToRetry: () => Promise.resolve(true),
    });
    expect(end).toBe('done');
    expect(api.createLesson).toHaveBeenCalledTimes(3);
    expect(last.get('a')).toEqual({ kind: 'done', lessonId: 'nueva-1' });
    expect(last.get('b')).toEqual({ kind: 'done', lessonId: 'nueva-3' });
  });

  it('si no puede leer la unidad no arriesga otra clase y sigue esperando la conexión', async () => {
    let reads = 0;
    const api = withIds({
      createLesson: () => Promise.resolve(fail('network')),
    });
    const waits: number[] = [];
    const { end, last } = await run(api, {
      items: [item('a')],
      lessonsNow: () => {
        reads += 1;
        return Promise.resolve(fail('network'));
      },
      waitToRetry: (attempt) => {
        waits.push(attempt);
        return Promise.resolve(attempt < 2);
      },
    });
    expect(end).toBe('network');
    expect(reads).toBe(2);
    expect(waits).toEqual([0, 1, 2]);
    // Solo el primer intento. Sin saber si llegó, no se manda otro
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'createFailed', reason: 'network', hint: undefined });
  });

  it('si el video se corta, dice que se vuelve a intentar sola, y al seguir lo quita', async () => {
    const api = withIds({
      uploadLessonVideo: (input: {
        onProgress?: (sent: number, total: number) => void;
        onRetry?: (waitMs: number) => void;
      }) => {
        input.onProgress?.(41, 100);
        input.onRetry?.(0);
        input.onRetry?.(20_000);
        input.onProgress?.(41, 100);
        input.onProgress?.(100, 100);
        return Promise.resolve({ ok: true });
      },
    });
    const { seen } = await run(api, { items: [item('a')] });
    expect(seen.map(([, state]) => state)).toEqual([
      { kind: 'creating' },
      { kind: 'uploading', lessonId: 'id-a', percent: 0 },
      { kind: 'uploading', lessonId: 'id-a', percent: 41 },
      { kind: 'uploading', lessonId: 'id-a', percent: 41, retryIn: 0 },
      { kind: 'uploading', lessonId: 'id-a', percent: 41, retryIn: 20 },
      { kind: 'uploading', lessonId: 'id-a', percent: 41 },
      { kind: 'uploading', lessonId: 'id-a', percent: 100 },
      { kind: 'done', lessonId: 'id-a' },
    ]);
  });

  it('lo que alcanzó a crearse no se vuelve a intentar, salvo el video que cortó la red, que sigue en esa clase', () => {
    expect(retryable({ kind: 'done', lessonId: 'id-a' })).toBe(false);
    expect(
      retryable({ kind: 'uploadFailed', lessonId: 'id-a', reason: 'failed', kept: false }),
    ).toBe(false);
    expect(
      retryable({ kind: 'uploadFailed', lessonId: 'id-a', reason: 'cannot_resume', kept: false }),
    ).toBe(false);
    const cut: BulkRowState = {
      kind: 'uploadFailed',
      lessonId: 'id-a',
      reason: 'failed',
      kept: true,
    };
    expect(retryable(cut)).toBe(true);
    expect(createdLesson(cut)).toBe('id-a');
    expect(retryable({ kind: 'cancelled', lessonId: 'id-a', kept: false })).toBe(false);
    expect(retryable({ kind: 'cancelled', lessonId: null, kept: false })).toBe(true);
    expect(retryable({ kind: 'createFailed', reason: 'invalid', hint: 'invalid_title' })).toBe(
      true,
    );
  });

  it('si la sesión terminó mientras releía la unidad tras un corte, se detiene con eso y no sigue esperando', async () => {
    const api = withIds({ createLesson: () => Promise.resolve(fail('network')) });
    const waits: number[] = [];
    const { end, last } = await run(api, {
      lessonsNow: () => Promise.resolve(fail('no_session')),
      waitToRetry: (attempt) => {
        waits.push(attempt);
        return Promise.resolve(attempt < 3);
      },
    });
    expect(end).toBe('no_session');
    // Una espera, la que va antes de releer. Después ya no se espera una conexión que no es el problema
    expect(waits).toEqual([0]);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'createFailed', reason: 'no_session' });
    expect(last.get('b')).toEqual({ kind: 'skipped' });
    expect(last.get('c')).toEqual({ kind: 'skipped' });
  });

  it('otra falla al releer la unidad es solo de esa clase, y las demás siguen', async () => {
    let calls = 0;
    const api = withIds({
      createLesson: (_block: string, title: string) => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok(`id-${title.slice(-1)}`));
      },
    });
    const { end, last } = await run(api, {
      lessonsNow: () => Promise.resolve(fail('unknown')),
      waitToRetry: (attempt) => Promise.resolve(attempt < 3),
    });
    expect(end).toBe('done');
    expect(last.get('a')).toEqual({ kind: 'createFailed', reason: 'unknown' });
    expect(last.get('b')).toEqual({ kind: 'done', lessonId: 'id-b' });
    expect(last.get('c')).toEqual({ kind: 'done', lessonId: 'id-c' });
  });

  it('cancelar mientras relee la unidad tras un corte ya no crea la clase', async () => {
    const controller = new AbortController();
    const api = withIds({ createLesson: () => Promise.resolve(fail('network')) });
    const { end, last } = await run(api, {
      controller,
      lessonsNow: () => {
        controller.abort(KEEP_UPLOAD);
        return Promise.resolve(ok([]));
      },
      waitToRetry: () => Promise.resolve(true),
    });
    expect(end).toBe('cancelled');
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(last.get('b')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
  });

  it('si al releer encuentra la clase que sí se creó y se canceló mientras tanto, dice que quedó creada', async () => {
    const controller = new AbortController();
    const api = fakeApi({ createLesson: () => Promise.resolve(fail('network')) });
    const { end, last } = await run(api, {
      controller,
      items: [item('a')],
      lessonsNow: () => {
        controller.abort(KEEP_UPLOAD);
        return Promise.resolve(ok([{ id: 'nueva', title: 'Clase a' }]));
      },
      waitToRetry: () => Promise.resolve(true),
    });
    expect(end).toBe('cancelled');
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).not.toHaveBeenCalled();
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: 'nueva', kept: false });
  });

  describe('cuando la red tarda más de lo que el video espera solo', () => {
    /** Lo que guarda la subida de verdad cuando se corta por la red, para seguirla donde iba. Por omisión, del archivo a */
    const keepCut = (lessonId: string, name = 'a.mp4') => {
      localStorage.setItem(
        `studiare.videoUpload.v1.${lessonId}.1`,
        JSON.stringify({
          job: 'J1',
          uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
          name,
          size: 1,
          lastModified: 5,
          sent: 0,
          expiresAt: '2100-01-01T00:00:00.000Z',
        }),
      );
    };
    const cut = { ok: false, reason: 'failed', incomplete: true, videoId: 'V1' } as const;

    it('espera a que regrese la red y sigue el mismo video en la misma clase', async () => {
      let uploads = 0;
      const api = withIds({
        uploadLessonVideo: (input: {
          lessonId: string;
          onProgress?: (sent: number, total: number) => void;
        }) => {
          uploads += 1;
          if (uploads === 1) {
            input.onProgress?.(30, 100);
            keepCut(input.lessonId);
            return Promise.resolve(cut);
          }
          // Sigue donde iba
          input.onProgress?.(30, 100);
          input.onProgress?.(100, 100);
          return Promise.resolve({ ok: true });
        },
      });
      const waits: number[] = [];
      const { end, last, seen } = await run(api, {
        items: [item('a')],
        waitToRetry: (attempt) => {
          waits.push(attempt);
          return Promise.resolve(true);
        },
      });
      expect(end).toBe('done');
      expect(waits).toEqual([0]);
      expect(api.createLesson).toHaveBeenCalledTimes(1);
      expect(api.uploadLessonVideo.mock.calls.map((call): unknown => call[0])).toEqual([
        expect.objectContaining({ lessonId: 'id-a', part: 1, file: ITEMS[0]?.file }),
        expect.objectContaining({ lessonId: 'id-a', part: 1, file: ITEMS[0]?.file }),
      ]);
      // Mientras espera dice que se vuelve a intentar sola, y la clase sigue ocupada
      expect(seen.map(([, state]) => state)).toEqual([
        { kind: 'creating' },
        { kind: 'uploading', lessonId: 'id-a', percent: 0 },
        { kind: 'uploading', lessonId: 'id-a', percent: 30 },
        { kind: 'uploading', lessonId: 'id-a', percent: 30, retryIn: 0 },
        { kind: 'uploading', lessonId: 'id-a', percent: 30 },
        { kind: 'uploading', lessonId: 'id-a', percent: 100 },
        { kind: 'done', lessonId: 'id-a' },
      ]);
      expect(last.get('a')).toEqual({ kind: 'done', lessonId: 'id-a' });
    });

    it('si no regresa, la clase queda sin video y se puede reintentar en esa misma clase', async () => {
      const api = withIds({
        uploadLessonVideo: (input: { lessonId: string }) => {
          keepCut(input.lessonId);
          return Promise.resolve(cut);
        },
      });
      const { end, last } = await run(api, {
        items: [item('a'), item('b')],
        waitToRetry: (attempt) => Promise.resolve(attempt < 2),
      });
      // No es una falla que se repita con las demás. La siguiente sigue
      expect(end).toBe('done');
      // Tres intentos con cada una
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(6);
      const state = last.get('a');
      expect(state).toEqual({
        kind: 'uploadFailed',
        lessonId: 'id-a',
        reason: 'failed',
        kept: true,
      });
      expect(retryable(state)).toBe(true);
      expect(createdLesson(state)).toBe('id-a');
    });

    it('un video que no subió por otra cosa no espera la red', async () => {
      const api = withIds({ uploadLessonVideo: () => Promise.resolve(cut) });
      const waits: number[] = [];
      const { last } = await run(api, {
        items: [item('a')],
        waitToRetry: (attempt) => {
          waits.push(attempt);
          return Promise.resolve(true);
        },
      });
      expect(waits).toEqual([]);
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
      expect(last.get('a')).toEqual({
        kind: 'uploadFailed',
        lessonId: 'id-a',
        reason: 'failed',
        kept: false,
      });
    });

    it('si la red se cae al pedir la subida, ya con la clase creada, espera y la vuelve a pedir en esa misma clase', async () => {
      let uploads = 0;
      const api = withIds({
        uploadLessonVideo: () => {
          uploads += 1;
          return Promise.resolve(
            uploads === 1
              ? { ok: false, reason: 'failed', incomplete: false, unreachable: true }
              : { ok: true },
          );
        },
      });
      const waits: number[] = [];
      const { end, last } = await run(api, {
        items: [item('a'), item('b')],
        waitToRetry: (attempt) => {
          waits.push(attempt);
          return Promise.resolve(true);
        },
      });
      expect(end).toBe('done');
      expect(waits).toEqual([0]);
      // No se crea otra clase. Se vuelve a pedir el video de la misma antes de seguir con la siguiente
      expect(api.createLesson).toHaveBeenCalledTimes(2);
      expect(
        api.uploadLessonVideo.mock.calls.map((call) => (call[0] as { lessonId: string }).lessonId),
      ).toEqual(['id-a', 'id-a', 'id-b']);
      expect(last.get('a')).toEqual({ kind: 'done', lessonId: 'id-a' });
    });

    it('si el servidor contestó con una falla al pedir la subida, no espera la red', async () => {
      const api = withIds({
        uploadLessonVideo: () =>
          Promise.resolve({ ok: false, reason: 'failed', incomplete: false }),
      });
      const waits: number[] = [];
      const { last } = await run(api, {
        items: [item('a')],
        waitToRetry: (attempt) => {
          waits.push(attempt);
          return Promise.resolve(true);
        },
      });
      expect(waits).toEqual([]);
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
      expect(last.get('a')).toMatchObject({ kind: 'uploadFailed', kept: false });
    });

    it('si al pedir la subida sigue sin respuesta después de esperar varias veces, se detiene como al crear', async () => {
      const api = withIds({
        uploadLessonVideo: () =>
          Promise.resolve({ ok: false, reason: 'failed', incomplete: false, unreachable: true }),
      });
      const waits: number[] = [];
      const { end, last } = await run(api, {
        items: [item('a'), item('b'), item('c')],
        waitToRetry: (attempt) => {
          waits.push(attempt);
          return Promise.resolve(attempt < 2);
        },
      });
      expect(end).toBe('network');
      expect(waits).toEqual([0, 1, 2]);
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(3);
      // Solo queda la primera sin video. Las demás no se crean y se pueden reintentar después
      expect(api.createLesson).toHaveBeenCalledTimes(1);
      expect(last.get('a')).toEqual({
        kind: 'uploadFailed',
        lessonId: 'id-a',
        reason: 'failed',
        kept: false,
      });
      expect(last.get('b')).toEqual({ kind: 'skipped' });
      expect(last.get('c')).toEqual({ kind: 'skipped' });
      expect(retryable(last.get('b'))).toBe(true);
    });

    it('cancelar mientras espera la red deja la subida guardada para seguirla', async () => {
      const controller = new AbortController();
      const api = withIds({
        uploadLessonVideo: (input: { lessonId: string }) => {
          keepCut(input.lessonId);
          return Promise.resolve(cut);
        },
      });
      const { end, last } = await run(api, {
        controller,
        waitToRetry: () => {
          controller.abort(KEEP_UPLOAD);
          return Promise.resolve(false);
        },
      });
      expect(end).toBe('cancelled');
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
      expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: 'id-a', kept: true });
      expect(last.get('b')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    });

    it('al reintentar sigue el video en la clase que ya estaba, sin crear otra ni volver a leer el curso', async () => {
      keepCut('id-a');
      const api = withIds();
      const { end, last, onCreated } = await run(api, {
        items: [{ ...item('a'), lessonId: 'id-a' }, item('b')],
        knownLessons: ['id-a'],
      });
      expect(end).toBe('done');
      expect(api.createLesson.mock.calls).toEqual([[B1, 'Clase b', '', null]]);
      expect(api.uploadLessonVideo.mock.calls.map((call): unknown => call[0])).toEqual([
        expect.objectContaining({ lessonId: 'id-a', part: 1, file: ITEMS[0]?.file }),
        expect.objectContaining({ lessonId: 'id-b', part: 1 }),
      ]);
      expect(last.get('a')).toEqual({ kind: 'done', lessonId: 'id-a' });
      expect(onCreated).toHaveBeenCalledTimes(1);
    });

    it('al reintentar, si ya no guarda la subida de esa clase, no sube otra vez su video y las demás siguen', async () => {
      // La b guarda la suya. La a se terminó desde su editor mientras la tanda subía la b, así que se revisa al llegar
      // su turno y no al empezar
      keepCut('id-a');
      keepCut('id-c', 'c.mp4');
      const api = withIds({
        uploadLessonVideo: (input: { lessonId: string }) => {
          if (input.lessonId === 'id-b') forgetUpload('id-a', 1);
          return Promise.resolve({ ok: true });
        },
      });
      const { end, last } = await run(api, {
        items: [item('b'), { ...item('a'), lessonId: 'id-a' }, { ...item('c'), lessonId: 'id-c' }],
        knownLessons: ['id-a', 'id-c'],
      });
      expect(end).toBe('done');
      // Otra subida de la a cancelaría en el servidor la que ya terminó desde el editor
      expect(api.uploadLessonVideo.mock.calls.map((call): unknown => call[0])).toEqual([
        expect.objectContaining({ lessonId: 'id-b' }),
        expect.objectContaining({ lessonId: 'id-c' }),
      ]);
      const state = last.get('a');
      expect(state).toEqual({ kind: 'notResumed', lessonId: 'id-a', why: 'notKept' });
      expect(retryable(state)).toBe(false);
      // Se puede abrir para revisar su video
      expect(createdLesson(state)).toBe('id-a');
      expect(last.get('c')).toEqual({ kind: 'done', lessonId: 'id-c' });
      expect(tallyOf(last.values())).toEqual({
        done: 2,
        withoutVideo: 0,
        notCreated: 0,
        notResumed: 1,
      });
    });

    it('si la subida guardada es de otro archivo, tampoco sube este en esa clase', async () => {
      keepCut('id-a', 'otro.mp4');
      const api = withIds();
      const { last } = await run(api, {
        items: [{ ...item('a'), lessonId: 'id-a' }],
        knownLessons: ['id-a'],
      });
      expect(api.uploadLessonVideo).not.toHaveBeenCalled();
      expect(last.get('a')).toEqual({ kind: 'notResumed', lessonId: 'id-a', why: 'notKept' });
    });

    it('la clase que ya estaba y se borró mientras tanto no detiene la tanda ni dice que falta el permiso', async () => {
      keepCut('id-a');
      const api = withIds({
        uploadLessonVideo: (input: { lessonId: string }) =>
          Promise.resolve(
            input.lessonId === 'id-a'
              ? { ok: false, reason: 'forbidden', incomplete: false }
              : { ok: true },
          ),
      });
      const { end, last } = await run(api, {
        items: [{ ...item('a'), lessonId: 'id-a' }, item('b')],
        knownLessons: ['id-a'],
      });
      expect(end).toBe('done');
      expect(api.createLesson.mock.calls).toEqual([[B1, 'Clase b', '', null]]);
      const state = last.get('a');
      expect(state).toEqual({ kind: 'notResumed', lessonId: 'id-a', why: 'gone' });
      // Ya no está, así que no se ofrece abrirla
      expect(createdLesson(state)).toBeNull();
      expect(last.get('b')).toEqual({ kind: 'done', lessonId: 'id-b' });
    });

    it('la clase que ya estaba y no se alcanzó a seguir dice que quedó creada sin video', async () => {
      keepCut('id-b');
      const api = withIds({
        uploadLessonVideo: () =>
          Promise.resolve({ ok: false, reason: 'forbidden', incomplete: false }),
      });
      const { end, last } = await run(api, {
        items: [item('a'), { ...item('b'), lessonId: 'id-b' }],
        knownLessons: ['id-b'],
      });
      expect(end).toBe('forbidden');
      const state = last.get('b');
      expect(state).toEqual({ kind: 'skipped', lessonId: 'id-b', kept: true });
      expect(createdLesson(state)).toBe('id-b');
      expect(tallyOf(last.values())).toEqual({
        done: 0,
        withoutVideo: 2,
        notCreated: 0,
        notResumed: 0,
      });
    });
  });
});

describe('waitForConnection', () => {
  const setOnline = (value: boolean) => {
    Object.defineProperty(navigator, 'onLine', { value, configurable: true });
  };
  afterEach(() => {
    setOnline(true);
  });

  it('sin red espera a que regrese y después un rato antes de volver a intentar', async () => {
    vi.useFakeTimers();
    setOnline(false);
    let answer: boolean | null = null;
    void waitForConnection(0, new AbortController().signal).then((value) => {
      answer = value;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(answer).toBeNull();
    setOnline(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe(true);
  });

  it('después de varios intentos ya no espera más', async () => {
    await expect(waitForConnection(5, new AbortController().signal)).resolves.toBe(false);
  });

  it('cancelar corta la espera', async () => {
    setOnline(false);
    const controller = new AbortController();
    const waiting = waitForConnection(0, controller.signal);
    controller.abort(KEEP_UPLOAD);
    await expect(waiting).resolves.toBe(false);
  });
});
