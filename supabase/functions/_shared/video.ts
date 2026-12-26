// Video de las clases (C1 del plan de pregrado, docs/VIDEO.md). Cuatro funciones del servidor
//   lesson-playback      entrega la reproducción. Solo con acceso vigente. Sin acceso no sale ni el id del video
//   lesson-progress      guarda lo que el reproductor avisa que se vio
//   lesson-video-upload  crea el video en Bunny y da lo necesario para que el navegador del instructor lo suba directo
//   lesson-video-status  dice en qué va esa subida y, cuando Bunny terminó, la pone en lugar del video anterior
//   lesson-video-sweep   hace lo mismo cada pocos minutos sin nadie en la página, y limpia lo que quedó a medias
//                        (videoSweep.ts)
// y, de C2, una más
//   lesson-file          entrega un PDF o una imagen de una clase con una dirección de Storage firmada por 60 segundos
//
// Quién llama a qué. El navegador manda el token de su sesión. La función lo comprueba con Supabase Auth y llama
// a la función de la base con ESE MISMO token, no con la llave de servicio. Así auth.uid() de la base es la
// persona verificada y la base revisa dispositivo activo, has_access y can_manage_lesson. La función solo firma
// la dirección de Bunny después de que la base dijo que sí. Las llaves de Bunny viven solo aquí, como secretos
// de las Edge Functions, y nunca se registran ni se devuelven.
//
// Contra la documentación de Bunny Stream consultada el 9 de diciembre de 2026. Lo que no se pudo confirmar
// con una cuenta real está marcado como no verificado en docs/VIDEO.md. No depende de Deno, así se prueba con
// Vitest (D-096).
import type { AuthenticatedUser } from './billingTypes.ts';
import {
  asArray,
  asRecord,
  asString,
  corsHeaders,
  json,
  readJsonRecord,
  type Json,
} from './http.ts';

/** Secretos de las Edge Functions que pone Ricardo. Nunca van al repo ni al chat */
export interface VideoEnv {
  APP_URL?: string | undefined;
  APP_ORIGINS?: string | undefined;
  /** Id numérico de la biblioteca de Bunny Stream */
  STUDIARE_BUNNY_LIBRARY_ID?: string | undefined;
  /** Llave de la API de la biblioteca. Crea videos y firma las subidas. Solo en el servidor */
  STUDIARE_BUNNY_API_KEY?: string | undefined;
  /** Llave de autenticación por token del reproductor (Security, Token authentication key). No es la llave de la API */
  STUDIARE_BUNNY_TOKEN_KEY?: string | undefined;
}

/** Respuesta de una función de la base llamada con el token del alumno */
export type RpcResult = { ok: true; data: unknown } | { ok: false; status: number; code: string };

export interface VideoDeps {
  env: VideoEnv;
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  /** Quién es el dueño del token. null si Supabase no lo reconoce */
  authenticate: (authorization: string | null) => Promise<AuthenticatedUser | null>;
  /** Llama a una función de la base con el token de quien pidió, para que auth.uid() sea esa persona */
  rpc: (authorization: string, name: string, args: Json) => Promise<RpcResult>;
  /** Llama a una función de la base con la llave de servicio. Solo para lo que la sesión no puede escribir */
  serviceRpc: (name: string, args: Json) => Promise<RpcResult>;
}

// ---------------------------------------------------------------------------------------------
// Constantes

/**
 * Vida de la dirección firmada del reproductor. La página no la renueva a media clase, porque el marco es de otro
 * origen, no deja ver un 403 y recargarlo corta la reproducción. Por eso vale lo que dura la parte más un margen para
 * pausas, con un piso y un tope. Lo que limita el reuso de una dirección que se copia son Allowed domains de la
 * biblioteca y que la firma es de un solo video (docs/VIDEO.md, sección 7)
 */
export const PLAYBACK_TTL_MIN_SECONDS = 15 * 60;
export const PLAYBACK_TTL_MARGIN_SECONDS = 30 * 60;
export const PLAYBACK_TTL_MAX_SECONDS = 6 * 3600;

/**
 * Cuántos segundos vale la dirección firmada de una parte que dura durationSeconds. Sin duración conocida (un video
 * recién cambiado que Bunny todavía no midió) vale el tope, porque cortar una clase a la mitad es peor que una
 * dirección que vive más
 */
export function playbackTtlSeconds(durationSeconds: number | null): number {
  if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return PLAYBACK_TTL_MAX_SECONDS;
  }
  const wanted = Math.max(
    PLAYBACK_TTL_MIN_SECONDS,
    Math.ceil(durationSeconds) + PLAYBACK_TTL_MARGIN_SECONDS,
  );
  return Math.min(PLAYBACK_TTL_MAX_SECONDS, wanted);
}
/** Vida de la firma de la subida. Bunny pide al menos una hora y la subida puede ser larga */
export const UPLOAD_TTL_SECONDS = 6 * 3600;
export const BUNNY_EMBED_HOST = 'https://player.mediadelivery.net';
export const BUNNY_API_HOST = 'https://video.bunnycdn.com';
export const BUNNY_TUS_ENDPOINT = `${BUNNY_API_HOST}/tusupload`;
export const YOUTUBE_EMBED_HOST = 'https://www.youtube-nocookie.com';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BUNNY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const LIBRARY_ID = /^[0-9]{1,12}$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

// ---------------------------------------------------------------------------------------------
// Firmas

const encoder = new TextEncoder();

/** SHA-256 en hexadecimal (no es HMAC, así lo pide Bunny) */
export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(message));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Dirección del reproductor incrustado con token. Bunny documenta token = SHA256_HEX(llave de token + id del
 * video + expiración), sin separadores, y expires en segundos Unix. Es la forma que usa el reproductor por
 * omisión y la autenticación se activa en la biblioteca (Security). Si el plan básico la acepta es el punto
 * número uno de la lista del día 1 (docs/VIDEO.md)
 */
export async function signedEmbedUrl(options: {
  libraryId: string;
  videoId: string;
  tokenKey: string;
  expires: number;
}): Promise<string> {
  const token = await sha256Hex(`${options.tokenKey}${options.videoId}${String(options.expires)}`);
  const url = new URL(`${BUNNY_EMBED_HOST}/embed/${options.libraryId}/${options.videoId}`);
  url.searchParams.set('token', token);
  url.searchParams.set('expires', String(options.expires));
  // Sin reproducción automática y con el reproductor dentro de la página (no el de iOS), para que la marca de
  // agua de la app quede encima en iPhone
  url.searchParams.set('autoplay', 'false');
  url.searchParams.set('preload', 'true');
  url.searchParams.set('playsinline', 'true');
  return url.toString();
}

/** Firma de la subida directa. Bunny documenta SHA256(library_id + api_key + expiration_time + video_id) */
export async function tusSignature(options: {
  libraryId: string;
  apiKey: string;
  expires: number;
  videoId: string;
}): Promise<string> {
  return sha256Hex(
    `${options.libraryId}${options.apiKey}${String(options.expires)}${options.videoId}`,
  );
}

// ---------------------------------------------------------------------------------------------
// Ayudas

const noStore = { 'cache-control': 'no-store' };

/** Respuesta común. Toda respuesta de estas funciones va sin caché */
function reply(deps: VideoDeps, request: Request, body: unknown, status: number): Response {
  return json(body, status, {
    ...corsHeaders(deps.env, request.headers.get('origin')),
    ...noStore,
  });
}

/** Lo que toda función hace antes de leer el cuerpo. Devuelve la respuesta si ya hay que contestar */
async function gate(
  request: Request,
  deps: VideoDeps,
): Promise<{ response: Response } | { authorization: string; userId: string; body: Json }> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  if (request.method === 'OPTIONS')
    return { response: new Response(null, { status: 204, headers: cors }) };
  if (request.method !== 'POST')
    return { response: reply(deps, request, { error: 'method' }, 405) };
  const authorization = request.headers.get('authorization');
  const user = authorization === null ? null : await deps.authenticate(authorization);
  if (!user || authorization === null) {
    return { response: reply(deps, request, { error: 'unauthorized' }, 401) };
  }
  return { authorization, userId: user.id, body: await readJsonRecord(request) };
}

const intIn = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;

/** La razón que contesta la base, sin tocar nada más */
// suspended es la cuenta con una suspensión vigente (20270121000001_account_sanctions.sql). No lleva nada del video
const REASON_STATUS: Record<string, number> = {
  device: 403,
  no_access: 403,
  suspended: 403,
  no_video: 404,
};

function failureOf(
  deps: VideoDeps,
  request: Request,
  result: Extract<RpcResult, { ok: false }>,
  what: string,
): Response {
  // 42501 es una sesión que la base no acepta para esa función. Cualquier otra cosa es un fallo nuestro
  if (result.code === '42501') return reply(deps, request, { error: 'forbidden' }, 403);
  deps.log(`${what}: la base respondió ${String(result.status)} ${result.code}`);
  return reply(deps, request, { error: 'unavailable' }, 502);
}

// ---------------------------------------------------------------------------------------------
// Reproducción

export interface PlaybackReply {
  mode: 'bunny' | 'youtube';
  /**
   * Dirección del reproductor. En Bunny va firmada y vence cuando termina la parte más un margen
   * (playbackTtlSeconds). Es la única que sale
   */
  embedUrl: string;
  /** Hasta cuándo vale la dirección firmada. null en YouTube, que no la firma */
  expiresAt: string | null;
  part: number;
  parts: { part: number; title: string; durationSeconds: number | null }[];
  durationSeconds: number | null;
  watermark: { email: string; code: string };
  resumeSeconds: number;
  /** false en el plan de respaldo con YouTube, donde no hay avisos del reproductor */
  progressTracking: boolean;
  /** true cuando el video todavía es el de YouTube de respaldo, con menos protección */
  fallback: boolean;
  /** Quien administra la clase. Su paso no cuenta como progreso */
  staff: boolean;
}

export async function handleLessonPlayback(request: Request, deps: VideoDeps): Promise<Response> {
  const opened = await gate(request, deps);
  if ('response' in opened) return opened.response;
  const lessonId = asString(opened.body.lessonId);
  const part = opened.body.part === undefined ? 1 : intIn(opened.body.part, 1, 20);
  if (lessonId === null || !UUID.test(lessonId) || part === null) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  const result = await deps.rpc(opened.authorization, 'lesson_playback_grant', {
    p_lesson: lessonId,
    p_part: part,
  });
  if (!result.ok) return failureOf(deps, request, result, 'lesson-playback');
  const grant = asRecord(result.data);

  // Sin acceso se contesta solo la razón. Nada del video, ni su id ni una dirección
  if (grant.ok !== true) {
    const reason = asString(grant.reason) ?? 'no_access';
    return reply(deps, request, { error: reason }, REASON_STATUS[reason] ?? 403);
  }

  const watermark = {
    email: asString(grant.email) ?? '',
    code: asString(grant.watermark_code) ?? '',
  };
  const parts = asArray(grant.parts).map((item) => {
    const row = asRecord(item);
    return {
      part: typeof row.part === 'number' ? row.part : 1,
      title: typeof row.title === 'string' ? row.title : '',
      durationSeconds: typeof row.duration_seconds === 'number' ? row.duration_seconds : null,
    };
  });
  const common = {
    part: typeof grant.part === 'number' ? grant.part : part,
    parts,
    durationSeconds: typeof grant.duration_seconds === 'number' ? grant.duration_seconds : null,
    watermark,
    resumeSeconds: typeof grant.resume_seconds === 'number' ? grant.resume_seconds : 0,
    staff: grant.staff === true,
  };

  if (grant.mode === 'youtube') {
    const youtubeId = asString(grant.youtube_id);
    if (youtubeId === null || !YOUTUBE_ID.test(youtubeId)) {
      deps.log('lesson-playback: la base devolvió un id de YouTube que no es válido');
      return reply(deps, request, { error: 'unavailable' }, 502);
    }
    const body: PlaybackReply = {
      ...common,
      mode: 'youtube',
      embedUrl: `${YOUTUBE_EMBED_HOST}/embed/${youtubeId}?rel=0&playsinline=1&iv_load_policy=3`,
      expiresAt: null,
      // En YouTube el reproductor también avisa de lo visto. El navegador puede mentir, así que la base topa cada
      // aviso igual que en Bunny (record_lesson_progress, migración 20270121000009). Si esa migración todavía no
      // está, la base contesta no_video y la página deja de avisar de esa clase
      progressTracking: true,
      fallback: true,
    };
    return reply(deps, request, body, 200);
  }

  const videoId = asString(grant.video_id);
  const libraryId = (deps.env.STUDIARE_BUNNY_LIBRARY_ID ?? '').trim();
  const tokenKey = (deps.env.STUDIARE_BUNNY_TOKEN_KEY ?? '').trim();
  if (libraryId === '' || tokenKey === '') {
    deps.log('lesson-playback: faltan STUDIARE_BUNNY_LIBRARY_ID o STUDIARE_BUNNY_TOKEN_KEY');
    return reply(deps, request, { error: 'not_configured' }, 503);
  }
  if (videoId === null || !BUNNY_ID.test(videoId) || !LIBRARY_ID.test(libraryId)) {
    deps.log('lesson-playback: el id del video o de la biblioteca no tiene la forma esperada');
    return reply(deps, request, { error: 'unavailable' }, 502);
  }
  const expires = Math.floor(deps.now() / 1000) + playbackTtlSeconds(common.durationSeconds);
  const body: PlaybackReply = {
    ...common,
    mode: 'bunny',
    embedUrl: await signedEmbedUrl({ libraryId, videoId, tokenKey, expires }),
    expiresAt: new Date(expires * 1000).toISOString(),
    progressTracking: true,
    fallback: false,
  };
  return reply(deps, request, body, 200);
}

// ---------------------------------------------------------------------------------------------
// Progreso

export async function handleLessonProgress(request: Request, deps: VideoDeps): Promise<Response> {
  const opened = await gate(request, deps);
  if ('response' in opened) return opened.response;
  const { body } = opened;
  const lessonId = asString(body.lessonId);
  const part = intIn(body.part ?? 1, 1, 20);
  const position = intIn(body.position, 0, 86400);
  const delta = intIn(body.delta, 0, 3600);
  const duration = body.duration === undefined ? 0 : intIn(body.duration, 0, 86400);
  if (
    lessonId === null ||
    !UUID.test(lessonId) ||
    part === null ||
    position === null ||
    delta === null ||
    duration === null
  ) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  const result = await deps.rpc(opened.authorization, 'record_lesson_progress', {
    p_lesson: lessonId,
    p_part: part,
    p_position: position,
    p_delta: delta,
    p_duration: duration,
  });
  if (!result.ok) return failureOf(deps, request, result, 'lesson-progress');
  const saved = asRecord(result.data);
  if (saved.ok !== true) {
    const reason = asString(saved.reason) ?? 'no_access';
    return reply(deps, request, { error: reason }, REASON_STATUS[reason] ?? 403);
  }
  return reply(
    deps,
    request,
    {
      recorded: saved.recorded === true,
      watchedSeconds: typeof saved.watched_seconds === 'number' ? saved.watched_seconds : null,
      maxPositionSeconds:
        typeof saved.max_position_seconds === 'number' ? saved.max_position_seconds : null,
    },
    200,
  );
}

// ---------------------------------------------------------------------------------------------
// Subida

export interface UploadReply {
  videoId: string;
  /** De cuál subida se habla. No es el id del video. Con él se sigue una subida cortada */
  job: string;
  part: number;
  /** Con esto el navegador sube directo a Bunny con TUS. El archivo nunca pasa por nuestro servidor */
  tus: {
    endpoint: string;
    headers: {
      AuthorizationSignature: string;
      AuthorizationExpire: string;
      VideoId: string;
      LibraryId: string;
    };
  };
  expiresAt: string;
}

/** El tope y los tipos permitidos, del ajuste lesson_video_policy (lesson_video_limits en la base) */
export interface VideoLimits {
  maxBytes: number;
  extensions: string[];
}

/** null si la base no los dio completos. Sin tope conocido no se acepta nada */
function limitsOf(data: unknown): VideoLimits | null {
  const row = asRecord(data);
  const maxBytes = row.maxBytes;
  const extensions = asArray(row.extensions).filter((item) => typeof item === 'string');
  if (typeof maxBytes !== 'number' || !Number.isFinite(maxBytes) || maxBytes <= 0) return null;
  return extensions.length === 0 ? null : { maxBytes, extensions };
}

/** La terminación de un nombre de archivo, en minúsculas y sin punto. Vacía si no tiene */
const extensionOf = (name: string): string =>
  /\.([A-Za-z0-9]{1,8})$/.exec(name.trim())?.[1]?.toLowerCase() ?? '';

/** Borra un video de Bunny. true también si ya no estaba */
export async function deleteBunnyVideo(
  deps: Pick<VideoDeps, 'fetch'>,
  libraryId: string,
  apiKey: string,
  videoId: string,
): Promise<boolean> {
  try {
    const gone = await deps.fetch(`${BUNNY_API_HOST}/library/${libraryId}/videos/${videoId}`, {
      method: 'DELETE',
      headers: { AccessKey: apiKey },
    });
    return gone.ok || gone.status === 404;
  } catch {
    return false;
  }
}

/** Lo que el navegador necesita para mandar un archivo a ese video, y solo a ese */
async function signedUpload(options: {
  libraryId: string;
  apiKey: string;
  videoId: string;
  job: string;
  part: number;
  expires: number;
}): Promise<UploadReply> {
  const { libraryId, apiKey, videoId, job, part, expires } = options;
  return {
    videoId,
    job,
    part,
    tus: {
      endpoint: BUNNY_TUS_ENDPOINT,
      headers: {
        AuthorizationSignature: await tusSignature({ libraryId, apiKey, expires, videoId }),
        AuthorizationExpire: String(expires),
        VideoId: videoId,
        LibraryId: libraryId,
      },
    },
    expiresAt: new Date(expires * 1000).toISOString(),
  };
}

/**
 * action resume vuelve a firmar el video de una subida que se cortó, sin crear otro. Bunny guarda lo que recibió hasta la
 * hora en que vencía la primera firma, y una firma nueva no alarga ese plazo, así que la nueva vence a la misma hora
 */
export async function handleLessonVideoUpload(
  request: Request,
  deps: VideoDeps,
): Promise<Response> {
  const opened = await gate(request, deps);
  if ('response' in opened) return opened.response;
  const { body, authorization, userId } = opened;
  const lessonId = asString(body.lessonId);
  const part = intIn(body.part ?? 1, 1, 20);
  const title = (asString(body.title) ?? '').trim().slice(0, 200);
  const action = asString(body.action) ?? 'create';
  const resumed = asString(body.job);
  const fileName = asString(body.fileName) ?? '';
  const fileSize = body.fileSize;
  if (
    lessonId === null ||
    !UUID.test(lessonId) ||
    part === null ||
    !['create', 'resume'].includes(action) ||
    (action === 'resume' && (resumed === null || !UUID.test(resumed)))
  ) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  // Primero quién puede. Nadie sin permiso gasta una llamada a Bunny
  const allowed = await deps.rpc(authorization, 'can_manage_lesson', { p_lesson: lessonId });
  if (!allowed.ok) return failureOf(deps, request, allowed, 'lesson-video-upload');
  if (allowed.data !== true) return reply(deps, request, { error: 'forbidden' }, 403);

  const libraryId = (deps.env.STUDIARE_BUNNY_LIBRARY_ID ?? '').trim();
  const apiKey = (deps.env.STUDIARE_BUNNY_API_KEY ?? '').trim();
  if (libraryId === '' || apiKey === '' || !LIBRARY_ID.test(libraryId)) {
    deps.log('lesson-video-upload: faltan STUDIARE_BUNNY_LIBRARY_ID o STUDIARE_BUNNY_API_KEY');
    return reply(deps, request, { error: 'not_configured' }, 503);
  }

  if (action === 'resume') {
    const open = await deps.serviceRpc('resume_lesson_video', {
      p_user: userId,
      p_lesson: lessonId,
      p_job: resumed,
    });
    if (!open.ok) {
      // 22023 es que esa subida ya se cerró o no es de esta clase
      if (open.code === '22023') return reply(deps, request, { error: 'conflict' }, 409);
      return failureOf(deps, request, open, 'lesson-video-upload');
    }
    const row = asRecord(open.data);
    const openId = asString(row.video_id);
    const openPart = intIn(row.part, 1, 20);
    const startedAt = row.started_at;
    if (
      openId === null ||
      !BUNNY_ID.test(openId) ||
      openPart === null ||
      typeof startedAt !== 'number'
    ) {
      return reply(deps, request, { error: 'unavailable' }, 502);
    }
    const expires = Math.floor(startedAt) + UPLOAD_TTL_SECONDS;
    // Con menos de un minuto no alcanza ni para retomarla
    if (expires - deps.now() / 1000 < 60) {
      return reply(deps, request, { error: 'expired' }, 409);
    }
    const again = await signedUpload({
      libraryId,
      apiKey,
      videoId: openId,
      job: resumed ?? '',
      part: openPart,
      expires,
    });
    return reply(deps, request, again, 200);
  }

  // El tamaño y el tipo que dice el navegador, antes de gastar nada en Bunny. La página ya los revisó con los mismos
  // números. Lo que Bunny recibe no pasa por aquí, así que quien altere la página puede mentir sobre el tamaño
  // La página de antes no manda ni el nombre ni el tamaño, y se acepta para que se pueda publicar en cualquier orden. No abre
  // nada que no estuviera abierto, porque los dos los declara el navegador. Con uno solo, o con uno mal, se rechaza
  const undeclared = body.fileName === undefined && fileSize === undefined;
  if (undeclared) deps.log('lesson-video-upload: la página no dijo el nombre ni el tamaño');
  else if (typeof fileSize !== 'number' || !Number.isSafeInteger(fileSize) || fileSize <= 0) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  const policy = await deps.serviceRpc('lesson_video_limits', {});
  if (!policy.ok) return failureOf(deps, request, policy, 'lesson-video-upload');
  const limits = limitsOf(policy.data);
  if (limits === null) {
    deps.log('lesson-video-upload: la base no dio el tope ni los tipos permitidos');
    return reply(deps, request, { error: 'unavailable' }, 502);
  }
  if (!undeclared && !limits.extensions.includes(extensionOf(fileName))) {
    return reply(deps, request, { error: 'type' }, 415);
  }
  if (typeof fileSize === 'number' && fileSize > limits.maxBytes)
    return reply(deps, request, { error: 'too_large' }, 413);

  // Crear el objeto de video en Bunny. Devuelve su guid
  let videoId: string | null = null;
  try {
    const created = await deps.fetch(`${BUNNY_API_HOST}/library/${libraryId}/videos`, {
      method: 'POST',
      headers: {
        AccessKey: apiKey,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: title === '' ? `Clase ${lessonId} parte ${String(part)}` : title,
      }),
    });
    if (created.ok) videoId = asString(asRecord(await created.json()).guid);
    else
      deps.log(`lesson-video-upload: Bunny respondió ${String(created.status)} al crear el video`);
  } catch {
    deps.log('lesson-video-upload: no se pudo hablar con Bunny al crear el video');
  }
  if (videoId === null || !BUNNY_ID.test(videoId))
    return reply(deps, request, { error: 'provider' }, 502);

  // Anotar la subida. No cambia el video de la clase, que sigue con el que tenía hasta que lesson-video-status vea que
  // Bunny terminó con este. Lo escribe solo el servidor, con su llave, a nombre de quien sube, y la base vuelve a
  // comprobar que ese usuario administra la clase. Si falla se borra el video recién creado, para no
  // dejar videos huérfanos
  const saved = await deps.serviceRpc('register_lesson_video', {
    p_user: userId,
    p_lesson: lessonId,
    p_part: part,
    p_video_id: videoId,
    p_title: title,
  });
  const job = saved.ok ? asString(saved.data) : null;
  if (!saved.ok || job === null) {
    if (!(await deleteBunnyVideo(deps, libraryId, apiKey, videoId))) {
      deps.log('lesson-video-upload: no se pudo borrar el video huérfano en Bunny');
    }
    return saved.ok
      ? reply(deps, request, { error: 'unavailable' }, 502)
      : failureOf(deps, request, saved, 'lesson-video-upload');
  }

  const expires = Math.floor(deps.now() / 1000) + UPLOAD_TTL_SECONDS;
  const out = await signedUpload({ libraryId, apiKey, videoId, job, part, expires });
  return reply(deps, request, out, 200);
}

// ---------------------------------------------------------------------------------------------
// En qué va lo que se subió, y el cambio (lesson-video-status)
//
// Bunny tarda en procesar un video. Mientras tanto la clase sigue con el que tenía. Esta función le pregunta a Bunny
// cómo va cada subida pendiente y, cuando dice que terminó, le pide a la base que haga el cambio. La base compara la
// duración que midió Bunny con la que tenía la clase, y si no se parecen no cambia nada hasta que alguien lo confirme.
// El id del video nunca sale de aquí

/** waiting es que a Bunny no le ha llegado el archivo completo */
export type VideoPartState = 'waiting' | 'processing' | 'review' | 'live' | 'failed' | 'reverted';

export interface VideoPartStatus {
  /** De cuál subida se habla. No es el id del video en Bunny. Se manda de vuelta al decidir algo sobre ella */
  job: string;
  part: number;
  state: VideoPartState;
  /** Avance del procesamiento, de 0 a 100. null cuando no aplica o no se sabe */
  progress: number | null;
  expectedSeconds: number | null;
  measuredSeconds: number | null;
  /** Se puede regresar al video de Bunny que había justo antes */
  canRestore: boolean;
  /** Hoy se ve desde Bunny y conserva su video de YouTube, así que se puede regresar a él */
  canYoutube: boolean;
}

export interface VideoStatusReply {
  parts: VideoPartStatus[];
  /** false cuando no se pudo preguntar a Bunny por alguna. Lo que se ve es lo último que se supo */
  checked: boolean;
}

interface VideoJob {
  job: string;
  part: number;
  videoId: string;
  status: string;
  expectedSeconds: number | null;
  measuredSeconds: number | null;
  canRestore: boolean;
  canYoutube: boolean;
  /** El video de Bunny que había antes del que se ve hoy. Nunca sale de aquí */
  previousVideoId: string | null;
}

export type BunnyState =
  | { kind: 'waiting' }
  | { kind: 'processing'; progress: number | null }
  | { kind: 'ready'; seconds: number | null }
  | { kind: 'failed' }
  /** Bunny no lo encuentra. Pudo borrarse, o el número de biblioteca está mal puesto */
  | { kind: 'missing' }
  /** No se pudo preguntar. No dice nada del video */
  | { kind: 'unknown' };

const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function jobsOf(data: unknown): VideoJob[] {
  return asArray(data).flatMap((entry) => {
    const row = asRecord(entry);
    const job = asString(row.job);
    const part = intIn(row.part, 1, 20);
    const videoId = asString(row.video_id);
    const status = asString(row.status);
    if (job === null || part === null || status === null) return [];
    if (videoId === null || !BUNNY_ID.test(videoId)) return [];
    return [
      {
        job,
        part,
        videoId,
        status,
        expectedSeconds: numberOf(row.expected_seconds),
        measuredSeconds: numberOf(row.measured_seconds),
        canRestore: row.can_restore === true,
        canYoutube: row.can_youtube === true,
        previousVideoId: asString(row.previous_video_id),
      },
    ];
  });
}

/**
 * Los estados que documenta Bunny (GET /library/{id}/videos/{id}). 0 creado, 1 subido, 2 procesando, 3 codificando,
 * 4 terminado, 5 error y 6 subida fallida. Solo 4 es terminado. Cualquier otro sigue en camino
 */
export async function askBunny(
  deps: Pick<VideoDeps, 'fetch' | 'log'>,
  libraryId: string,
  apiKey: string,
  videoId: string,
  what = 'lesson-video-status',
): Promise<BunnyState> {
  try {
    const response = await deps.fetch(`${BUNNY_API_HOST}/library/${libraryId}/videos/${videoId}`, {
      method: 'GET',
      headers: { AccessKey: apiKey, accept: 'application/json' },
    });
    if (response.status === 404) {
      deps.log(`${what}: Bunny no encuentra un video de esta biblioteca`);
      return { kind: 'missing' };
    }
    if (!response.ok) {
      deps.log(`${what}: Bunny respondió ${String(response.status)}`);
      return { kind: 'unknown' };
    }
    const video = asRecord(await response.json());
    const status = numberOf(video.status);
    if (status === null) return { kind: 'unknown' };
    if (status === 0) return { kind: 'waiting' };
    if (status === 5 || status === 6) return { kind: 'failed' };
    if (status !== 4) return { kind: 'processing', progress: numberOf(video.encodeProgress) };
    const length = numberOf(video.length);
    return { kind: 'ready', seconds: length !== null && length > 0 ? Math.round(length) : null };
  } catch {
    deps.log(`${what}: no se pudo hablar con Bunny`);
    return { kind: 'unknown' };
  }
}

/**
 * Con lo que dijo Bunny, qué se le pide a la base sobre una subida pendiente. null es que todavía no hay nada que resolver.
 * Lo usan el panel y el reloj, así las dos siguen la misma regla. unmeasured es que ya estaba lista pero sin duración, y
 * sin una nueva no hay nada que cambiar
 */
export function settlementOf(
  state: BunnyState,
  unmeasured: boolean,
): { outcome: 'ready' | 'failed'; seconds: number | null } | null {
  if (state.kind === 'failed') return { outcome: 'failed', seconds: null };
  if (state.kind !== 'ready' || (unmeasured && state.seconds === null)) return null;
  return { outcome: 'ready', seconds: state.seconds };
}

const VISIBLE_STATES: readonly VideoPartState[] = [
  'processing',
  'review',
  'live',
  'failed',
  'reverted',
];

export async function handleLessonVideoStatus(
  request: Request,
  deps: VideoDeps,
): Promise<Response> {
  const what = 'lesson-video-status';
  const opened = await gate(request, deps);
  if ('response' in opened) return opened.response;
  const { body, authorization, userId } = opened;
  const lessonId = asString(body.lessonId);
  const action = asString(body.action) ?? 'check';
  const part = intIn(body.part, 1, 20);
  if (
    lessonId === null ||
    !UUID.test(lessonId) ||
    !['check', 'confirm', 'cancel', 'restore', 'youtube'].includes(action) ||
    (action !== 'check' && part === null)
  ) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  const allowed = await deps.rpc(authorization, 'can_manage_lesson', { p_lesson: lessonId });
  if (!allowed.ok) return failureOf(deps, request, allowed, what);
  if (allowed.data !== true) return reply(deps, request, { error: 'forbidden' }, 403);

  const readJobs = () =>
    deps.serviceRpc('lesson_video_jobs_read', { p_user: userId, p_lesson: lessonId });
  const settle = (job: VideoJob, outcome: string, seconds: number | null, confirm: boolean) =>
    deps.serviceRpc('settle_lesson_video', {
      p_user: userId,
      p_job: job.job,
      p_outcome: outcome,
      p_seconds: seconds,
      p_confirm: confirm,
    });

  const libraryId = (deps.env.STUDIARE_BUNNY_LIBRARY_ID ?? '').trim();
  const apiKey = (deps.env.STUDIARE_BUNNY_API_KEY ?? '').trim();
  const configured = apiKey !== '' && LIBRARY_ID.test(libraryId);

  let read = await readJobs();
  if (!read.ok) return failureOf(deps, request, read, what);
  let jobs = jobsOf(read.data);
  let changed = false;
  const target = jobs.find((item) => item.part === part);
  // Se decide sobre la subida que la persona vio, no sobre la más nueva. Otra persona pudo subir a la misma parte mientras
  // tanto. Quien canceló la suya a medias todavía no sabe cuál es, pero conoce el id que se le firmó
  const ownUpload = action === 'cancel' && asString(body.videoId) === target?.videoId;
  if (action !== 'check' && !ownUpload && asString(body.job) !== (target?.job ?? null)) {
    return reply(deps, request, { error: 'conflict' }, 409);
  }

  if (action === 'restore' || action === 'youtube') {
    const previous = action === 'restore' ? (target?.previousVideoId ?? null) : null;
    if (action === 'restore' && previous === null) {
      return reply(deps, request, { error: 'conflict' }, 409);
    }
    if (previous !== null) {
      // Los videos que ya no se usan se borran a mano en Bunny. Regresar a uno borrado dejaría la clase sin video. YouTube
      // no se comprueba, porque no depende de Bunny
      if (!configured) return reply(deps, request, { error: 'not_configured' }, 503);
      const state = await askBunny(deps, libraryId, apiKey, previous);
      if (state.kind === 'unknown') return reply(deps, request, { error: 'provider' }, 502);
      if (state.kind !== 'ready') return reply(deps, request, { error: 'previous_gone' }, 409);
    }
    const restored = await deps.serviceRpc('restore_lesson_video', {
      p_user: userId,
      p_lesson: lessonId,
      p_part: part,
      p_previous: previous,
    });
    if (!restored.ok) {
      // 22023 es que no hay un cambio que deshacer o que antes no había otro video
      if (restored.code === '22023') return reply(deps, request, { error: 'conflict' }, 409);
      return failureOf(deps, request, restored, what);
    }
    changed = true;
  }

  if (action === 'cancel' || action === 'confirm') {
    const open: readonly string[] =
      action === 'cancel' ? ['processing', 'review', 'failed'] : ['review', 'reverted'];
    if (!target || !open.includes(target.status)) {
      return reply(deps, request, { error: 'conflict' }, 409);
    }
    let seconds: number | null = null;
    if (action === 'confirm') {
      // Un sí de la persona no basta. Bunny tiene que seguir teniendo el video terminado
      if (!configured) return reply(deps, request, { error: 'not_configured' }, 503);
      const state = await askBunny(deps, libraryId, apiKey, target.videoId);
      if (state.kind === 'unknown') return reply(deps, request, { error: 'provider' }, 502);
      if (state.kind !== 'ready') return reply(deps, request, { error: 'conflict' }, 409);
      // Sin saber cuánto dura no se pone, ni con un sí. El avance y las devoluciones se calculan con esa duración
      if (state.seconds === null) return reply(deps, request, { error: 'no_duration' }, 409);
      seconds = state.seconds;
    }
    const done = await settle(
      target,
      action === 'cancel' ? 'canceled' : 'ready',
      seconds,
      action === 'confirm',
    );
    if (!done.ok) return failureOf(deps, request, done, what);
    changed = true;
  }

  // Lo que sigue pendiente, y lo que terminó sin que Bunny dijera cuánto dura, por si ya lo sabe. Cancelar una no impide
  // revisar las demás
  const unmeasured = (job: VideoJob) => job.status === 'review' && job.measuredSeconds === null;
  const pending = jobs.filter(
    (job) =>
      (job.status === 'processing' || unmeasured(job)) &&
      !((action === 'cancel' || action === 'confirm') && job.part === part),
  );
  const live = new Map<number, BunnyState>();
  if (configured) {
    const states = await Promise.all(
      pending.map((job) => askBunny(deps, libraryId, apiKey, job.videoId)),
    );
    for (const [index, job] of pending.entries()) {
      const state: BunnyState = states[index] ?? { kind: 'unknown' };
      live.set(job.part, state);
      const settlement = settlementOf(state, unmeasured(job));
      if (settlement === null) continue;
      const done = await settle(job, settlement.outcome, settlement.seconds, false);
      if (!done.ok) return failureOf(deps, request, done, what);
      changed = true;
    }
  } else if (pending.length > 0) {
    deps.log(`${what}: faltan STUDIARE_BUNNY_LIBRARY_ID o STUDIARE_BUNNY_API_KEY`);
  }
  if (changed) {
    read = await readJobs();
    if (!read.ok) return failureOf(deps, request, read, what);
    jobs = jobsOf(read.data);
  }

  const parts = jobs.flatMap((job): VideoPartStatus[] => {
    const known = VISIBLE_STATES.find((state) => state === job.status);
    if (known === undefined) return [];
    const now = live.get(job.part);
    return [
      {
        job: job.job,
        part: job.part,
        // Lo que Bunny no encuentra se enseña como fallido pero no se guarda así, porque con un número de biblioteca mal
        // puesto saldrían así todas. Al corregirlo, la siguiente revisión lo recupera
        state:
          known === 'processing' && now?.kind === 'waiting'
            ? 'waiting'
            : known === 'processing' && now?.kind === 'missing'
              ? 'failed'
              : known,
        progress: known === 'processing' && now?.kind === 'processing' ? now.progress : null,
        expectedSeconds: job.expectedSeconds,
        measuredSeconds: job.measuredSeconds,
        canRestore: job.canRestore,
        canYoutube: job.canYoutube,
      },
    ];
  });
  const out: VideoStatusReply = {
    parts,
    checked: pending.every((job) => (live.get(job.part)?.kind ?? 'unknown') !== 'unknown'),
  };
  return reply(deps, request, out, 200);
}

// ---------------------------------------------------------------------------------------------
// Archivos de la clase (C2). PDF e imágenes del bucket privado lesson-files. El bucket no tiene políticas, así
// que el navegador no puede pedir una dirección firmada por su cuenta. Solo esta función firma, y solo después de
// que lesson_file_grant (con el token del alumno) dijo que sí. La ruta del objeto nunca sale de aquí

/** Vida de la dirección firmada de un archivo. Corta, porque se firma en cada descarga */
export const FILE_URL_TTL_SECONDS = 60;
export const LESSON_FILES_BUCKET = 'lesson-files';

export type SignFileResult =
  { ok: true; url: string } | { ok: false; reason: 'not_configured' | 'failed' };

export interface LessonFileDeps extends VideoDeps {
  /** Firma con la llave de servicio una dirección de descarga del objeto, con el nombre de archivo dado */
  signFile: (path: string, expiresIn: number, downloadName: string) => Promise<SignFileResult>;
}

const STORAGE_PATH = /^[A-Za-z0-9_][A-Za-z0-9/_.-]*$/;

/**
 * Nombre con el que el navegador guarda el archivo. Sale del título, sin acentos ni signos raros, con la
 * extensión de la ruta. Nunca lleva diagonales, comillas ni saltos de línea
 */
export function safeDownloadName(title: string, path: string): string {
  const ext = /\.([A-Za-z0-9]{2,5})$/.exec(path)?.[1]?.toLowerCase() ?? '';
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.[A-Za-z0-9]{2,5}$/, '')
    .replace(/[^A-Za-z0-9._ -]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '')
    .slice(0, 80)
    .trim();
  const name = base === '' ? 'archivo' : base;
  return ext === '' ? name : `${name}.${ext}`;
}

export async function handleLessonFile(request: Request, deps: LessonFileDeps): Promise<Response> {
  const opened = await gate(request, deps);
  if ('response' in opened) return opened.response;
  const assetId = asString(opened.body.asset);
  if (assetId === null || !UUID.test(assetId)) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  const result = await deps.rpc(opened.authorization, 'lesson_file_grant', { p_asset: assetId });
  if (!result.ok) {
    // 42501 es que la base no vio una sesión de persona en ese token
    if (result.code === '42501') return reply(deps, request, { error: 'unauthorized' }, 401);
    return failureOf(deps, request, result, 'lesson-file');
  }
  const grant = asRecord(result.data);
  // Sin acceso se contesta solo la razón. Nada del archivo, ni su ruta ni una dirección
  if (grant.ok !== true) {
    const reason = asString(grant.reason) === 'device' ? 'device' : 'no_access';
    return reply(deps, request, { error: reason }, 403);
  }

  const path = asString(grant.path);
  if (path === null || !STORAGE_PATH.test(path) || path.includes('..') || path.length > 300) {
    deps.log('lesson-file: la base devolvió una ruta que no tiene la forma esperada');
    return reply(deps, request, { error: 'unavailable' }, 502);
  }
  const downloadName = safeDownloadName(asString(grant.title) ?? '', path);
  const signed = await deps.signFile(path, FILE_URL_TTL_SECONDS, downloadName);
  if (!signed.ok) {
    if (signed.reason === 'not_configured') {
      deps.log('lesson-file: falta la configuración de Supabase para firmar');
      return reply(deps, request, { error: 'not_configured' }, 503);
    }
    return reply(deps, request, { error: 'unavailable' }, 502);
  }
  return reply(deps, request, { url: signed.url }, 200);
}
