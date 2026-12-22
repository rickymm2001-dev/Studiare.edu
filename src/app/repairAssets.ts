// Repara los archivos dañados antes de recargar. Si en la dirección de un archivo de JavaScript o de estilos quedó
// guardada otra cosa (la portada en HTML, como el 22 de diciembre de 2026), recargar no basta, porque el service worker
// vuelve a servir lo mismo. Aquí se borra lo dañado de los cachés del service worker y se pide de nuevo sin pasar por la
// caché del navegador, que además la deja corregida. Nunca lanza ni tarda más de REPAIR_WAIT_MS. No toca React.

/** Cuánto se espera a que los archivos reparados bajen antes de seguir con la recarga */
export const REPAIR_WAIT_MS = 8_000;

const ASSET_PATH = /\/assets\/[^/]+\.(?:m?js|css|woff2|wasm)$/;

export interface RepairEnvironment {
  /** undefined si el navegador no lo tiene o no lo permite */
  caches: Pick<CacheStorage, 'keys' | 'open'> | undefined;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  origin: string;
  waitMs?: number;
}

function browserEnvironment(): RepairEnvironment {
  return {
    caches: typeof caches === 'undefined' ? undefined : caches,
    fetch: (url, init) => fetch(url, init),
    origin: window.location.origin,
  };
}

/** Dirección sin consulta si es un archivo de assets/ de este sitio, o null */
function assetUrl(raw: string, origin: string): string | null {
  try {
    const url = new URL(raw);
    return url.origin === origin && ASSET_PATH.test(url.pathname) ? origin + url.pathname : null;
  } catch {
    return null;
  }
}

const isDamaged = (response: Response): boolean =>
  !response.ok || (response.headers.get('content-type') ?? '').toLowerCase().includes('text/html');

/** Borra de todos los cachés los archivos de assets/ que guardan otra cosa y devuelve sus direcciones */
async function dropDamaged(env: RepairEnvironment): Promise<string[]> {
  const dropped: string[] = [];
  if (!env.caches) return dropped;
  for (const name of await env.caches.keys()) {
    const cache = await env.caches.open(name);
    for (const request of await cache.keys()) {
      const url = assetUrl(request.url, env.origin);
      if (url === null) continue;
      const response = await cache.match(request);
      if (response && isDamaged(response) && (await cache.delete(request))) dropped.push(url);
    }
  }
  return dropped;
}

async function repair(error: unknown, env: RepairEnvironment): Promise<void> {
  const urls = new Set<string>();
  // Chrome y Firefox nombran en el mensaje el archivo que falló. Safari no
  const message = error instanceof Error ? error.message : '';
  const named = assetUrl(/https?:\/\/[^\s'"]+/.exec(message)?.[0] ?? '', env.origin);
  if (named !== null) urls.add(named);
  try {
    for (const url of await dropDamaged(env)) urls.add(url);
  } catch {
    // Sin acceso a los cachés se sigue con el archivo que nombra el error
  }
  await Promise.allSettled(
    [...urls].map(async (url) => {
      const response = await env.fetch(url, { cache: 'reload' });
      // El navegador solo guarda la respuesta completa si alguien la termina de leer
      await response.arrayBuffer();
    }),
  );
}

export async function repairDamagedAssets(
  error: unknown,
  env: RepairEnvironment = browserEnvironment(),
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    repair(error, env).catch(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, env.waitMs ?? REPAIR_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}
