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
/** Lo que se tolera de más sobre el tope del archivo, por lo que pesa el resto del formulario */
export const BODY_MARGIN_BYTES = 1024 * 1024;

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
  if (result.code === '28000') return reply(deps, request, { error: 'unauthorized' }, 401);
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
    return handleJson(request, deps, user.id, authorization);
  }
  if (!contentType.startsWith('multipart/form-data')) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }

  // Primero el tamaño, antes de leer el cuerpo. Con la cabecera y, si falta, contando lo que llega
  const limit = PDF_MAX_BYTES + BODY_MARGIN_BYTES;
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit)
    return reply(deps, request, { error: 'too_large' }, 413);
  // Luego el candado del panel (sesión, segundo factor, dispositivo y que sea instructor o admin), todavía sin leer el
  // cuerpo. Así un alumno no hace que la función cargue 26 MB. El permiso sobre la clase se revisa más abajo, porque
  // la clase viene dentro del formulario
  const gate = await deps.rpc(authorization, 'instr_my_profile', {});
  if (!gate.ok) return failureOf(deps, request, gate, 'lesson-file-upload');
  const body = await readLimited(request, limit);
  if (body === 'too_large') return reply(deps, request, { error: 'too_large' }, 413);
  let form: FormData;
  try {
    form = await new Response(body as unknown as BodyInit, {
      headers: { 'content-type': contentType },
    }).formData();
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

  // Quién puede con esta clase. Nadie sin permiso gasta almacenamiento
  const allowed = await deps.rpc(authorization, 'instr_can_upload_file', { p_lesson: lesson });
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

/** Lee el cuerpo y se rinde si pasa del tope, sin guardar de más */
async function readLimited(request: Request, max: number): Promise<Uint8Array | 'too_large'> {
  if (request.body === null) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return 'too_large';
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return all;
}

async function handleJson(
  request: Request,
  deps: LessonFileUploadDeps,
  userId: string,
  authorization: string,
): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = asRecord(JSON.parse(await request.text()));
  } catch {
    // Cuerpo vacío o roto, queda inválido abajo
  }
  if (body.action === 'sweep') return handleSweep(request, deps, authorization);
  const assetId = asString(body.assetId);
  if (body.action !== 'delete' || assetId === null || !UUID.test(assetId)) {
    return reply(deps, request, { error: 'invalid' }, 400);
  }
  // El candado de siempre con el token de quien llama, antes de usar la llave de servicio
  const allowed = await deps.rpc(authorization, 'instr_check_remove_file', {
    p_asset: assetId.toLowerCase(),
  });
  if (!allowed.ok) return failureOf(deps, request, allowed, 'lesson-file-upload');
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

/** Vacía del cubo los archivos de lo que se borró. Pide el mismo candado del panel, y quita lo que quedó pendiente */
async function handleSweep(
  request: Request,
  deps: LessonFileUploadDeps,
  authorization: string,
): Promise<Response> {
  const gate = await deps.rpc(authorization, 'instr_my_profile', {});
  if (!gate.ok) return failureOf(deps, request, gate, 'lesson-file-upload');
  const pending = await deps.serviceRpc('take_lesson_file_cleanup', { p_limit: 50 });
  if (!pending.ok) return failureOf(deps, request, pending, 'lesson-file-upload');
  const paths = Array.isArray(pending.data) ? pending.data : [];
  const done: string[] = [];
  for (const path of paths) {
    if (typeof path !== 'string' || !STORAGE_PATH.test(path) || path.includes('..')) continue;
    if (await deps.removeFile(path)) done.push(path);
    else deps.log('lesson-file-upload: un objeto sigue pendiente de limpiar');
  }
  if (done.length > 0) {
    const cleared = await deps.serviceRpc('clear_lesson_file_cleanup', { p_paths: done });
    if (!cleared.ok) return failureOf(deps, request, cleared, 'lesson-file-upload');
  }
  return reply(deps, request, { ok: true, removed: done.length }, 200);
}
