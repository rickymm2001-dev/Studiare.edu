// Simula una publicación nueva de la app, para las pruebas de cómo llega una versión nueva (pwa.spec.ts). Se pone delante
// de la vista previa y pasa todo tal cual. Al publicar, sw.js anuncia otro index.html y ese index.html lleva una etiqueta
// con el número de la versión, que es lo que ve el navegador cuando se publica de verdad. Lo demás no cambia, así que el
// service worker nuevo se instala en un momento. Sin caché, para que el navegador revise sw.js de verdad
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ReleaseServer {
  /** http://127.0.0.1:PUERTO */
  origin: string;
  /** Publica otra versión y devuelve su número. La primera, la de la vista previa, es la 1 */
  publish: () => number;
  close: () => Promise<void>;
}

/** Cambia la revisión con la que el service worker anuncia index.html */
function withNewIndex(worker: string, release: number): string {
  const entry = [...worker.matchAll(/\{[^{}]*\}/g)]
    .map(([text]) => text)
    .find((text) => /url:\s*"index\.html"/.test(text));
  if (!entry) throw new Error('sw.js no precarga index.html');
  return worker.replace(
    entry,
    entry.replace(/revision:\s*"[^"]*"/, `revision:"publicacion-${String(release)}"`),
  );
}

const withRelease = (html: string, release: number) =>
  html.replace('<head>', `<head><meta name="publicacion" content="${String(release)}">`);

export async function startReleaseServer(previewUrl: string): Promise<ReleaseServer> {
  let release = 1;
  const server: Server = createServer((request, response) => {
    void (async () => {
      const path = request.url ?? '/';
      const upstream = await fetch(new URL(path, previewUrl), {
        headers: { accept: request.headers.accept ?? '*/*' },
      });
      const type = upstream.headers.get('content-type') ?? 'application/octet-stream';
      let body = Buffer.from(await upstream.arrayBuffer());
      if (release > 1 && path.split('?')[0] === '/sw.js') {
        body = Buffer.from(withNewIndex(body.toString('utf8'), release));
      } else if (release > 1 && type.includes('text/html')) {
        body = Buffer.from(withRelease(body.toString('utf8'), release));
      }
      response
        .writeHead(upstream.status, { 'content-type': type, 'cache-control': 'no-store' })
        .end(body);
    })().catch(() => {
      response.writeHead(502).end();
    });
  });
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    publish: () => {
      release += 1;
      return release;
    },
    close: () =>
      new Promise<void>((closed) => {
        server.close(() => {
          closed();
        });
        server.closeAllConnections();
      }),
  };
}
