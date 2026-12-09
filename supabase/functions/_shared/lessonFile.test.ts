import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import {
  FILE_URL_TTL_SECONDS,
  handleLessonFile,
  safeDownloadName,
  type LessonFileDeps,
  type RpcResult,
  type SignFileResult,
} from './video.ts';

const ASSET = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const PATH = 'c2300000-0000-4000-8000-000000000001/aaaa1111-0000-4000-8000-000000000002.pdf';
const APP = 'https://app.ejemplo.mx';
const SIGNED = 'https://proyecto.supabase.co/storage/v1/object/sign/lesson-files/x?token=t';

const GRANT: Json = { ok: true, path: PATH, kind: 'pdf', title: 'Apuntes de Tórax' };

function harness(
  options: {
    grant?: Json;
    rpc?: RpcResult;
    sign?: SignFileResult;
  } = {},
) {
  const rpcCalls: { authorization: string; name: string; args: Json }[] = [];
  const signCalls: { path: string; expiresIn: number; downloadName: string }[] = [];
  const logs: string[] = [];
  let fetchCount = 0;
  const deps: LessonFileDeps = {
    env: { APP_URL: `${APP}/Studiare/` },
    now: () => 0,
    log: (line) => logs.push(line),
    fetch: () => {
      fetchCount += 1;
      return Promise.reject(new Error('no debía llamarse'));
    },
    authenticate: (authorization) =>
      Promise.resolve(
        authorization === 'Bearer sesion-valida' ? { id: 'user-1', email: 'a@x.mx' } : null,
      ),
    rpc: (authorization, name, args) => {
      rpcCalls.push({ authorization, name, args });
      return Promise.resolve(options.rpc ?? { ok: true, data: options.grant ?? GRANT });
    },
    serviceRpc: () => Promise.reject(new Error('no debía usarse la llave de servicio en la base')),
    signFile: (path, expiresIn, downloadName) => {
      signCalls.push({ path, expiresIn, downloadName });
      return Promise.resolve(options.sign ?? { ok: true, url: SIGNED });
    },
  };
  return { deps, rpcCalls, signCalls, logs, fetchCount: () => fetchCount };
}

const post = (body: unknown, token: string | null = 'Bearer sesion-valida') =>
  new Request('https://proyecto.supabase.co/functions/v1/lesson-file', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: APP,
      ...(token === null ? {} : { authorization: token }),
    },
    body: JSON.stringify(body),
  });

const read = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe('lesson-file', () => {
  it('con acceso firma por 60 segundos y contesta solo la dirección', async () => {
    const h = harness();
    const response = await handleLessonFile(post({ asset: ASSET }), h.deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await read(response)).toEqual({ url: SIGNED });
    expect(h.signCalls).toEqual([
      { path: PATH, expiresIn: FILE_URL_TTL_SECONDS, downloadName: 'Apuntes de Torax.pdf' },
    ]);
    expect(FILE_URL_TTL_SECONDS).toBe(60);
  });

  it('nunca devuelve la ruta del objeto', async () => {
    const response = await handleLessonFile(post({ asset: ASSET }), harness().deps);
    const text = await response.text();
    expect(text).not.toContain(PATH);
    expect(text).not.toContain('c2300000');
    expect(text).not.toContain('path');
  });

  it('llama a la base con el token del alumno y no con la llave de servicio', async () => {
    const h = harness();
    await handleLessonFile(post({ asset: ASSET }), h.deps);
    expect(h.rpcCalls).toEqual([
      {
        authorization: 'Bearer sesion-valida',
        name: 'lesson_file_grant',
        args: { p_asset: ASSET },
      },
    ]);
  });

  it('sin acceso o desde otro dispositivo contesta solo la razón y no firma nada', async () => {
    for (const reason of ['no_access', 'device']) {
      const h = harness({ grant: { ok: false, reason } });
      const response = await handleLessonFile(post({ asset: ASSET }), h.deps);
      expect(response.status).toBe(403);
      expect(await response.clone().text()).not.toMatch(/url|path|storage|token/i);
      expect(await read(response)).toEqual({ error: reason });
      expect(h.signCalls).toEqual([]);
    }
  });

  it('una razón desconocida se trata como sin acceso', async () => {
    const h = harness({ grant: { ok: false, reason: 'otra' } });
    const response = await handleLessonFile(post({ asset: ASSET }), h.deps);
    expect(await read(response)).toEqual({ error: 'no_access' });
    expect(h.signCalls).toEqual([]);
  });

  it('sin sesión contesta 401 y no llama a la base ni firma', async () => {
    for (const token of [null, 'Bearer nadie', 'Basic abc']) {
      const h = harness();
      const response = await handleLessonFile(post({ asset: ASSET }, token), h.deps);
      expect(response.status).toBe(401);
      expect(await read(response)).toEqual({ error: 'unauthorized' });
      expect(h.rpcCalls).toEqual([]);
      expect(h.signCalls).toEqual([]);
    }
  });

  it('si la base no ve una sesión (42501) contesta unauthorized', async () => {
    const h = harness({ rpc: { ok: false, status: 403, code: '42501' } });
    const response = await handleLessonFile(post({ asset: ASSET }), h.deps);
    expect(response.status).toBe(401);
    expect(await read(response)).toEqual({ error: 'unauthorized' });
  });

  it('un recurso que no es un uuid no llega a la base', async () => {
    for (const body of [{}, { asset: 'x' }, { asset: 5 }, { asset: `${ASSET}/../x` }]) {
      const h = harness();
      const response = await handleLessonFile(post(body), h.deps);
      expect(response.status).toBe(400);
      expect(h.rpcCalls).toEqual([]);
    }
  });

  it('una ruta que no tiene la forma esperada no se firma', async () => {
    for (const path of ['../otra/x.pdf', '/abs.pdf', 'a b.pdf', null, 5]) {
      const h = harness({ grant: { ok: true, path, kind: 'pdf', title: 'x' } });
      const response = await handleLessonFile(post({ asset: ASSET }), h.deps);
      expect(response.status).toBe(502);
      expect(h.signCalls).toEqual([]);
    }
  });

  it('si falta la configuración contesta not_configured y si la firma falla unavailable', async () => {
    const missing = await handleLessonFile(
      post({ asset: ASSET }),
      harness({ sign: { ok: false, reason: 'not_configured' } }).deps,
    );
    expect(missing.status).toBe(503);
    expect(await read(missing)).toEqual({ error: 'not_configured' });
    const failed = await handleLessonFile(
      post({ asset: ASSET }),
      harness({ sign: { ok: false, reason: 'failed' } }).deps,
    );
    expect(failed.status).toBe(502);
    expect(await read(failed)).toEqual({ error: 'unavailable' });
  });

  it('un fallo de la base es un 502 sin detalles', async () => {
    const response = await handleLessonFile(
      post({ asset: ASSET }),
      harness({ rpc: { ok: false, status: 500, code: 'XX000' } }).deps,
    );
    expect(response.status).toBe(502);
  });

  it('solo acepta POST y contesta el preflight de CORS', async () => {
    const h = harness();
    const get = await handleLessonFile(
      new Request('https://proyecto.supabase.co/functions/v1/lesson-file', { method: 'GET' }),
      h.deps,
    );
    expect(get.status).toBe(405);
    const options = await handleLessonFile(
      new Request('https://proyecto.supabase.co/functions/v1/lesson-file', {
        method: 'OPTIONS',
        headers: { origin: APP },
      }),
      h.deps,
    );
    expect(options.status).toBe(204);
  });
});

describe('safeDownloadName', () => {
  it('quita acentos y signos, y usa la extensión de la ruta', () => {
    expect(safeDownloadName('Apuntes: Tórax/1', 'a/b.PDF')).toBe('Apuntes- Torax-1.pdf');
    expect(safeDownloadName('mapa.png', 'x/y.png')).toBe('mapa.png');
    expect(safeDownloadName('', 'x/y.webp')).toBe('archivo.webp');
    expect(safeDownloadName('"\r\n../..', 'x/y.pdf')).toBe('archivo.pdf');
  });
  it('no pasa de 80 caracteres en el nombre', () => {
    expect(safeDownloadName('a'.repeat(300), 'x/y.pdf').length).toBe(84);
  });
});
