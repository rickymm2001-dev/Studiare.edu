import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import {
  IMAGE_MAX_BYTES,
  handleLessonFileUpload,
  sniffFile,
  type LessonFileUploadDeps,
} from './lessonFileUpload.ts';
import type { RpcResult } from './video.ts';

const LESSON = 'c2300000-0000-4000-8000-000000000001';
const ASSET = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const APP = 'https://app.ejemplo.mx';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);

function harness(
  options: { allowed?: RpcResult; saved?: RpcResult; removed?: RpcResult; put?: boolean } = {},
) {
  const rpcCalls: { name: string; args: Json }[] = [];
  const serviceCalls: { name: string; args: Json }[] = [];
  const puts: { path: string; contentType: string }[] = [];
  const removals: string[] = [];
  const deps: LessonFileUploadDeps = {
    env: { APP_URL: `${APP}/Studiare/` },
    now: () => 0,
    log: () => undefined,
    fetch: () => Promise.reject(new Error('no debía llamarse')),
    authenticate: (authorization) =>
      Promise.resolve(authorization === 'Bearer valida' ? { id: 'user-1', email: 'a@x.mx' } : null),
    rpc: (_authorization, name, args) => {
      rpcCalls.push({ name, args });
      return Promise.resolve(options.allowed ?? { ok: true, data: true });
    },
    serviceRpc: (name, args) => {
      serviceCalls.push({ name, args });
      if (name === 'remove_lesson_file') {
        return Promise.resolve(options.removed ?? { ok: true, data: `${LESSON}/x.pdf` });
      }
      return Promise.resolve(options.saved ?? { ok: true, data: ASSET });
    },
    putFile: (path, _bytes, contentType) => {
      puts.push({ path, contentType });
      return Promise.resolve(options.put ?? true);
    },
    removeFile: (path) => {
      removals.push(path);
      return Promise.resolve(true);
    },
  };
  return { deps, rpcCalls, serviceCalls, puts, removals };
}

function upload(bytes: Uint8Array, token: string | null = 'Bearer valida', name = 'a.pdf') {
  const form = new FormData();
  form.set('lessonId', LESSON);
  form.set('title', 'Apuntes');
  form.set('file', new Blob([bytes as BlobPart]), name);
  return new Request('https://proyecto.supabase.co/functions/v1/lesson-file-upload', {
    method: 'POST',
    headers: { origin: APP, ...(token ? { authorization: token } : {}) },
    body: form,
  });
}

describe('sniffFile', () => {
  it('reconoce PDF, PNG, JPEG y WebP por sus bytes y rechaza lo demás', () => {
    expect(sniffFile(PDF)?.ext).toBe('pdf');
    expect(sniffFile(PNG)?.ext).toBe('png');
    expect(sniffFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe('jpg');
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(sniffFile(webp)?.ext).toBe('webp');
    expect(sniffFile(EXE)).toBeNull();
  });
});

describe('lesson-file-upload', () => {
  it('sin sesión contesta 401 y no toca nada', async () => {
    const h = harness();
    const res = await handleLessonFileUpload(upload(PDF, null), h.deps);
    expect(res.status).toBe(401);
    expect(h.puts).toHaveLength(0);
  });

  it('sin permiso sobre la clase no sube nada', async () => {
    const h = harness({ allowed: { ok: true, data: false } });
    const res = await handleLessonFileUpload(upload(PDF), h.deps);
    expect(res.status).toBe(403);
    expect(h.puts).toHaveLength(0);
    expect(h.serviceCalls).toHaveLength(0);
  });

  it('sube un PDF con una ruta que arma el servidor y lo registra a nombre de quien llama', async () => {
    const h = harness();
    const res = await handleLessonFileUpload(upload(PDF, 'Bearer valida', 'x.png'), h.deps);
    expect(res.status).toBe(200);
    expect(h.puts[0]?.path).toMatch(new RegExp(`^${LESSON}/[0-9a-f-]{36}[.]pdf$`));
    expect(h.puts[0]?.contentType).toBe('application/pdf');
    expect(h.serviceCalls[0]).toMatchObject({
      name: 'register_lesson_file',
      args: { p_user: 'user-1', p_lesson: LESSON, p_kind: 'pdf', p_title: 'Apuntes' },
    });
  });

  it('decide el tipo por el contenido y no por el nombre', async () => {
    const h = harness();
    const res = await handleLessonFileUpload(upload(EXE, 'Bearer valida', 'bonito.pdf'), h.deps);
    expect(res.status).toBe(415);
    expect(h.puts).toHaveLength(0);
  });

  it('una imagen mayor al tope se rechaza', async () => {
    const h = harness();
    const big = new Uint8Array(IMAGE_MAX_BYTES + 1);
    big.set(PNG);
    const res = await handleLessonFileUpload(upload(big), h.deps);
    expect(res.status).toBe(413);
    expect(h.puts).toHaveLength(0);
  });

  it('si el registro falla, borra el objeto subido', async () => {
    const h = harness({ saved: { ok: false, status: 400, code: '22023' } });
    const res = await handleLessonFileUpload(upload(PDF), h.deps);
    expect(res.status).toBe(422);
    expect(h.removals).toEqual([h.puts[0]?.path]);
  });

  it('quitar un archivo borra el objeto que la base devuelve', async () => {
    const h = harness();
    const req = new Request('https://proyecto.supabase.co/functions/v1/lesson-file-upload', {
      method: 'POST',
      headers: { origin: APP, authorization: 'Bearer valida', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'delete', assetId: ASSET }),
    });
    const res = await handleLessonFileUpload(req, h.deps);
    expect(res.status).toBe(200);
    expect(h.serviceCalls[0]).toMatchObject({ name: 'remove_lesson_file', args: { p_user: 'user-1', p_asset: ASSET } });
    expect(h.removals).toEqual([`${LESSON}/x.pdf`]);
  });
});
