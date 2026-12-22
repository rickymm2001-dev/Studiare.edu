import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { requestVideoUpload, uploadVideoDirect, type UploadTarget } from './videoUpload';

const TARGET: UploadTarget = {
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

const cloudWith = (result: { data?: unknown; error?: unknown }) =>
  ({ functions: { invoke: vi.fn(() => Promise.resolve(result)) } }) as unknown as SupabaseClient;

describe('requestVideoUpload', () => {
  it('devuelve lo que firmó el servidor', async () => {
    const cloud = cloudWith({ data: TARGET });
    expect(await requestVideoUpload(cloud, { lessonId: 'L', part: 2, title: 'T' })).toEqual({
      ok: true,
      target: TARGET,
    });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- invoke es un vi.fn de la nube falsa
    expect(cloud.functions.invoke).toHaveBeenCalledWith('lesson-video-upload', {
      body: { lessonId: 'L', part: 2, title: 'T' },
    });
  });

  it('quien no administra la clase recibe forbidden, y un destino ajeno se rechaza', async () => {
    const denied = cloudWith({
      error: { context: new Response('{"error":"forbidden"}', { status: 403 }) },
    });
    expect(await requestVideoUpload(denied, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    const other = cloudWith({
      data: { ...TARGET, tus: { ...TARGET.tus, endpoint: 'https://malo.com/tusupload' } },
    });
    expect(await requestVideoUpload(other, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('el tope de peticiones se distingue de una falla', async () => {
    const limited = cloudWith({
      error: { context: new Response('{"error":"rate_limited"}', { status: 429 }) },
    });
    expect(await requestVideoUpload(limited, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'rate_limited',
    });
  });

  it('una función sin publicar contesta 404 sin código, y eso es not_configured y no un problema de internet', async () => {
    const missing = cloudWith({
      error: {
        context: new Response('{"code":"NOT_FOUND","message":"Requested function was not found"}', {
          status: 404,
        }),
      },
    });
    expect(await requestVideoUpload(missing, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'not_configured',
    });
    // Un 404 sin cuerpo JSON también
    const bare = cloudWith({ error: { context: new Response('Not Found', { status: 404 }) } });
    expect(await requestVideoUpload(bare, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });

  it('otra falla sin código sigue siendo failed, y un 404 con código propio no se toma por función sin publicar', async () => {
    const broken = cloudWith({ error: { context: new Response('boom', { status: 500 }) } });
    expect(await requestVideoUpload(broken, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
    const offline = cloudWith({ error: new Error('Failed to fetch') });
    expect(await requestVideoUpload(offline, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
    const coded = cloudWith({
      error: { context: new Response('{"error":"lesson_gone"}', { status: 404 }) },
    });
    expect(await requestVideoUpload(coded, { lessonId: 'L' })).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

/** Un Bunny falso con TUS. Guarda los bytes recibidos y puede fallar una parte */
function fakeTus(options: { failPatchAt?: number } = {}) {
  let received = 0;
  let patches = 0;
  const calls: { method: string; headers: Record<string, string> }[] = [];
  const fetchImpl = vi.fn((url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ method: init?.method ?? 'GET', headers });
    if (init?.method === 'POST') {
      return Promise.resolve(
        new Response(null, { status: 201, headers: { location: `${url}/abc` } }),
      );
    }
    if (init?.method === 'HEAD') {
      return Promise.resolve(
        new Response(null, { status: 200, headers: { 'upload-offset': String(received) } }),
      );
    }
    patches += 1;
    if (patches === options.failPatchAt) return Promise.reject(new Error('corte de red'));
    received += (init?.body as Blob).size;
    return Promise.resolve(
      new Response(null, { status: 204, headers: { 'upload-offset': String(received) } }),
    );
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls, received: () => received };
}

const file = (size: number) =>
  new Blob([new Uint8Array(size)], { type: 'video/mp4' }) as Blob & { type: string; name: string };

describe('uploadVideoDirect', () => {
  it('crea la subida con la firma del servidor, manda por partes y avisa el avance', async () => {
    const server = fakeTus();
    const progress: number[] = [];
    const result = await uploadVideoDirect(TARGET, file(25), {
      fetchImpl: server.fetchImpl,
      chunkBytes: 10,
      onProgress: (sent) => progress.push(sent),
    });
    expect(result).toEqual({ ok: true });
    expect(progress).toEqual([10, 20, 25]);
    expect(server.received()).toBe(25);
    const create = server.calls[0];
    expect(create?.method).toBe('POST');
    expect(create?.headers).toMatchObject({
      AuthorizationSignature: 'firma',
      AuthorizationExpire: '1798000000',
      VideoId: TARGET.videoId,
      LibraryId: '123456',
      'Tus-Resumable': '1.0.0',
      'Upload-Length': '25',
    });
    expect(create?.headers['Upload-Metadata']).toContain('filetype ');
    // La llave de la API nunca está en el navegador, solo la firma
    expect(JSON.stringify(server.calls)).not.toMatch(/AccessKey/i);
  });

  it('si se corta la red, pregunta cuánto llevaba Bunny y sigue desde ahí', async () => {
    const server = fakeTus({ failPatchAt: 2 });
    const result = await uploadVideoDirect(TARGET, file(25), {
      fetchImpl: server.fetchImpl,
      chunkBytes: 10,
    });
    expect(result).toEqual({ ok: true });
    expect(server.received()).toBe(25);
    expect(server.calls.map((call) => call.method)).toEqual([
      'POST',
      'PATCH',
      'PATCH',
      'HEAD',
      'PATCH',
      'PATCH',
    ]);
  });

  it('se rinde después de los reintentos, y respeta la cancelación', async () => {
    const dead = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Promise.resolve(
            new Response(null, {
              status: 201,
              headers: { location: 'https://video.bunnycdn.com/tusupload/abc' },
            }),
          )
        : Promise.reject(new Error('sin red')),
    ) as unknown as typeof fetch;
    expect(
      await uploadVideoDirect(TARGET, file(25), { fetchImpl: dead, chunkBytes: 10, retries: 1 }),
    ).toEqual({
      ok: false,
      reason: 'network',
    });
    const controller = new AbortController();
    controller.abort();
    const server = fakeTus();
    expect(
      await uploadVideoDirect(TARGET, file(25), {
        fetchImpl: server.fetchImpl,
        signal: controller.signal,
      }),
    ).toEqual({
      ok: false,
      reason: 'aborted',
    });
  });

  it('rechaza que Bunny mande la subida a otro origen y la creación que falla', async () => {
    const elsewhere = vi.fn(() =>
      Promise.resolve(
        new Response(null, { status: 201, headers: { location: 'https://malo.com/x' } }),
      ),
    ) as unknown as typeof fetch;
    expect(await uploadVideoDirect(TARGET, file(5), { fetchImpl: elsewhere })).toEqual({
      ok: false,
      reason: 'rejected',
    });
    const refused = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 401 })),
    ) as unknown as typeof fetch;
    expect(await uploadVideoDirect(TARGET, file(5), { fetchImpl: refused })).toEqual({
      ok: false,
      reason: 'rejected',
    });
  });
});
