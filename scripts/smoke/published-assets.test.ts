// La revisión de lo publicado contra un sitio de mentira que cambia de versión, como lo hace Cloudflare al propagar
import { describe, expect, it, vi } from 'vitest';
import { integrityOf } from '../precache-integrity.ts';
import {
  checkPublished,
  parsePublishedArgs,
  STABLE_READS,
  waitForCommit,
  type PublishedDeps,
} from './published-assets.ts';

const BASE = 'https://tudominio.mx';
const COMMIT = '2b8a46e90123456789abcdef0123456789abcdef';
const CODE = 'console.log(1)';
const WORKER = `s.precacheAndRoute([{url:"index.html",revision:"1"},{url:"assets/a-1.js",revision:null,integrity:"${integrityOf(Buffer.from(CODE))}"}],{})`;

const reply = (body: string, type: string, status = 200, cache = 'public, max-age=0') =>
  new Response(body, { status, headers: { 'content-type': type, 'cache-control': cache } });
const page = () => reply('<html>portada</html>', 'text/html; charset=utf-8');

/** Un sitio sano. override contesta antes, y con null deja la respuesta sana */
function site(override: (url: URL) => Response | null = () => null) {
  const asked: URL[] = [];
  const lines: string[] = [];
  const deps: PublishedDeps = {
    fetch: vi.fn((input: string) => {
      const url = new URL(input);
      asked.push(url);
      const special = override(url);
      if (special) return Promise.resolve(special);
      if (url.pathname === '/version.json')
        return Promise.resolve(reply(JSON.stringify({ commit: COMMIT }), 'application/json'));
      if (url.pathname === '/sw.js') return Promise.resolve(reply(WORKER, 'text/javascript'));
      if (url.pathname === '/assets/a-1.js') return Promise.resolve(reply(CODE, 'text/javascript'));
      if (url.pathname.startsWith('/assets/'))
        return Promise.resolve(reply('no', 'text/html', 404, 'no-store'));
      return Promise.resolve(page());
    }) as unknown as typeof fetch,
    sleep: () => Promise.resolve(),
    log: (line) => lines.push(line),
  };
  return { deps, asked, lines };
}
const args = { url: BASE, commit: COMMIT, waitMinutes: 20 };

describe('parsePublishedArgs', () => {
  it('lee la dirección, el commit y la espera, y rechaza lo demás', () => {
    expect(parsePublishedArgs([BASE])).toEqual({ url: BASE, commit: null, waitMinutes: 20 });
    expect(parsePublishedArgs([BASE, '--commit', COMMIT, '--wait-minutes', '5'])).toEqual({
      url: BASE,
      commit: COMMIT,
      waitMinutes: 5,
    });
    for (const bad of [
      [],
      ['tudominio.mx'],
      [BASE, '--commit'],
      [BASE, '--commit', 'x; rm'],
      [BASE, '--otra', '1'],
    ])
      expect(parsePublishedArgs(bad), bad.join(' ')).toBeNull();
  });
});

describe('waitForCommit', () => {
  it('no se confía mientras el sitio alterna entre la versión vieja y la nueva', async () => {
    let reads = 0;
    const { deps } = site(() => {
      reads += 1;
      // Los nodos viejos contestan la portada, porque su versión no trae version.json
      return reads === 3 || reads === 6 ? page() : null;
    });
    expect(await waitForCommit(deps, BASE, COMMIT, 20)).toBe(true);
    expect(reads).toBe(6 + STABLE_READS);
  });

  it('se rinde al acabarse el tiempo', async () => {
    expect(await waitForCommit(site(page).deps, BASE, COMMIT, 1)).toBe(false);
  });
});

describe('checkPublished', () => {
  it('con todo bien, evita la caché antes de pedir las direcciones de los alumnos', async () => {
    const { deps, asked } = site();
    expect(await checkPublished(args, deps)).toBe(true);
    const asset = asked.filter((url) => url.pathname === '/assets/a-1.js');
    expect(asset).toHaveLength(2);
    expect(asset[0]?.search).toMatch(/^\?sin-cache=/);
    expect(asset[1]?.search).toBe('');
  });

  it('si la versión nueva no llega, no pide ningún archivo', async () => {
    const { deps, asked } = site((url) => (url.pathname === '/version.json' ? page() : null));
    expect(await checkPublished({ ...args, waitMinutes: 1 }, deps)).toBe(false);
    expect(new Set(asked.map((url) => url.pathname))).toEqual(new Set(['/version.json']));
  });

  it.each([
    ['la portada en lugar del archivo', page, /a-1\.js tipo text\/html/],
    ['otro contenido', () => reply('otro', 'text/javascript'), /no es el del build/],
    ['un 404', () => reply('', 'text/html', 404), /código 404/],
  ])('falla con %s, y nunca pide la dirección sin el parámetro', async (_name, bad, expected) => {
    const { deps, asked, lines } = site((url) =>
      url.pathname === '/assets/a-1.js' ? bad() : null,
    );
    expect(await checkPublished(args, deps)).toBe(false);
    expect(lines.join()).toMatch(expected);
    expect(asked.filter((url) => url.pathname === '/assets/a-1.js' && url.search === '')).toEqual(
      [],
    );
  });

  it('falla si solo la caché guarda la portada, y dice qué purgar', async () => {
    const { deps, lines } = site((url) =>
      url.pathname === '/assets/a-1.js' && url.search === '' ? page() : null,
    );
    expect(await checkPublished(args, deps)).toBe(false);
    expect(lines.join()).toMatch(/Purga en Cloudflare.*\/assets\/a-1\.js/s);
  });

  it('falla si un archivo que no existe contesta la portada', async () => {
    const { deps, lines } = site((url) => (url.pathname.includes('no-existe') ? page() : null));
    expect(await checkPublished(args, deps)).toBe(false);
    expect(lines.join()).toContain('código 200 y debía ser 404');
  });
});
