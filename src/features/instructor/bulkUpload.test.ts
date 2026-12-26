// @vitest-environment jsdom
// La tanda de Subir varias clases sin pantalla. Crea y sube en orden, una falla no detiene a las demás, se detiene cuando
// las demás fallarían igual y cancelar deja la subida cortada para seguirla. jsdom es por el almacenamiento de la pestaña,
// donde la subida recuerda lo que se cortó
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { KEEP_UPLOAD } from '@/data/video/uploadMemory';
import { runBulkUpload, tallyOf, type BulkItem, type BulkRowState } from './bulkUpload';

afterEach(() => {
  localStorage.clear();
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
  } = {},
) {
  const last = new Map<string, BulkRowState>();
  const seen: [string, BulkRowState][] = [];
  const onSettled = vi.fn();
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
    onSettled,
  });
  return { end, last, seen, onSettled };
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
    const { end, last, onSettled } = await run(api, {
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
    expect(onSettled).toHaveBeenCalledTimes(3);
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
    const { end, last, onSettled } = await run(api);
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
    expect(onSettled).toHaveBeenCalledTimes(2);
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
    const { end, last, onSettled } = await run(api, { controller });
    expect(end).toBe('cancelled');
    expect(reasons).toEqual([KEEP_UPLOAD]);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(last.get('a')).toEqual({ kind: 'cancelled', lessonId: 'id-a', kept: false });
    expect(last.get('b')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(last.get('c')).toEqual({ kind: 'cancelled', lessonId: null, kept: false });
    expect(onSettled).toHaveBeenCalledTimes(1);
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
});
