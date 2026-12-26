import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import {
  BUNNY_API_HOST,
  PLAYBACK_TTL_MARGIN_SECONDS,
  PLAYBACK_TTL_MAX_SECONDS,
  PLAYBACK_TTL_MIN_SECONDS,
  UPLOAD_TTL_SECONDS,
  handleLessonPlayback,
  handleLessonProgress,
  handleLessonVideoStatus,
  handleLessonVideoUpload,
  playbackTtlSeconds,
  type PlaybackReply,
  type RpcResult,
  type UploadReply,
  type VideoDeps,
  type VideoEnv,
  type VideoStatusReply,
} from './video.ts';

const NOW = Date.parse('2026-12-20T16:00:00.000Z');
const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const VIDEO = '0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const NEW_VIDEO = '9a8b7c6d-1111-4222-8333-444455556666';
const LIBRARY = '123456';
const JOB = '7c1d2e3f-2222-4333-8444-555566667777';
const LIMITS = { maxBytes: 1000, extensions: ['mp4', 'mov'] };
const FILE = { fileName: 'clase.mp4', fileSize: 1000 };
// Valores de prueba. No son llaves de ninguna cuenta
const TOKEN_KEY = 'llave-de-token-de-prueba';
const API_KEY = 'llave-de-api-de-prueba';
const APP = 'https://app.ejemplo.mx';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const ENV: VideoEnv = {
  APP_URL: `${APP}/Studiare/`,
  STUDIARE_BUNNY_LIBRARY_ID: LIBRARY,
  STUDIARE_BUNNY_API_KEY: API_KEY,
  STUDIARE_BUNNY_TOKEN_KEY: TOKEN_KEY,
};

type Grant = Json;
const GRANT_BUNNY: Grant = {
  ok: true,
  mode: 'bunny',
  video_id: VIDEO,
  youtube_id: null,
  part: 1,
  duration_seconds: 600,
  parts: [{ part: 1, title: 'Parte uno', duration_seconds: 600 }],
  email: 'alumno@ejemplo.mx',
  watermark_code: 'A1B2C3D4',
  resume_seconds: 42,
  staff: false,
};

interface Harness {
  deps: VideoDeps;
  rpcCalls: { authorization: string; name: string; args: Json }[];
  serviceCalls: { name: string; args: Json }[];
  fetchCalls: { url: string; init: RequestInit | undefined }[];
  authCalls: (string | null)[];
}

/**
 * Un servidor falso. alumno-ok tiene acceso, alumno-sin no, y el token que no se reconoce es de nadie. Bunny es
 * un doble que contesta lo que se le pida con bunny
 */
function harness(
  options: {
    env?: VideoEnv;
    grant?: Grant;
    rpc?: (name: string, args: Json) => RpcResult;
    service?: (name: string, args: Json) => RpcResult;
    /** Lo que contesta lesson_video_limits. Sin él, LIMITS */
    limits?: RpcResult;
    bunny?: (url: string, init: RequestInit | undefined) => Response;
  } = {},
): Harness {
  const rpcCalls: Harness['rpcCalls'] = [];
  const serviceCalls: Harness['serviceCalls'] = [];
  const fetchCalls: Harness['fetchCalls'] = [];
  const authCalls: (string | null)[] = [];
  const deps: VideoDeps = {
    env: options.env ?? ENV,
    now: () => NOW,
    log: () => undefined,
    fetch: ((url: string, init?: RequestInit) => {
      fetchCalls.push({ url, init });
      return Promise.resolve(
        options.bunny?.(url, init) ??
          new Response(JSON.stringify({ guid: NEW_VIDEO }), { status: 200 }),
      );
    }) as typeof fetch,
    authenticate: (authorization) => {
      authCalls.push(authorization);
      return Promise.resolve(
        authorization === 'Bearer sesion-valida'
          ? { id: 'user-1', email: 'alumno@ejemplo.mx' }
          : null,
      );
    },
    rpc: (authorization, name, args) => {
      rpcCalls.push({ authorization, name, args });
      if (options.rpc) return Promise.resolve(options.rpc(name, args));
      if (name === 'lesson_playback_grant') {
        return Promise.resolve({ ok: true, data: options.grant ?? GRANT_BUNNY });
      }
      return Promise.resolve({ ok: true, data: true });
    },
    serviceRpc: (name, args) => {
      serviceCalls.push({ name, args });
      if (name === 'lesson_video_limits' && !options.limits) {
        return Promise.resolve({ ok: true, data: LIMITS });
      }
      if (name === 'lesson_video_limits') return Promise.resolve(options.limits as RpcResult);
      return Promise.resolve(
        options.service ? options.service(name, args) : { ok: true, data: JOB },
      );
    },
  };
  return { deps, rpcCalls, serviceCalls, fetchCalls, authCalls };
}

const post = (body: unknown, token: string | null = 'Bearer sesion-valida', origin = APP) =>
  new Request('https://proyecto.supabase.co/functions/v1/x', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      ...(token === null ? {} : { authorization: token }),
    },
    body: JSON.stringify(body),
  });

const read = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe('lesson-playback', () => {
  it('con acceso devuelve la dirección firmada, que vence al terminar la parte más el margen', async () => {
    const h = harness();
    const response = await handleLessonPlayback(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as PlaybackReply;
    // La parte dura 600 segundos, así que la dirección vale 10 minutos de video más 30 de margen
    const expires = Math.floor(NOW / 1000) + 600 + PLAYBACK_TTL_MARGIN_SECONDS;
    const url = new URL(body.embedUrl);
    expect(url.origin).toBe('https://player.mediadelivery.net');
    expect(url.pathname).toBe(`/embed/${LIBRARY}/${VIDEO}`);
    expect(url.searchParams.get('expires')).toBe(String(expires));
    // La fórmula documentada. SHA256 de llave de token, id del video y vencimiento, sin separadores
    expect(url.searchParams.get('token')).toBe(sha(`${TOKEN_KEY}${VIDEO}${String(expires)}`));
    expect(body.expiresAt).toBe(new Date(expires * 1000).toISOString());
    expect(body).toMatchObject({
      mode: 'bunny',
      part: 1,
      watermark: { email: 'alumno@ejemplo.mx', code: 'A1B2C3D4' },
      resumeSeconds: 42,
      progressTracking: true,
      fallback: false,
      staff: false,
    });
    // Ni la llave de token ni la de la API salen en la respuesta
    const text = JSON.stringify(body);
    expect(text).not.toContain(TOKEN_KEY);
    expect(text).not.toContain(API_KEY);
  });

  it('una clase larga no se corta, sin duración vale el tope y nunca pasa de 6 horas', async () => {
    const signedFor = async (duration: number | null) => {
      const h = harness({ grant: { ...GRANT_BUNNY, duration_seconds: duration } });
      const body = (await (
        await handleLessonPlayback(post({ lessonId: LESSON }), h.deps)
      ).json()) as PlaybackReply;
      const expires = Number(new URL(body.embedUrl).searchParams.get('expires'));
      expect(body.expiresAt).toBe(new Date(expires * 1000).toISOString());
      return expires - Math.floor(NOW / 1000);
    };
    // Una parte de hora y media queda cubierta completa, con su margen para pausas
    expect(await signedFor(5400)).toBe(5400 + PLAYBACK_TTL_MARGIN_SECONDS);
    expect(await signedFor(null)).toBe(PLAYBACK_TTL_MAX_SECONDS);
    expect(await signedFor(10 * 3600)).toBe(PLAYBACK_TTL_MAX_SECONDS);
  });

  it('playbackTtlSeconds pone el piso, el margen y el tope', () => {
    expect(PLAYBACK_TTL_MIN_SECONDS).toBe(15 * 60);
    expect(PLAYBACK_TTL_MARGIN_SECONDS).toBe(30 * 60);
    expect(PLAYBACK_TTL_MAX_SECONDS).toBe(6 * 3600);
    expect(playbackTtlSeconds(60)).toBe(60 + PLAYBACK_TTL_MARGIN_SECONDS);
    expect(playbackTtlSeconds(600.4)).toBe(601 + PLAYBACK_TTL_MARGIN_SECONDS);
    expect(playbackTtlSeconds(PLAYBACK_TTL_MAX_SECONDS)).toBe(PLAYBACK_TTL_MAX_SECONDS);
    // Lo que no es una duración vale el tope, nunca un vencimiento en el pasado ni de cero
    for (const value of [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(playbackTtlSeconds(value)).toBe(PLAYBACK_TTL_MAX_SECONDS);
    }
    for (const value of [1, 900, 3600, 20_000, 50_000]) {
      const ttl = playbackTtlSeconds(value);
      expect(ttl).toBeGreaterThanOrEqual(PLAYBACK_TTL_MIN_SECONDS);
      expect(ttl).toBeLessThanOrEqual(PLAYBACK_TTL_MAX_SECONDS);
    }
  });

  it('llama a la base con el token del alumno y no con otra llave', async () => {
    const h = harness();
    await handleLessonPlayback(post({ lessonId: LESSON, part: 2 }), h.deps);
    expect(h.authCalls).toEqual(['Bearer sesion-valida']);
    expect(h.rpcCalls).toEqual([
      {
        authorization: 'Bearer sesion-valida',
        name: 'lesson_playback_grant',
        args: { p_lesson: LESSON, p_part: 2 },
      },
    ]);
  });

  it('sin acceso no devuelve el id del video ni ninguna dirección', async () => {
    const h = harness({ grant: { ok: false, reason: 'no_access' } });
    const response = await handleLessonPlayback(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(403);
    const text = await response.clone().text();
    expect(await read(response)).toEqual({ error: 'no_access' });
    expect(text).not.toContain(VIDEO);
    expect(text).not.toMatch(/mediadelivery|embed|token|expires|youtube/i);
    // Ni siquiera se firmó nada
    expect(h.fetchCalls).toEqual([]);
  });

  it('un dispositivo que no es el activo recibe device, y una clase sin video recibe 404', async () => {
    const device = await handleLessonPlayback(
      post({ lessonId: LESSON }),
      harness({ grant: { ok: false, reason: 'device' } }).deps,
    );
    expect(device.status).toBe(403);
    expect(await read(device)).toEqual({ error: 'device' });
    const none = await handleLessonPlayback(
      post({ lessonId: LESSON }),
      harness({ grant: { ok: false, reason: 'no_video' } }).deps,
    );
    expect(none.status).toBe(404);
  });

  it('una cuenta suspendida recibe suspended con 403 y nada del video', async () => {
    const h = harness({ grant: { ok: false, reason: 'suspended' } });
    const response = await handleLessonPlayback(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(403);
    const text = await response.clone().text();
    expect(await read(response)).toEqual({ error: 'suspended' });
    expect(text).not.toContain(VIDEO);
    expect(text).not.toMatch(/mediadelivery|embed|token|expires|youtube/i);
    expect(h.fetchCalls).toEqual([]);
  });

  it('sin sesión contesta 401, ni siquiera llama a la base y no trae nada del video', async () => {
    for (const token of [null, 'Bearer token-que-nadie-reconoce', 'Basic abc']) {
      const h = harness();
      const response = await handleLessonPlayback(post({ lessonId: LESSON }, token), h.deps);
      expect(response.status).toBe(401);
      expect(await response.text()).not.toContain(VIDEO);
      expect(h.rpcCalls).toEqual([]);
    }
  });

  it('en el plan de respaldo con YouTube devuelve ese modo con su bandera, detrás del mismo candado', async () => {
    const youtube: Grant = {
      ...GRANT_BUNNY,
      mode: 'youtube',
      video_id: null,
      youtube_id: 'dQw4w9WgXcQ',
    };
    const h = harness({ grant: youtube, env: { ...ENV, STUDIARE_BUNNY_TOKEN_KEY: undefined } });
    const body = (await (
      await handleLessonPlayback(post({ lessonId: LESSON }), h.deps)
    ).json()) as PlaybackReply;
    expect(body).toMatchObject({
      mode: 'youtube',
      fallback: true,
      // En YouTube también se avisa de lo visto, con la misma función y los mismos topes de la base
      progressTracking: true,
      expiresAt: null,
    });
    expect(body.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&iv_load_policy=3',
    );
    // Sin acceso, YouTube tampoco sale
    const denied = await handleLessonPlayback(
      post({ lessonId: LESSON }),
      harness({ grant: { ok: false, reason: 'no_access' } }).deps,
    );
    expect(await denied.text()).not.toContain('dQw4w9WgXcQ');
  });

  it('rechaza un id de YouTube o de Bunny con forma rara que viniera de la base', async () => {
    const badYoutube = harness({
      grant: { ...GRANT_BUNNY, mode: 'youtube', video_id: null, youtube_id: 'x"><script>' },
    });
    expect((await handleLessonPlayback(post({ lessonId: LESSON }), badYoutube.deps)).status).toBe(
      502,
    );
    const badBunny = harness({ grant: { ...GRANT_BUNNY, video_id: '../../otro' } });
    expect((await handleLessonPlayback(post({ lessonId: LESSON }), badBunny.deps)).status).toBe(
      502,
    );
  });

  it('sin los secretos de Bunny contesta not_configured y sin ellos no firma nada', async () => {
    const h = harness({ env: { ...ENV, STUDIARE_BUNNY_TOKEN_KEY: undefined } });
    const response = await handleLessonPlayback(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(503);
    expect(await read(response)).toEqual({ error: 'not_configured' });
  });

  it('valida el cuerpo', async () => {
    for (const body of [
      {},
      { lessonId: 'no-es-un-id' },
      { lessonId: LESSON, part: 0 },
      { lessonId: LESSON, part: 1.5 },
      { lessonId: LESSON, part: 21 },
    ]) {
      const response = await handleLessonPlayback(post(body), harness().deps);
      expect(response.status).toBe(400);
    }
  });

  it('un fallo de la base es 502 y una sesión que la base rechaza es 403, sin detalles', async () => {
    const down = await handleLessonPlayback(
      post({ lessonId: LESSON }),
      harness({ rpc: () => ({ ok: false, status: 500, code: 'XX000' }) }).deps,
    );
    expect(down.status).toBe(502);
    const denied = await handleLessonPlayback(
      post({ lessonId: LESSON }),
      harness({ rpc: () => ({ ok: false, status: 403, code: '42501' }) }).deps,
    );
    expect(denied.status).toBe(403);
  });

  it('CORS. Contesta el preflight, solo permite el origen de la app y no acepta GET', async () => {
    const h = harness();
    const preflight = await handleLessonPlayback(
      new Request('https://proyecto.supabase.co/functions/v1/x', {
        method: 'OPTIONS',
        headers: { origin: APP },
      }),
      h.deps,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(APP);
    const other = await handleLessonPlayback(
      post({ lessonId: LESSON }, 'Bearer sesion-valida', 'https://malo.com'),
      h.deps,
    );
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
    const get = await handleLessonPlayback(
      new Request('https://proyecto.supabase.co/functions/v1/x'),
      h.deps,
    );
    expect(get.status).toBe(405);
  });
});

describe('lesson-progress', () => {
  it('manda a la base lo que avisa el reproductor, con el token del alumno', async () => {
    const h = harness({
      rpc: () => ({
        ok: true,
        data: { ok: true, recorded: true, watched_seconds: 30, max_position_seconds: 30 },
      }),
    });
    const response = await handleLessonProgress(
      post({ lessonId: LESSON, part: 1, position: 30, delta: 15, duration: 600 }),
      h.deps,
    );
    expect(response.status).toBe(200);
    expect(await read(response)).toEqual({
      recorded: true,
      watchedSeconds: 30,
      maxPositionSeconds: 30,
    });
    expect(h.rpcCalls[0]).toEqual({
      authorization: 'Bearer sesion-valida',
      name: 'record_lesson_progress',
      args: { p_lesson: LESSON, p_part: 1, p_position: 30, p_delta: 15, p_duration: 600 },
    });
  });

  it('sin sesión, con datos negativos o con un tope pasado, no llega a la base', async () => {
    const h = harness();
    expect(
      (await handleLessonProgress(post({ lessonId: LESSON, position: 1, delta: 1 }, null), h.deps))
        .status,
    ).toBe(401);
    for (const body of [
      { lessonId: LESSON, position: -1, delta: 1 },
      { lessonId: LESSON, position: 1, delta: -1 },
      { lessonId: LESSON, position: 1, delta: 99999 },
      { lessonId: LESSON, position: 'uno', delta: 1 },
      { lessonId: 'x', position: 1, delta: 1 },
    ]) {
      expect((await handleLessonProgress(post(body), h.deps)).status).toBe(400);
    }
    expect(h.rpcCalls).toEqual([]);
  });

  it('sin acceso contesta 403 con la razón', async () => {
    const h = harness({ rpc: () => ({ ok: true, data: { ok: false, reason: 'no_access' } }) });
    const response = await handleLessonProgress(
      post({ lessonId: LESSON, position: 1, delta: 1 }),
      h.deps,
    );
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: 'no_access' });
  });

  it('una clase de YouTube avisa por el mismo camino, y sin la migración nueva contesta 404 con no_video', async () => {
    // El aviso no dice de qué modo es la clase. La base decide con lo que tiene guardado y topa igual
    const accepted = harness({
      rpc: () => ({
        ok: true,
        data: { ok: true, recorded: true, watched_seconds: 60, max_position_seconds: 500 },
      }),
    });
    const ok = await handleLessonProgress(
      post({ lessonId: LESSON, part: 1, position: 500, delta: 500, duration: 900 }),
      accepted.deps,
    );
    expect(ok.status).toBe(200);
    // Lo que queda guardado es lo que topó la base, no lo que dijo el navegador
    expect(await read(ok)).toEqual({ recorded: true, watchedSeconds: 60, maxPositionSeconds: 500 });

    // Con la base anterior a 20270121000009 una parte de YouTube no es un video para record_lesson_progress
    const old = harness({ rpc: () => ({ ok: true, data: { ok: false, reason: 'no_video' } }) });
    const refused = await handleLessonProgress(
      post({ lessonId: LESSON, part: 1, position: 30, delta: 15, duration: 900 }),
      old.deps,
    );
    expect(refused.status).toBe(404);
    expect(await read(refused)).toEqual({ error: 'no_video' });
  });
});

describe('lesson-video-upload', () => {
  it('crea el video en Bunny, guarda el id con la sesión del instructor y firma la subida directa', async () => {
    const h = harness();
    const response = await handleLessonVideoUpload(
      post({ lessonId: LESSON, part: 2, title: 'Mediastino', ...FILE }),
      h.deps,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as UploadReply;
    const expires = Math.floor(NOW / 1000) + UPLOAD_TTL_SECONDS;
    expect(UPLOAD_TTL_SECONDS).toBeGreaterThanOrEqual(3600);
    expect(body.videoId).toBe(NEW_VIDEO);
    expect(body.tus.endpoint).toBe('https://video.bunnycdn.com/tusupload');
    expect(body.tus.headers).toEqual({
      AuthorizationSignature: sha(`${LIBRARY}${API_KEY}${String(expires)}${NEW_VIDEO}`),
      AuthorizationExpire: String(expires),
      VideoId: NEW_VIDEO,
      LibraryId: LIBRARY,
    });
    // Un solo llamado a Bunny, con la llave en el encabezado y el título en el cuerpo
    expect(h.fetchCalls).toHaveLength(1);
    expect(h.fetchCalls[0]?.url).toBe(`${BUNNY_API_HOST}/library/${LIBRARY}/videos`);
    expect((h.fetchCalls[0]?.init?.headers as Record<string, string>).AccessKey).toBe(API_KEY);
    expect(JSON.parse(h.fetchCalls[0]?.init?.body as string)).toEqual({ title: 'Mediastino' });
    // Primero se pregunta quién puede, con el token del instructor. El id se guarda con la llave de servicio, a
    // nombre de ese usuario, y la sesión del navegador nunca escribe el id del video
    expect(h.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);
    expect(h.rpcCalls.every((call) => call.authorization === 'Bearer sesion-valida')).toBe(true);
    expect(h.serviceCalls.map((call) => call.name)).toEqual([
      'lesson_video_limits',
      'register_lesson_video',
    ]);
    // La página recibe de cuál subida se habla, para seguirla si se corta
    expect(body.job).toBe(JOB);
    expect(h.serviceCalls[1]?.args).toEqual({
      p_user: 'user-1',
      p_lesson: LESSON,
      p_part: 2,
      p_video_id: NEW_VIDEO,
      p_title: 'Mediastino',
    });
    // La llave de la API no sale
    expect(JSON.stringify(body)).not.toContain(API_KEY);
  });

  it('sin título la subida se acepta. Bunny recibe un nombre de respaldo y la parte se guarda sin título', async () => {
    // El panel del instructor manda el título vacío, para que el alumno vea «Parte N» y no el nombre de la clase
    // repetido en cada parte
    const h = harness();
    const response = await handleLessonVideoUpload(
      post({ lessonId: LESSON, part: 2, title: '', ...FILE }),
      h.deps,
    );
    expect(response.status).toBe(200);
    expect(JSON.parse(h.fetchCalls[0]?.init?.body as string)).toEqual({
      title: `Clase ${LESSON} parte 2`,
    });
    expect(h.serviceCalls[1]?.args).toMatchObject({ p_part: 2, p_title: '' });
  });

  it('quien no administra la clase no gasta una llamada a Bunny', async () => {
    const h = harness({ rpc: () => ({ ok: true, data: false }) });
    const response = await handleLessonVideoUpload(post({ lessonId: LESSON, ...FILE }), h.deps);
    expect(response.status).toBe(403);
    expect(h.fetchCalls).toEqual([]);
    expect(h.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);
  });

  it('sin sesión contesta 401 y no llama a nada', async () => {
    const h = harness();
    const response = await handleLessonVideoUpload(
      post({ lessonId: LESSON, ...FILE }, null),
      h.deps,
    );
    expect(response.status).toBe(401);
    expect(h.fetchCalls).toEqual([]);
    expect(h.rpcCalls).toEqual([]);
  });

  it('si Bunny falla no se guarda nada, y si guardar falla se borra el video huérfano', async () => {
    const down = harness({ bunny: () => new Response('error', { status: 500 }) });
    expect(
      (await handleLessonVideoUpload(post({ lessonId: LESSON, ...FILE }), down.deps)).status,
    ).toBe(502);
    expect(down.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);

    const orphan = harness({ service: () => ({ ok: false, status: 500, code: 'XX000' }) });
    const response = await handleLessonVideoUpload(
      post({ lessonId: LESSON, ...FILE }),
      orphan.deps,
    );
    expect(response.status).toBe(502);
    expect(orphan.fetchCalls.map((call) => call.init?.method)).toEqual(['POST', 'DELETE']);
    expect(orphan.fetchCalls[1]?.url).toBe(
      `${BUNNY_API_HOST}/library/${LIBRARY}/videos/${NEW_VIDEO}`,
    );
  });

  it('sin los secretos de Bunny contesta not_configured, y un guid raro de Bunny se rechaza', async () => {
    const none = harness({ env: { ...ENV, STUDIARE_BUNNY_API_KEY: undefined } });
    expect(
      (await handleLessonVideoUpload(post({ lessonId: LESSON, ...FILE }), none.deps)).status,
    ).toBe(503);
    const weird = harness({
      bunny: () => new Response(JSON.stringify({ guid: '../x' }), { status: 200 }),
    });
    expect(
      (await handleLessonVideoUpload(post({ lessonId: LESSON, ...FILE }), weird.deps)).status,
    ).toBe(502);
    expect(weird.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);
  });

  it('un archivo de más, de otro tipo o sin su tamaño se rechaza antes de crear nada en Bunny', async () => {
    const cases: [Json, number, string][] = [
      [{ fileName: 'clase.mp4', fileSize: 1001 }, 413, 'too_large'],
      [{ fileName: 'apuntes.pdf', fileSize: 10 }, 415, 'type'],
      [{ fileName: 'clase', fileSize: 10 }, 415, 'type'],
      [{ fileName: 'clase.mp4' }, 400, 'invalid'],
      [{ fileSize: 10 }, 415, 'type'],
      [{ fileName: 'clase.mp4', fileSize: null }, 400, 'invalid'],
      [{ fileName: 'clase.mp4', fileSize: 0 }, 400, 'invalid'],
      [{ fileName: 'clase.mp4', fileSize: '10' }, 400, 'invalid'],
    ];
    for (const [file, status, error] of cases) {
      const h = harness();
      const response = await handleLessonVideoUpload(post({ lessonId: LESSON, ...file }), h.deps);
      expect(response.status).toBe(status);
      expect(await read(response)).toEqual({ error });
      expect(h.fetchCalls).toEqual([]);
    }
    // En mayúsculas también vale
    const upper = harness();
    const ok = post({ lessonId: LESSON, fileName: 'CLASE.MOV', fileSize: 1 });
    expect((await handleLessonVideoUpload(ok, upper.deps)).status).toBe(200);
  });

  it('la página de antes, que no manda ni el nombre ni el tamaño, sigue subiendo y queda en el registro', async () => {
    const h = harness();
    const logs: string[] = [];
    const deps = { ...h.deps, log: (message: string) => logs.push(message) };
    const response = await handleLessonVideoUpload(post({ lessonId: LESSON, part: 1 }), deps);
    expect(response.status).toBe(200);
    expect(logs.join(' ')).toContain('no dijo el nombre ni el tamaño');
  });

  it('sin saber el tope no se acepta nada', async () => {
    for (const limits of [
      { ok: false, status: 404, code: 'PGRST202' },
      { ok: true, data: { maxBytes: 'mucho', extensions: ['mp4'] } },
      { ok: true, data: { maxBytes: 10, extensions: [] } },
    ] satisfies RpcResult[]) {
      const h = harness({ limits });
      const response = await handleLessonVideoUpload(post({ lessonId: LESSON, ...FILE }), h.deps);
      expect(response.status).toBe(502);
      expect(h.fetchCalls).toEqual([]);
    }
  });

  const resume = (h: Harness, body: Json = {}) =>
    handleLessonVideoUpload(
      post({ lessonId: LESSON, part: 1, action: 'resume', job: JOB, ...body }),
      h.deps,
    );
  const open = (startedAt: number) => () =>
    ({ ok: true, data: { video_id: NEW_VIDEO, part: 3, started_at: startedAt } }) as RpcResult;

  it('seguir una subida cortada firma el mismo video, sin crear otro y sin alargar el plazo', async () => {
    const startedAt = Math.floor(NOW / 1000) - 3600;
    const h = harness({ service: open(startedAt) });
    const response = await resume(h);
    expect(response.status).toBe(200);
    const body = (await response.json()) as UploadReply;
    const expires = startedAt + UPLOAD_TTL_SECONDS;
    expect(body).toMatchObject({ job: JOB, part: 3, videoId: NEW_VIDEO });
    expect(body.tus.headers).toEqual({
      AuthorizationSignature: sha(`${LIBRARY}${API_KEY}${String(expires)}${NEW_VIDEO}`),
      AuthorizationExpire: String(expires),
      VideoId: NEW_VIDEO,
      LibraryId: LIBRARY,
    });
    expect(h.fetchCalls).toEqual([]);
    expect(h.serviceCalls).toEqual([
      { name: 'resume_lesson_video', args: { p_user: 'user-1', p_lesson: LESSON, p_job: JOB } },
    ]);
  });

  it('lo vencido, lo cerrado y lo ajeno no se vuelve a firmar', async () => {
    const late = await resume(
      harness({ service: open(Math.floor(NOW / 1000) - UPLOAD_TTL_SECONDS + 30) }),
    );
    expect(late.status).toBe(409);
    expect(await read(late)).toEqual({ error: 'expired' });
    const closed = await resume(
      harness({ service: () => ({ ok: false, status: 400, code: '22023' }) }),
    );
    expect(closed.status).toBe(409);
    expect(await read(closed)).toEqual({ error: 'conflict' });
    const denied = harness({ rpc: () => ({ ok: true, data: false }) });
    expect((await resume(denied)).status).toBe(403);
    expect(denied.serviceCalls).toEqual([]);
    expect((await resume(harness(), { job: 'x' })).status).toBe(400);
  });
});

describe('lesson-video-status', () => {
  /** Una subida guardada en una base falsa que resuelve igual que settle_lesson_video, sin la regla de la duración */
  const world = (options: {
    status?: string;
    bunny?: () => Response;
    settleTo?: string;
    env?: VideoEnv;
    allowed?: boolean;
    /** El video de Bunny que había antes del que se ve */
    previous?: string;
    /** Conserva su video de YouTube */
    youtube?: boolean;
  }) => {
    const job = {
      job: 'job-1',
      part: 1,
      video_id: NEW_VIDEO,
      status: options.status ?? 'processing',
      expected_seconds: 600,
      measured_seconds: null as number | null,
      previous_video_id: options.previous ?? null,
      can_restore: options.previous !== undefined,
      can_youtube: options.youtube ?? false,
    };
    const h = harness({
      env: options.env ?? ENV,
      rpc: () => ({ ok: true, data: options.allowed ?? true }),
      bunny: options.bunny ?? (() => video(4, { length: 601 })),
      service: (name, args) => {
        if (name === 'lesson_video_jobs_read') return { ok: true, data: [{ ...job }] };
        if (name === 'settle_lesson_video') {
          job.status =
            args.p_outcome === 'ready' ? (options.settleTo ?? 'live') : String(args.p_outcome);
          job.measured_seconds = args.p_seconds as number | null;
          return { ok: true, data: job.status };
        }
        if (name === 'restore_lesson_video') {
          const known =
            args.p_previous === null ? job.can_youtube : args.p_previous === job.previous_video_id;
          if (!known) return { ok: false, status: 400, code: '22023' };
          Object.assign(job, { previous_video_id: null, can_restore: false });
          if (args.p_previous === null) job.can_youtube = false;
          if (job.status === 'live') job.status = 'reverted';
          return { ok: true, data: 'reverted' };
        }
        return { ok: false, status: 404, code: 'PGRST202' };
      },
    });
    return { h, job };
  };
  const video = (status: number, extra: Json = {}) =>
    new Response(JSON.stringify({ guid: NEW_VIDEO, status, ...extra }), { status: 200 });
  const ask = (h: Harness, body: Json = {}) =>
    handleLessonVideoStatus(post({ lessonId: LESSON, job: 'job-1', ...body }), h.deps);
  const names = (h: Harness) => h.serviceCalls.map((call) => call.name);

  it('mientras Bunny procesa no cambia nada y dice cuánto lleva, sin el id del video', async () => {
    const { h } = world({ bunny: () => video(3, { encodeProgress: 40, length: 601 }) });
    const response = await ask(h);
    expect(response.status).toBe(200);
    const body = (await response.json()) as VideoStatusReply;
    expect(body).toEqual({
      parts: [
        {
          job: 'job-1',
          part: 1,
          state: 'processing',
          progress: 40,
          expectedSeconds: 600,
          measuredSeconds: null,
          canRestore: false,
          canYoutube: false,
        },
      ],
      checked: true,
    });
    expect(names(h)).toEqual(['lesson_video_jobs_read']);
    expect(JSON.stringify(body)).not.toContain(NEW_VIDEO);
    expect(JSON.stringify(body)).not.toContain(API_KEY);
    expect(h.fetchCalls[0]?.url).toBe(`${BUNNY_API_HOST}/library/${LIBRARY}/videos/${NEW_VIDEO}`);
  });

  it('cuando Bunny terminó hace el cambio con la duración que midió', async () => {
    const { h } = world({});
    const body = (await (await ask(h)).json()) as VideoStatusReply;
    expect(body.parts[0]).toMatchObject({ state: 'live', measuredSeconds: 601 });
    expect(h.serviceCalls[1]).toEqual({
      name: 'settle_lesson_video',
      args: {
        p_user: 'user-1',
        p_job: 'job-1',
        p_outcome: 'ready',
        p_seconds: 601,
        p_confirm: false,
      },
    });
  });

  it('subido, procesando, codificando y los estados nuevos no cuentan como terminado', async () => {
    for (const status of [1, 2, 3, 7, 8, 99]) {
      const { h } = world({ bunny: () => video(status) });
      const body = (await (await ask(h)).json()) as VideoStatusReply;
      expect(body.parts[0]?.state, String(status)).toBe('processing');
      expect(names(h), String(status)).toEqual(['lesson_video_jobs_read']);
    }
    const { h } = world({ bunny: () => video(0) });
    const body = (await (await ask(h)).json()) as VideoStatusReply;
    expect(body.parts[0]?.state).toBe('waiting');
  });

  it('si Bunny no pudo queda fallido. Si no contesta no se toca nada', async () => {
    for (const bunny of [() => video(5), () => video(6)]) {
      const { h, job } = world({ bunny });
      await ask(h);
      expect(job.status).toBe('failed');
    }
    const down = world({ bunny: () => new Response('', { status: 500 }) });
    const body = (await (await ask(down.h)).json()) as VideoStatusReply;
    expect(body).toMatchObject({ checked: false, parts: [{ state: 'processing' }] });
    expect(down.job.status).toBe('processing');
    const none = world({ env: { ...ENV, STUDIARE_BUNNY_API_KEY: '' } });
    expect(await (await ask(none.h)).json()).toMatchObject({ checked: false });
    expect(none.h.fetchCalls).toEqual([]);
  });

  it('lo que Bunny no encuentra se ve fallido pero se vuelve a revisar, por si la biblioteca estaba mal puesta', async () => {
    let fixed = false;
    const { h, job } = world({
      bunny: () => (fixed ? video(4, { length: 601 }) : new Response('', { status: 404 })),
    });
    const lost = (await (await ask(h)).json()) as VideoStatusReply;
    expect(lost.parts[0]?.state).toBe('failed');
    expect(job.status).toBe('processing');
    expect(names(h)).toEqual(['lesson_video_jobs_read']);
    fixed = true;
    const found = (await (await ask(h)).json()) as VideoStatusReply;
    expect(found.parts[0]?.state).toBe('live');
  });

  it('una duración que no cuadra espera, y confirmar vuelve a preguntarle a Bunny antes del cambio', async () => {
    const { h, job } = world({ settleTo: 'review' });
    const first = (await (await ask(h)).json()) as VideoStatusReply;
    expect(first.parts[0]?.state).toBe('review');
    const again = world({ status: 'review' });
    await ask(again.h, { action: 'confirm', part: 1 });
    expect(again.job.status).toBe('live');
    expect(again.h.fetchCalls).toHaveLength(1);
    expect(again.h.serviceCalls[1]?.args).toMatchObject({ p_outcome: 'ready', p_confirm: true });
    // Todavía sin terminar, el sí no alcanza
    const early = world({ status: 'review', bunny: () => video(3) });
    expect((await ask(early.h, { action: 'confirm', part: 1 })).status).toBe(409);
    expect(early.job.status).toBe('review');
    expect(job.status).toBe('review');
  });

  it('no cancela ni confirma ni regresa la subida de otra persona', async () => {
    // La subida vigente es job-1. Quien decide vio otra, o no sabe cuál es
    for (const job of ['job-0', undefined]) {
      for (const [action, status] of [
        ['cancel', 'processing'],
        ['confirm', 'review'],
        ['restore', 'live'],
        ['youtube', 'live'],
      ]) {
        const { h, job: stored } = world({ status, previous: VIDEO, youtube: true });
        const response = await ask(h, { action, part: 1, job });
        expect(response.status, action).toBe(409);
        expect(names(h), action).toEqual(['lesson_video_jobs_read']);
        expect(stored.status, action).toBe(status);
        expect(h.fetchCalls, action).toEqual([]);
      }
    }
    // Quien corta su propia subida manda el id que se le firmó. Si ya hay otra encima no la toca
    const own = world({});
    expect(
      (await ask(own.h, { action: 'cancel', part: 1, job: null, videoId: NEW_VIDEO })).status,
    ).toBe(200);
    expect(own.job.status).toBe('canceled');
    const other = world({});
    expect(
      (await ask(other.h, { action: 'cancel', part: 1, job: null, videoId: VIDEO })).status,
    ).toBe(409);
    expect(other.job.status).toBe('processing');
    // Ese id solo sirve para cancelar
    const confirm = world({ status: 'review' });
    expect(
      (await ask(confirm.h, { action: 'confirm', part: 1, job: null, videoId: NEW_VIDEO })).status,
    ).toBe(409);
  });

  it('sin duración medida no entra ni con un sí, y vuelve a preguntar por ella al revisar', async () => {
    const blind = world({ status: 'review', bunny: () => video(4) });
    const refused = await ask(blind.h, { action: 'confirm', part: 1 });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'no_duration' });
    expect(names(blind.h)).toEqual(['lesson_video_jobs_read']);
    // Revisar otra vez sin novedad no escribe nada
    await ask(blind.h);
    expect(names(blind.h)).not.toContain('settle_lesson_video');
    const later = world({ status: 'review', bunny: () => video(4, { length: 600 }) });
    const body = (await (await ask(later.h)).json()) as VideoStatusReply;
    expect(body.parts[0]).toMatchObject({ state: 'live', measuredSeconds: 600 });
    expect(later.h.serviceCalls[1]?.args).toMatchObject({ p_seconds: 600, p_confirm: false });
  });

  it('regresa al Bunny anterior y de ahí a YouTube, también con otra subida encima', async () => {
    const back = world({ status: 'live', previous: VIDEO, youtube: true });
    const first = await (await ask(back.h, { action: 'restore', part: 1 })).text();
    expect((JSON.parse(first) as VideoStatusReply).parts[0]).toMatchObject({
      state: 'reverted',
      canRestore: false,
      canYoutube: true,
    });
    expect(first).not.toContain(VIDEO);
    expect(back.h.fetchCalls[0]?.url).toBe(`${BUNNY_API_HOST}/library/${LIBRARY}/videos/${VIDEO}`);
    expect(back.h.serviceCalls[1]).toMatchObject({
      name: 'restore_lesson_video',
      args: { p_part: 1, p_previous: VIDEO },
    });
    const second = (await (
      await ask(back.h, { action: 'youtube', part: 1 })
    ).json()) as VideoStatusReply;
    expect(second.parts[0]?.canYoutube).toBe(false);
    expect((await ask(back.h, { action: 'youtube', part: 1 })).status).toBe(409);

    const covered = world({ status: 'processing', youtube: true, bunny: () => video(3) });
    const body = (await (
      await ask(covered.h, { action: 'youtube', part: 1 })
    ).json()) as VideoStatusReply;
    expect(body.parts[0]).toMatchObject({ state: 'processing', canYoutube: false });
  });

  it('no regresa a un video que Bunny ya no tiene, y YouTube no depende de Bunny', async () => {
    const gone = world({
      status: 'live',
      previous: VIDEO,
      youtube: true,
      bunny: () => new Response('', { status: 404 }),
    });
    const refused = await ask(gone.h, { action: 'restore', part: 1 });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'previous_gone' });
    expect(names(gone.h)).toEqual(['lesson_video_jobs_read']);
    expect(gone.job.status).toBe('live');
    expect((await ask(gone.h, { action: 'youtube', part: 1 })).status).toBe(200);

    const down = world({
      status: 'live',
      previous: VIDEO,
      bunny: () => new Response('', { status: 500 }),
    });
    expect((await ask(down.h, { action: 'restore', part: 1 })).status).toBe(502);
    expect(names(down.h)).toEqual(['lesson_video_jobs_read']);
    const none = world({
      status: 'live',
      previous: VIDEO,
      youtube: true,
      env: { ...ENV, STUDIARE_BUNNY_API_KEY: '' },
    });
    expect((await ask(none.h, { action: 'restore', part: 1 })).status).toBe(503);
    expect((await ask(none.h, { action: 'youtube', part: 1 })).status).toBe(200);
  });

  it('cancela lo pendiente, y contesta conflict si no hay qué', async () => {
    const nothing = world({ status: 'processing' });
    expect((await ask(nothing.h, { action: 'restore', part: 1 })).status).toBe(409);
    expect((await ask(nothing.h, { action: 'youtube', part: 1 })).status).toBe(409);
    const stop = world({});
    expect(await (await ask(stop.h, { action: 'cancel', part: 1 })).json()).toEqual({
      parts: [],
      checked: true,
    });
    expect(stop.job.status).toBe('canceled');
    // Cancelar no se pone a revisar con Bunny lo que se acaba de cancelar
    expect(stop.h.fetchCalls).toEqual([]);
    const seen = world({ status: 'live' });
    expect((await ask(seen.h, { action: 'cancel', part: 1 })).status).toBe(409);
  });

  it('quien no administra la clase no llega ni a la base ni a Bunny, y lo mal formado se rechaza', async () => {
    const { h } = world({ allowed: false });
    expect((await ask(h)).status).toBe(403);
    expect(h.serviceCalls).toEqual([]);
    expect(h.fetchCalls).toEqual([]);
    const open = world({});
    expect(
      (await handleLessonVideoStatus(post({ lessonId: LESSON }, null), open.h.deps)).status,
    ).toBe(401);
    for (const body of [
      { action: 'borrar', part: 1 },
      { action: 'restore' },
      { action: 'youtube' },
      { lessonId: 'x' },
    ]) {
      expect((await ask(open.h, body)).status).toBe(400);
    }
    expect(open.h.rpcCalls).toEqual([]);
  });
});
