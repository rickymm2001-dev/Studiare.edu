import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import {
  BUNNY_API_HOST,
  PLAYBACK_TTL_SECONDS,
  UPLOAD_TTL_SECONDS,
  handleLessonPlayback,
  handleLessonProgress,
  handleLessonVideoUpload,
  type PlaybackReply,
  type RpcResult,
  type UploadReply,
  type VideoDeps,
  type VideoEnv,
} from './video.ts';

const NOW = Date.parse('2026-12-20T16:00:00.000Z');
const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const VIDEO = '0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const NEW_VIDEO = '9a8b7c6d-1111-4222-8333-444455556666';
const LIBRARY = '123456';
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
      return Promise.resolve(
        options.service ? options.service(name, args) : { ok: true, data: 'asset-1' },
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
  it('con acceso devuelve la dirección firmada con el token y el vencimiento corto', async () => {
    const h = harness();
    const response = await handleLessonPlayback(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as PlaybackReply;
    const expires = Math.floor(NOW / 1000) + PLAYBACK_TTL_SECONDS;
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
      post({ lessonId: LESSON, part: 2, title: 'Mediastino' }),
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
    expect(h.serviceCalls.map((call) => call.name)).toEqual(['register_lesson_video']);
    expect(h.serviceCalls[0]?.args).toEqual({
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
      post({ lessonId: LESSON, part: 2, title: '' }),
      h.deps,
    );
    expect(response.status).toBe(200);
    expect(JSON.parse(h.fetchCalls[0]?.init?.body as string)).toEqual({
      title: `Clase ${LESSON} parte 2`,
    });
    expect(h.serviceCalls[0]?.args).toMatchObject({ p_part: 2, p_title: '' });
  });

  it('quien no administra la clase no gasta una llamada a Bunny', async () => {
    const h = harness({ rpc: () => ({ ok: true, data: false }) });
    const response = await handleLessonVideoUpload(post({ lessonId: LESSON }), h.deps);
    expect(response.status).toBe(403);
    expect(h.fetchCalls).toEqual([]);
    expect(h.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);
  });

  it('sin sesión contesta 401 y no llama a nada', async () => {
    const h = harness();
    const response = await handleLessonVideoUpload(post({ lessonId: LESSON }, null), h.deps);
    expect(response.status).toBe(401);
    expect(h.fetchCalls).toEqual([]);
    expect(h.rpcCalls).toEqual([]);
  });

  it('si Bunny falla no se guarda nada, y si guardar falla se borra el video huérfano', async () => {
    const down = harness({ bunny: () => new Response('error', { status: 500 }) });
    expect((await handleLessonVideoUpload(post({ lessonId: LESSON }), down.deps)).status).toBe(502);
    expect(down.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);

    const orphan = harness({ service: () => ({ ok: false, status: 500, code: 'XX000' }) });
    const response = await handleLessonVideoUpload(post({ lessonId: LESSON }), orphan.deps);
    expect(response.status).toBe(502);
    expect(orphan.fetchCalls.map((call) => call.init?.method)).toEqual(['POST', 'DELETE']);
    expect(orphan.fetchCalls[1]?.url).toBe(
      `${BUNNY_API_HOST}/library/${LIBRARY}/videos/${NEW_VIDEO}`,
    );
  });

  it('sin los secretos de Bunny contesta not_configured, y un guid raro de Bunny se rechaza', async () => {
    const none = harness({ env: { ...ENV, STUDIARE_BUNNY_API_KEY: undefined } });
    expect((await handleLessonVideoUpload(post({ lessonId: LESSON }), none.deps)).status).toBe(503);
    const weird = harness({
      bunny: () => new Response(JSON.stringify({ guid: '../x' }), { status: 200 }),
    });
    expect((await handleLessonVideoUpload(post({ lessonId: LESSON }), weird.deps)).status).toBe(
      502,
    );
    expect(weird.rpcCalls.map((call) => call.name)).toEqual(['can_manage_lesson']);
  });
});
