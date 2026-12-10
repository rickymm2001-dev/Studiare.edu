// Subida de PDF e imágenes de una clase (D1 del plan de pregrado, docs/PANEL-INSTRUCTOR.md).
//
// Quién llama a qué. El navegador del instructor manda el token de su sesión y el archivo. La función comprueba el
// token con Supabase Auth, pregunta a la base con ESE token si esa persona administra la clase (can_manage_lesson),
// mira lo que el archivo ES por sus primeros bytes (nunca por su nombre ni por el tipo que dice el navegador), arma
// ella misma la ruta <clase>/<uuid>.<ext>, sube el objeto al bucket privado lesson-files con la llave de servicio y
// registra el archivo con register_lesson_file, que vuelve a comprobar a ese usuario. Si el registro falla, borra el
// objeto. El instructor nunca elige ni escribe la ruta. Quitar un archivo sigue el mismo camino con remove_lesson_file.
//
// No depende de Deno, así se prueba con Vitest (D-096).
import { asRecord, asString, corsHeaders, json } from './http.ts';
import type { RpcResult, VideoDeps } from './video.ts';

export const PDF_MAX_BYTES = 25 * 1024 * 1024;
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

export interface LessonFileUploadDeps extends VideoDeps {
  /** Sube el objeto al bucket privado con la llave de servicio. true si quedó guardado */
  putFile: (path: string, bytes: Uint8Array, contentType: string) => Promise<boolean>;
  /** Borra el objeto del bucket. true si ya no está */
  removeFile: (path: string) => Promise<boolean>;
}

export interface SniffedFile {
  kind: 'pdf' | 'image';
  ext: 'pdf' | 'png' | 'jpg' | 'webp';
  contentType: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_PATH = /^[A-Za-z0-9_][A-Za-z0-9/_.-]*$/;

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

/** Qué es el archivo por sus primeros bytes. null si no es un PDF ni una imagen permitida (PNG, JPEG o WebP) */
export function sniffFile(bytes: Uint8Array): SniffedFile | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]))
    return { kind: 'pdf', ext: 'pdf', contentType: 'application/pdf' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { kind: 'image', ext: 'png', contentType: 'image/png' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff]))
    return { kind: 'image', ext: 'jpg', contentType: 'image/jpeg' };
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return { kind: 'image', ext: 'webp', contentType: 'image/webp' };
  return null;
}

function reply(deps: VideoDeps, request: Request, body: unknown, status: number): Response {
  return json(body, status, {
    ...corsHeaders(deps.env, request.headers.get('origin')),
    'cache-control': 'no-store',
  });
}

function failureOf(
  deps: VideoDeps,
  request: Request,
  result: Extract<RpcResult, { ok: false }>,
  what: string,
): Response {
  if (result.code === '42501') return reply(deps, request, { error: 'forbidden' }, 403);
  if (result.code === '22023') return reply(deps, request, { error: 'rejected' }, 422);
  deps.log(`${what}: la base respondió ${String(result.status)} ${result.code}`);
  return reply(deps, request, { error: 'unavailable' }, 502);
}

export async function handleLessonFileUpload(
  request: Request,
  deps: LessonFileUploadDeps,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(deps.env, request.headers.get('origin')),
    });
  }
  if (request.method !== 'POST') return reply(deps, request, { error: 'method' }, 405);
  const authorization = request.headers.get('authorization');
  const user = authorization === null ? null : await deps.authenticate(authorization);
  if (!user || authorization === null) return reply(deps, request, { error: 'unauthorized' }, 401);

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.startsWith('application/json')) {
    return handleRemove(request, deps, user.id);
  }
  if (!contentType.startsWith('multipart/form-data')) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  const lessonId = asString(form.get('lessonId'));
  const rawTitle = form.get('title');
  const title = (typeof rawTitle === 'string' ? rawTitle : '').trim().slice(0, 200);
  const file = form.get('file');
  if (lessonId === null || !UUID.test(lessonId) || !(file instanceof Blob)) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  const lesson = lessonId.toLowerCase();

  // Primero quién puede. Nadie sin permiso gasta almacenamiento
  const allowed = await deps.rpc(authorization, 'can_manage_lesson', { p_lesson: lesson });
  if (!allowed.ok) return failureOf(deps, request, allowed, 'lesson-file-upload');
  if (allowed.data !== true) return reply(deps, request, { error: 'forbidden' }, 403);

  if (file.size === 0 || file.size > PDF_MAX_BYTES) {
    return reply(deps, request, { error: 'too_large' }, 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffFile(bytes);
  if (sniffed === null) return reply(deps, request, { error: 'type' }, 415);
  if (sniffed.kind === 'image' && bytes.length > IMAGE_MAX_BYTES) {
    return reply(deps, request, { error: 'too_large' }, 413);
  }

  const path = `${lesson}/${crypto.randomUUID()}.${sniffed.ext}`;
  if (!STORAGE_PATH.test(path)) return reply(deps, request, { error: 'invalid' }, 400);
  const stored = await deps.putFile(path, bytes, sniffed.contentType);
  if (!stored) {
    deps.log('lesson-file-upload: no se pudo guardar el objeto en el bucket');
    return reply(deps, request, { error: 'unavailable' }, 502);
  }
  const saved = await deps.serviceRpc('register_lesson_file', {
    p_user: user.id,
    p_lesson: lesson,
    p_path: path,
    p_kind: sniffed.kind,
    p_title: title,
  });
  if (!saved.ok) {
    if (!(await deps.removeFile(path))) deps.log('lesson-file-upload: quedó un objeto huérfano');
    return failureOf(deps, request, saved, 'lesson-file-upload');
  }
  return reply(deps, request, { assetId: asString(saved.data), kind: sniffed.kind }, 200);
}

async function handleRemove(
  request: Request,
  deps: LessonFileUploadDeps,
  userId: string,
): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = asRecord(JSON.parse(await request.text()));
  } catch {
    // Cuerpo vacío o roto, queda inválido abajo
  }
  const assetId = asString(body.assetId);
  if (body.action !== 'delete' || assetId === null || !UUID.test(assetId)) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  const removed = await deps.serviceRpc('remove_lesson_file', {
    p_user: userId,
    p_asset: assetId.toLowerCase(),
  });
  if (!removed.ok) return failureOf(deps, request, removed, 'lesson-file-upload');
  const path = asString(removed.data);
  if (path !== null && STORAGE_PATH.test(path) && !path.includes('..')) {
    if (!(await deps.removeFile(path))) deps.log('lesson-file-upload: quedó un objeto huérfano');
  }
  return reply(deps, request, { ok: true }, 200);
}
