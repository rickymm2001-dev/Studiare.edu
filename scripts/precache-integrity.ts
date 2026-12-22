// La huella de contenido (SRI) de cada archivo que el service worker precarga. Workbox acepta un campo integrity por
// entrada de su manifiesto y lo pone en la petición de la instalación. Si lo que llega no es byte por byte el archivo
// del build, el navegador rechaza la petición, la instalación falla completa y la versión anterior sigue al mando hasta
// el siguiente intento. Sin esto Workbox solo mira que el código sea menor de 400, y el 22 de diciembre de 2026 guardó
// la portada (HTML con 200) en la dirección de dos archivos de JavaScript.
import { createHash } from 'node:crypto';

export interface PrecacheEntry {
  url: string;
  integrity?: string | undefined;
}

/**
 * Los archivos que llevan huella de contenido. Solo los de assets/ que la red entrega tal cual. index.html y las
 * imágenes se quedan fuera porque Cloudflare tiene funciones que los modifican al servirlos (ofuscar correos, comprimir
 * imágenes), y prender una desde el panel dejaría sin instalar todas las versiones siguientes
 */
const WITH_INTEGRITY = /^assets\/.+\.(?:m?js|css|woff2)$/;

export const integrityOf = (content: Uint8Array): string =>
  `sha256-${createHash('sha256').update(content).digest('base64')}`;

/** Agrega integrity a las entradas de assets/. readFile recibe la dirección relativa a la carpeta del build */
export function withIntegrity<T extends PrecacheEntry>(
  entries: readonly T[],
  readFile: (url: string) => Uint8Array,
): T[] {
  return entries.map((entry) =>
    WITH_INTEGRITY.test(entry.url)
      ? { ...entry, integrity: integrityOf(readFile(entry.url)) }
      : entry,
  );
}

/** Las entradas del manifiesto de precarga, con su huella, leídas del sw.js que escribe Workbox */
export function precacheManifestOf(swSource: string): PrecacheEntry[] {
  const list = /precacheAndRoute\(\[(.*?)\],\{/s.exec(swSource)?.[1] ?? '';
  return [...list.matchAll(/\{([^{}]*)\}/g)].flatMap(([, body = '']) => {
    const url = /(?:^|,)url:"([^"]+)"/.exec(body)?.[1];
    const integrity = /(?:^|,)integrity:"([^"]+)"/.exec(body)?.[1];
    return url === undefined ? [] : [{ url, integrity }];
  });
}
