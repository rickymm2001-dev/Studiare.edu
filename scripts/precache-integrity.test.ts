// La huella de contenido del manifiesto de precarga y la regla que nunca guarda un HTML, con el sw.js que escribe Workbox
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateSW } from 'workbox-build';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  integrityOf,
  precacheManifestOf,
  withIntegrity,
  type PrecacheEntry,
} from './precache-integrity.ts';
import { precacheEntriesOf } from './precache-report.ts';
import { NEVER_CACHE_HTML } from './runtime-caches.ts';

describe('withIntegrity', () => {
  it('pone la huella solo a los archivos de assets/ que nadie modifica al servirlos', () => {
    const entries = ['assets/a-1.js', 'assets/a-1.css', 'assets/f-1.woff2', 'index.html', 'a.png'];
    const result = withIntegrity(
      entries.map((url): PrecacheEntry => ({ url })),
      (url) => Buffer.from(url),
    );
    expect(result.map((entry) => entry.integrity)).toEqual([
      integrityOf(Buffer.from('assets/a-1.js')),
      integrityOf(Buffer.from('assets/a-1.css')),
      integrityOf(Buffer.from('assets/f-1.woff2')),
      undefined,
      undefined,
    ]);
  });

  it('usa el formato de SRI que entiende el navegador', () => {
    expect(integrityOf(Buffer.from('console.log(1)'))).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/);
  });
});

describe('NEVER_CACHE_HTML', () => {
  const kept = async (status: number, type: string) =>
    (await NEVER_CACHE_HTML.cacheWillUpdate({
      response: new Response('x', { status, headers: { 'content-type': type } }),
    })) !== null;

  it('guarda el archivo de verdad y nunca un HTML ni un error', async () => {
    expect(await kept(200, 'application/javascript')).toBe(true);
    expect(await kept(200, 'font/woff2')).toBe(true);
    expect(await kept(200, 'text/html; charset=utf-8')).toBe(false);
    expect(await kept(404, 'application/javascript')).toBe(false);
  });
});

describe('el sw.js que escribe Workbox', () => {
  let dir = '';
  let worker = '';
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'studiare-sw-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    writeFileSync(join(dir, 'assets/a-1.js'), 'console.log(1)');
    await generateSW({
      globDirectory: dir,
      globPatterns: ['**/*.{js,html}'],
      swDest: join(dir, 'sw.js'),
      dontCacheBustURLsMatching: /^assets\//,
      manifestTransforms: [
        (entries) => ({
          manifest: withIntegrity(entries, (url) => readFileSync(join(dir, url))),
          warnings: [],
        }),
      ],
      runtimeCaching: [
        {
          urlPattern: /assets/,
          handler: 'CacheFirst',
          options: { cacheName: 'x', plugins: [NEVER_CACHE_HTML] },
        },
      ],
    });
    worker = readFileSync(join(dir, 'sw.js'), 'utf8');
  }, 60_000);
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('conserva la huella de cada archivo y la lectura encuentra las mismas entradas', () => {
    const entries = precacheManifestOf(worker);
    expect(entries.map((entry) => entry.url).sort()).toEqual(['assets/a-1.js', 'index.html']);
    expect(entries.map((entry) => entry.url)).toEqual(precacheEntriesOf(worker));
    expect(entries.find((entry) => entry.url === 'assets/a-1.js')?.integrity).toBe(
      integrityOf(Buffer.from('console.log(1)')),
    );
  });

  it('copia la regla completa, sin depender de nada de fuera', () => {
    expect(worker).toMatch(/cacheWillUpdate:.*text\/html/);
  });
});
