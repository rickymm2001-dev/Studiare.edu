import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/data/cloud/client', () => ({
  readCloudConfig: () => ({
    url: 'https://abc.supabase.co',
    publicKey: 'clave-publica-de-prueba-0000',
  }),
}));

import { fetchPlayback, isAllowedEmbedUrl, sendProgress } from './lessonVideo';

const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const GOOD = {
  mode: 'bunny',
  embedUrl:
    'https://player.mediadelivery.net/embed/123/0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b?token=abc&expires=1',
  expiresAt: '2026-12-20T16:05:00.000Z',
  part: 1,
  parts: [{ part: 1, title: '', durationSeconds: 600 }],
  durationSeconds: 600,
  watermark: { email: 'alumno@ejemplo.mx', code: 'A1B2C3D4' },
  resumeSeconds: 0,
  progressTracking: true,
  fallback: false,
  staff: false,
};

/** Una nube falsa. invoke devuelve lo que se le pida */
const cloudWith = (result: { data?: unknown; error?: unknown } | Error) =>
  ({
    functions: {
      invoke: vi.fn(() =>
        result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
      ),
    },
  }) as unknown as SupabaseClient;

const failure = (status: number, error: string) => ({
  error: { context: new Response(JSON.stringify({ error }), { status }) },
});

describe('isAllowedEmbedUrl', () => {
  it('solo acepta https de los dos reproductores que abre la política', () => {
    expect(isAllowedEmbedUrl(GOOD.embedUrl)).toBe(true);
    expect(isAllowedEmbedUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0')).toBe(
      true,
    );
    for (const url of [
      'http://player.mediadelivery.net/embed/1/2',
      'https://player.mediadelivery.net.malo.com/embed/1/2',
      'https://user:pass@player.mediadelivery.net/embed/1/2',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'javascript:alert(1)',
      'https://malo.com',
      '',
    ]) {
      expect(isAllowedEmbedUrl(url)).toBe(false);
    }
  });
});

describe('fetchPlayback', () => {
  it('con acceso devuelve la reproducción y llama a lesson-playback con la clase y la parte', async () => {
    const cloud = cloudWith({ data: GOOD });
    const result = await fetchPlayback(cloud, LESSON, 2);
    expect(result).toEqual({ ok: true, playback: GOOD });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- invoke es un vi.fn de la nube falsa
    expect(cloud.functions.invoke).toHaveBeenCalledWith('lesson-playback', {
      body: { lessonId: LESSON, part: 2 },
    });
  });

  it('sin acceso, sin dispositivo o sin video solo llega la razón', async () => {
    expect(await fetchPlayback(cloudWith(failure(403, 'no_access')), LESSON)).toEqual({
      ok: false,
      reason: 'no_access',
    });
    expect(await fetchPlayback(cloudWith(failure(403, 'device')), LESSON)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await fetchPlayback(cloudWith(failure(404, 'no_video')), LESSON)).toEqual({
      ok: false,
      reason: 'no_video',
    });
    expect(await fetchPlayback(cloudWith(failure(403, 'suspended')), LESSON)).toEqual({
      ok: false,
      reason: 'suspended',
    });
    expect(await fetchPlayback(cloudWith(failure(401, 'unauthorized')), LESSON)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await fetchPlayback(cloudWith(failure(503, 'not_configured')), LESSON)).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });

  it('pasado el tope de peticiones lo dice', async () => {
    expect(await fetchPlayback(cloudWith(failure(429, 'rate_limited')), LESSON)).toEqual({
      ok: false,
      reason: 'rate_limited',
    });
  });

  it('una respuesta rara, una dirección ajena o un fallo de red dan failed', async () => {
    expect(await fetchPlayback(cloudWith({ data: { mode: 'bunny' } }), LESSON)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(
      await fetchPlayback(
        cloudWith({ data: { ...GOOD, embedUrl: 'https://malo.com/embed' } }),
        LESSON,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await fetchPlayback(cloudWith(failure(502, 'unavailable')), LESSON)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await fetchPlayback(cloudWith(new Error('sin red')), LESSON)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('sendProgress', () => {
  it('manda enteros y nunca lanza', async () => {
    const cloud = cloudWith({ data: { recorded: true } });
    expect(
      await sendProgress(cloud, {
        lessonId: LESSON,
        part: 1,
        position: 30.7,
        delta: 15.2,
        duration: 600.9,
      }),
    ).toBe(true);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- invoke es un vi.fn de la nube falsa
    expect(cloud.functions.invoke).toHaveBeenCalledWith('lesson-progress', {
      body: { lessonId: LESSON, part: 1, position: 30, delta: 15, duration: 600 },
    });
    expect(
      await sendProgress(cloudWith(failure(403, 'no_access')), {
        lessonId: LESSON,
        part: 1,
        position: 1,
        delta: 1,
        duration: 1,
      }),
    ).toBe('no_access');
    expect(
      await sendProgress(cloudWith(new Error('x')), {
        lessonId: '1c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e63',
        part: 1,
        position: 1,
        delta: 1,
        duration: 1,
      }),
    ).toBe(false);
  });
});

describe('avisos que el servidor rechaza', () => {
  const OTHER = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const input = (lessonId: string, part = 1) => ({
    lessonId,
    part,
    position: 30,
    delta: 15,
    duration: 600,
  });
  const cloudOf = (invoke: ReturnType<typeof vi.fn>) =>
    ({
      functions: { invoke },
      auth: { getSession: vi.fn(() => Promise.resolve({ data: { session: null } })) },
    }) as unknown as SupabaseClient;

  it('con no_video deja de avisar de esa parte, y solo de esa, hasta la siguiente entrega', async () => {
    // La base todavía no cuenta esa parte. Sin esto cada aviso sería un error 404 más en la consola
    const invoke = vi.fn((name: string) =>
      Promise.resolve(name === 'lesson-progress' ? failure(404, 'no_video') : { data: GOOD }),
    );
    const cloud = cloudOf(invoke);
    expect(await sendProgress(cloud, input(OTHER))).toBe(false);
    expect(await sendProgress(cloud, input(OTHER))).toBe(false);
    expect(await sendProgress(cloud, { ...input(OTHER), keepalive: true })).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(1);
    // Otra parte de la misma clase y otra clase siguen avisando
    await sendProgress(cloud, input(OTHER, 2));
    await sendProgress(cloud, input('9c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f'));
    expect(invoke).toHaveBeenCalledTimes(3);
    // Al pedir de nuevo la reproducción de esa parte se vuelve a probar
    await fetchPlayback(cloud, OTHER, 1);
    await sendProgress(cloud, input(OTHER));
    expect(invoke.mock.calls.filter(([name]) => name === 'lesson-progress')).toHaveLength(4);
  });

  it('un acceso vencido o un dispositivo desplazado contesta la razón, y la repite sin volver a preguntar', async () => {
    const lessons = {
      no_access: '1c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e61',
      device: '1c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e62',
    } as const;
    for (const reason of ['no_access', 'device'] as const) {
      const invoke = vi.fn(() => Promise.resolve(failure(403, reason)));
      const cloud = cloudOf(invoke);
      expect(await sendProgress(cloud, input(lessons[reason]))).toBe(reason);
      expect(await sendProgress(cloud, input(lessons[reason]))).toBe(reason);
      expect(invoke).toHaveBeenCalledTimes(1);
    }
  });

  it('un fallo pasajero no apaga los avisos', async () => {
    const invoke = vi.fn(() => Promise.resolve(failure(500, 'failed')));
    const cloud = cloudOf(invoke);
    const lesson = '8b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e';
    expect(await sendProgress(cloud, input(lesson))).toBe(false);
    expect(await sendProgress(cloud, input(lesson))).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

describe('aviso final al cerrar la pestaña', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sale con fetch keepalive y el token de la última sesión conocida', async () => {
    const cloud = {
      functions: { invoke: vi.fn(() => Promise.resolve({ data: GOOD })) },
      auth: {
        getSession: vi.fn(() => Promise.resolve({ data: { session: { access_token: 'tok-1' } } })),
      },
    } as unknown as SupabaseClient;
    await fetchPlayback(cloud, LESSON);
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);
    const done = await sendProgress(cloud, {
      lessonId: LESSON,
      part: 1,
      position: 40.9,
      delta: 8,
      duration: 600,
      keepalive: true,
    });
    expect(done).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe('https://abc.supabase.co/functions/v1/lesson-progress');
    expect(call[1].keepalive).toBe(true);
    expect((call[1].headers as Record<string, string>).authorization).toBe('Bearer tok-1');
    expect(JSON.parse(call[1].body as string)).toEqual({
      lessonId: LESSON,
      part: 1,
      position: 40,
      delta: 8,
      duration: 600,
    });
  });
});
