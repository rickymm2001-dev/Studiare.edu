// @vitest-environment jsdom
// La tanda de Subir varias clases sin pantalla. Crea y sube en orden, una falla no detiene a las demás, se detiene cuando
// las demás fallarían igual, sin conexión espera y vuelve a intentar, y cancelar deja la subida cortada para seguirla.
// jsdom es por el almacenamiento de la pestaña, donde la subida recuerda lo que se cortó, y por el aviso de que volvió la red
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import {
  retryable,
  runBulkUpload,
  tallyOf,
  waitForConnection,
  type BulkItem,
  type BulkRowState,
  type WaitToRetry,
} from './bulkUpload';

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

const B1 = '22222222-2222-4222-8222-222222222222';

const item = (key: string): BulkItem => ({
  key,
  file: new File(['x'], `${key}.mp4`, { type: 'video/mp4' }),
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
  } = {},
) {
  const last = new Map<string, BulkRowState>();
  const seen: [string, BulkRowState][] = [];
  const onCreated = vi.fn();
  const end = await runBulkUpload({
    api,
    blockId: B1,
    items: options.items ?? ITEMS,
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
    expect(tallyOf(last.values())).toEqual({ done: 1, withoutVideo: 1, notCreated: 1 });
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
    expect(tallyOf(last.values())).toEqual({ done: 0, withoutVideo: 1, notCreated: 0 });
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

  it('lo que alcanzó a crearse no se vuelve a intentar', () => {
    expect(retryable({ kind: 'done', lessonId: 'id-a' })).toBe(false);
    expect(
      retryable({ kind: 'uploadFailed', lessonId: 'id-a', reason: 'failed', kept: true }),
    ).toBe(false);
    expect(retryable({ kind: 'cancelled', lessonId: 'id-a', kept: false })).toBe(false);
    expect(retryable({ kind: 'cancelled', lessonId: null, kept: false })).toBe(true);
    expect(retryable({ kind: 'createFailed', reason: 'invalid', hint: 'invalid_title' })).toBe(
      true,
    );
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
