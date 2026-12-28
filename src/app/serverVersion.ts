// Pregunta al servidor qué versión de la app está publicada y la compara con la que corre en esta pestaña. El servidor
// la dice en version.json, con el commit completo (scripts/site-files.ts), y la pestaña la trae en VITE_BUILD_ID, los
// primeros 7 caracteres del mismo commit (vite.config.ts). Sirve para saber, después de que un archivo de la app no
// bajó, si de verdad hay una versión nueva que una recarga traería. Sin service worker, o con uno que ya es el de la
// versión nueva porque otra pestaña la aceptó, es la única forma de saberlo. Nunca lanza. No toca React.

/** Cuánto se espera la respuesta antes de darla por desconocida */
export const VERSION_CHECK_MS = 5_000;

/** Un commit, completo o recortado */
const COMMIT = /^[0-9a-f]{7,40}$/;

export interface VersionCheckEnvironment {
  /** El build que corre en esta pestaña. local o dev si no se construyó desde un commit */
  buildId: string;
  /** Dirección de version.json */
  url: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Para las pruebas. Sustituye a VERSION_CHECK_MS */
  waitMs?: number;
}

function browserEnvironment(): VersionCheckEnvironment {
  const buildId: unknown = import.meta.env.VITE_BUILD_ID;
  return {
    buildId: typeof buildId === 'string' ? buildId : '',
    url: `${import.meta.env.BASE_URL}version.json`,
    fetch: (url, init) => fetch(url, init),
  };
}

/** El commit de version.json, o null si la respuesta no es ese archivo */
async function publishedCommit(response: Response): Promise<string | null> {
  // Si el archivo no existe, Pages contesta la portada con 200. Eso no es una versión
  if (!response.ok || (response.headers.get('content-type') ?? '').includes('text/html')) {
    return null;
  }
  const body: unknown = await response.json();
  const commit =
    body !== null && typeof body === 'object' && 'commit' in body ? body.commit : undefined;
  return typeof commit === 'string' && COMMIT.test(commit.toLowerCase())
    ? commit.toLowerCase()
    : null;
}

/**
 * true si el servidor ya publica otra versión, false si es la misma que corre aquí, y null si no se puede saber (sin
 * red, sin version.json, una respuesta rara o un build sin commit)
 */
export async function serverHasNewerVersion(
  env: VersionCheckEnvironment = browserEnvironment(),
): Promise<boolean | null> {
  const running = env.buildId.trim().toLowerCase();
  if (!COMMIT.test(running)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, env.waitMs ?? VERSION_CHECK_MS);
  try {
    // Sin pasar por la caché del navegador, que podría guardar el archivo de la versión anterior
    const response = await env.fetch(env.url, { cache: 'no-store', signal: controller.signal });
    const published = await publishedCommit(response);
    if (published === null) return null;
    return !published.startsWith(running) && !running.startsWith(published);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
