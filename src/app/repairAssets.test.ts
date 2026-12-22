import { describe, expect, it, vi } from 'vitest';
import { repairDamagedAssets, type RepairEnvironment } from './repairAssets';

const ORIGIN = 'https://studiare.com.mx';
const html = () => new Response('<html>', { headers: { 'content-type': 'text/html' } });
const js = () => new Response('1', { headers: { 'content-type': 'application/javascript' } });

/** Cachés de mentira, cada uno con sus direcciones y respuestas */
function fakeCaches(content: Record<string, Record<string, Response>>) {
  const stores = new Map(
    Object.entries(content).map(([name, items]) => [name, new Map(Object.entries(items))]),
  );
  const caches = {
    keys: () => Promise.resolve([...stores.keys()]),
    open: (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      return Promise.resolve({
        keys: () => Promise.resolve([...store.keys()].map((url) => ({ url }))),
        match: ({ url }: { url: string }) => Promise.resolve(store.get(url)),
        delete: ({ url }: { url: string }) => Promise.resolve(store.delete(url)),
      });
    },
  } as unknown as RepairEnvironment['caches'];
  return { caches, urls: (name: string) => [...(stores.get(name)?.keys() ?? [])] };
}

describe('repairDamagedAssets', () => {
  it('borra de los cachés los archivos que guardan un HTML y los pide de nuevo sin caché', async () => {
    const { caches, urls } = fakeCaches({
      precache: {
        [`${ORIGIN}/assets/bueno-1.js`]: js(),
        [`${ORIGIN}/assets/malo-1.js`]: html(),
        [`${ORIGIN}/index.html?__WB_REVISION__=1`]: html(),
      },
      'on-demand-assets': { [`${ORIGIN}/assets/malo-2.css`]: html() },
    });
    const fetch = vi.fn(() => Promise.resolve(js()));
    // El error nombra la pantalla, y el dañado es otro archivo que ella importa. Es lo que pasó
    await repairDamagedAssets(
      new TypeError(
        `Failed to fetch dynamically imported module: ${ORIGIN}/assets/ReviewScreen-1.js`,
      ),
      { caches, fetch, origin: ORIGIN },
    );
    expect(urls('precache')).toEqual([
      `${ORIGIN}/assets/bueno-1.js`,
      `${ORIGIN}/index.html?__WB_REVISION__=1`,
    ]);
    expect(urls('on-demand-assets')).toEqual([]);
    expect(fetch.mock.calls).toEqual(
      ['ReviewScreen-1.js', 'malo-1.js', 'malo-2.css'].map((name) => [
        `${ORIGIN}/assets/${name}`,
        { cache: 'reload' },
      ]),
    );
  });

  it('no pide nada de otro sitio ni nada que no sea un archivo de assets/', async () => {
    const fetch = vi.fn(() => Promise.resolve(js()));
    for (const url of ['https://otro.example/assets/a-1.js', `${ORIGIN}/repasar`]) {
      await repairDamagedAssets(new TypeError(`Failed to fetch ${url}`), {
        caches: undefined,
        fetch,
        origin: ORIGIN,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('no lanza si los cachés o la red fallan, y no espera para siempre', async () => {
    const error = new TypeError(`Failed: ${ORIGIN}/assets/a-1.js`);
    const broken = { keys: () => Promise.reject(new Error('bloqueado')), open: vi.fn() };
    await expect(
      repairDamagedAssets(error, {
        caches: broken,
        fetch: () => Promise.reject(new TypeError('sin red')),
        origin: ORIGIN,
      }),
    ).resolves.toBeUndefined();
    await expect(
      repairDamagedAssets(error, {
        caches: undefined,
        fetch: () => new Promise<Response>(() => undefined),
        origin: ORIGIN,
        waitMs: 5,
      }),
    ).resolves.toBeUndefined();
  });
});
