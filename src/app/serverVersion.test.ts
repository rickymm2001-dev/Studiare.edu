import { describe, expect, it, vi, type Mock } from 'vitest';
import {
  serverHasNewerVersion,
  VERSION_CHECK_MS,
  type VersionCheckEnvironment,
} from './serverVersion';

const RUNNING = '2b8a46e';
const SAME = '2b8a46e90123456789abcdef0123456789abcdef';
const NEWER = '9f3c1d0aa123456789abcdef0123456789abcdef';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });

type Fetch = VersionCheckEnvironment['fetch'];

function environment(
  reply: () => Promise<Response>,
  extra: Partial<Omit<VersionCheckEnvironment, 'fetch'>> = {},
): VersionCheckEnvironment & { fetch: Mock<Fetch> } {
  const fetch = vi.fn<Fetch>(() => reply());
  return { buildId: RUNNING, url: '/version.json', ...extra, fetch };
}

describe('serverHasNewerVersion', () => {
  it('es true si el servidor publica otro commit y false si es el mismo que corre aquí', async () => {
    expect(
      await serverHasNewerVersion(environment(() => Promise.resolve(json({ commit: NEWER })))),
    ).toBe(true);
    expect(
      await serverHasNewerVersion(environment(() => Promise.resolve(json({ commit: SAME })))),
    ).toBe(false);
    // Mayúsculas o el commit recortado en version.json siguen siendo el mismo
    expect(
      await serverHasNewerVersion(
        environment(() => Promise.resolve(json({ commit: SAME.toUpperCase() }))),
      ),
    ).toBe(false);
    expect(
      await serverHasNewerVersion(environment(() => Promise.resolve(json({ commit: RUNNING })))),
    ).toBe(false);
  });

  it('pide version.json sin pasar por la caché del navegador', async () => {
    const env = environment(() => Promise.resolve(json({ commit: SAME })));
    await serverHasNewerVersion(env);
    expect(env.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = env.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/version.json');
    expect(init.cache).toBe('no-store');
  });

  it('un build sin commit no pregunta y no sabe', async () => {
    for (const buildId of ['local', 'dev', '', 'no es un commit']) {
      const env = environment(() => Promise.resolve(json({ commit: NEWER })), { buildId });
      expect(await serverHasNewerVersion(env), buildId).toBeNull();
      expect(env.fetch).not.toHaveBeenCalled();
    }
  });

  it('no sabe si version.json no existe, es la portada, trae otra cosa o no hay red', async () => {
    const replies: (() => Promise<Response>)[] = [
      // Pages contesta la portada con 200 cuando el archivo no existe
      () =>
        Promise.resolve(
          new Response('<!doctype html><title>Studiare</title>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
        ),
      () => Promise.resolve(json({ commit: NEWER }, { status: 404 })),
      () => Promise.resolve(json({ otro: NEWER })),
      () => Promise.resolve(json({ commit: 'no es un commit' })),
      () => Promise.resolve(json(null)),
      () => Promise.resolve(new Response('{roto', { status: 200 })),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ];
    for (const [index, reply] of replies.entries()) {
      expect(await serverHasNewerVersion(environment(reply)), String(index)).toBeNull();
    }
  });

  it('si el servidor tarda, se rinde a tiempo y no sabe', async () => {
    vi.useFakeTimers();
    try {
      const env = environment(() => new Promise<Response>(() => undefined));
      env.fetch.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('Tardó demasiado', 'AbortError'));
            });
          }),
      );
      const answer = serverHasNewerVersion(env);
      await vi.advanceTimersByTimeAsync(VERSION_CHECK_MS);
      expect(await answer).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
