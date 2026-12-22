// Revisa, después de publicar, que cada archivo que el service worker precarga llegue bien desde la red. Sin llaves y sin
// dependencias. Nació del 22 de diciembre de 2026, cuando alguien pidió dos archivos nuevos mientras Cloudflare cambiaba
// de versión y la caché guardó la portada en su lugar. Uso
//   node scripts/smoke/published-assets.ts DIRECCIÓN [--commit SHA] [--wait-minutes 20]
// Código de salida. 0 si todo pasa, 1 si algo falla y 2 si los argumentos no sirven.
//
// El orden importa, para que esta prueba no sea la que ensucie la caché
//   1. Con --commit espera a que /version.json diga ese commit STABLE_READS veces seguidas
//   2. Pide todo con un parámetro de consulta único. La caché de la zona usa la consulta como parte de su llave, así que
//      una respuesta equivocada no se queda en la dirección que usan los alumnos
//   3. Solo si el paso 2 salió bien pide las direcciones tal como las pide el navegador, para encontrar una dañada
// Mira desde un solo lugar, el de la máquina que la corre. No puede ver la caché de otros centros de datos
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { siteUrlOf } from '../site-files.ts';
import { integrityOf, precacheManifestOf, type PrecacheEntry } from '../precache-integrity.ts';

export const POLL_MS = 15_000;
/** Lecturas seguidas con el commit nuevo antes de creer que ya se propagó. Con POLL_MS son unos 2 minutos */
export const STABLE_READS = 8;
export const ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 20_000;
const CONCURRENCY = 8;

export const USAGE =
  'Uso: node scripts/smoke/published-assets.ts DIRECCIÓN [--commit SHA] [--wait-minutes 20]';

export interface PublishedArgs {
  url: string;
  commit: string | null;
  waitMinutes: number;
}

/** Lee los argumentos. null si alguno no sirve */
export function parsePublishedArgs(argv: readonly string[]): PublishedArgs | null {
  const [raw, ...rest] = argv;
  const url = siteUrlOf(raw);
  if (url === undefined || rest.length % 2 !== 0) return null;
  let commit: string | null = null;
  let waitMinutes = 20;
  for (let index = 0; index < rest.length; index += 2) {
    const value = rest[index + 1] ?? '';
    if (rest[index] === '--commit' && /^[0-9a-f]{7,40}$/.test(value)) commit = value;
    else if (rest[index] === '--wait-minutes' && /^[1-9]\d?$/.test(value))
      waitMinutes = Number(value);
    else return null;
  }
  return { url, commit, waitMinutes };
}

export interface PublishedDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
}

const TYPES: Record<string, RegExp> = {
  js: /javascript/,
  mjs: /javascript/,
  css: /text\/css/,
  html: /text\/html/,
  json: /json/,
  webmanifest: /json/,
  png: /image\/png/,
  svg: /image\/svg/,
  woff2: /font\/woff2|octet-stream/,
};

const get = (deps: PublishedDeps, url: string): Promise<Response> =>
  deps.fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

/** Agrega el parámetro que evita la caché de la zona */
const bypass = (url: string): string => `${url}?sin-cache=${randomUUID()}`;

const reason = (error: unknown): string =>
  `sin respuesta (${error instanceof Error ? error.name : 'Error'})`;

/** Qué tiene de malo un archivo publicado, o null si está bien */
async function problemOf(
  deps: PublishedDeps,
  url: string,
  entry: PrecacheEntry,
): Promise<string | null> {
  try {
    const response = await get(deps, url);
    const body = new Uint8Array(await response.arrayBuffer());
    if (response.status !== 200) return `código ${String(response.status)}`;
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    const expected = TYPES[entry.url.split('.').pop() ?? ''];
    if (expected !== undefined && !expected.test(type)) return `tipo ${type || 'ausente'}`;
    if (entry.integrity !== undefined && integrityOf(body) !== entry.integrity)
      return 'el contenido no es el del build';
    return null;
  } catch (error) {
    return reason(error);
  }
}

interface Bad {
  entry: PrecacheEntry;
  problem: string;
}

const describeBad = ({ entry, problem }: Bad): string => `/${entry.url} ${problem}`;

/** Revisa todas las entradas, de CONCURRENCY en CONCURRENCY. Devuelve las que están mal */
async function badOf(
  deps: PublishedDeps,
  base: string,
  entries: readonly PrecacheEntry[],
  address: (url: string) => string,
): Promise<Bad[]> {
  const bad: Bad[] = [];
  for (let start = 0; start < entries.length; start += CONCURRENCY) {
    const found = await Promise.all(
      entries.slice(start, start + CONCURRENCY).map(async (entry) => {
        const problem = await problemOf(deps, address(`${base}/${entry.url}`), entry);
        return problem === null ? [] : [{ entry, problem }];
      }),
    );
    bad.push(...found.flat());
  }
  return bad;
}

/** Espera a que el sitio conteste el commit nuevo sin alternar con el viejo. false si se acaba el tiempo */
export async function waitForCommit(
  deps: PublishedDeps,
  base: string,
  commit: string,
  waitMinutes: number,
): Promise<boolean> {
  let streak = 0;
  const reads = Math.ceil((waitMinutes * 60_000) / POLL_MS);
  for (let read = 0; read < reads; read += 1) {
    let current = '';
    try {
      const response = await get(deps, bypass(`${base}/version.json`));
      const body = (await response.json()) as { commit?: unknown } | null;
      if (typeof body?.commit === 'string') current = body.commit;
    } catch {
      // Todavía no existe (contesta la portada) o no hubo respuesta. Cuenta como versión vieja
    }
    streak = current !== '' && current.startsWith(commit) ? streak + 1 : 0;
    if (streak >= STABLE_READS) return true;
    await deps.sleep(POLL_MS);
  }
  return false;
}

/** Un archivo de assets/ inventado. Tiene que contestar 404 y no guardarse */
async function missingFileProblem(deps: PublishedDeps, base: string): Promise<string | null> {
  try {
    const response = await get(deps, `${base}/assets/no-existe-${randomUUID()}.js`);
    await response.arrayBuffer();
    if (response.status !== 404) return `código ${String(response.status)} y debía ser 404`;
    const control = response.headers.get('cache-control') ?? '';
    return /no-store/i.test(control) ? null : `Cache-Control ${control || 'ausente'}, sin no-store`;
  } catch (error) {
    return reason(error);
  }
}

export async function checkPublished(args: PublishedArgs, deps: PublishedDeps): Promise<boolean> {
  const { url: base, commit, waitMinutes } = args;
  if (commit !== null && !(await waitForCommit(deps, base, commit, waitMinutes))) {
    deps.log(
      `FALLA El sitio no llegó al commit ${commit.slice(0, 7)} en ${String(waitMinutes)} minutos. No se pidió ningún archivo`,
    );
    return false;
  }

  let entries: PrecacheEntry[] = [];
  // En cada intento solo se vuelve a pedir lo que salió mal en el anterior
  let pending: PrecacheEntry[] = [];
  let problems: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (attempt > 1) await deps.sleep(POLL_MS);
    if (entries.length === 0) {
      try {
        entries = precacheManifestOf(await (await get(deps, bypass(`${base}/sw.js`))).text());
      } catch (error) {
        problems = [`/sw.js ${reason(error)}`];
        continue;
      }
      if (entries.length === 0) {
        problems = ['/sw.js no trae la lista de precarga'];
        continue;
      }
      pending = entries;
    }
    const bad = await badOf(deps, base, pending, bypass);
    pending = bad.map(({ entry }) => entry);
    problems = bad.map(describeBad);
    const missing = await missingFileProblem(deps, base);
    if (missing !== null) problems.push(`Un archivo de /assets/ que no existe ${missing}`);
    if (problems.length === 0) break;
  }
  if (problems.length > 0) {
    deps.log(`FALLA Lo publicado no está bien\n  ${problems.join('\n  ')}`);
    return false;
  }

  const cached = await badOf(deps, base, entries, (url) => url);
  if (cached.length > 0) {
    deps.log(
      `FALLA Los archivos están bien pero la caché guarda otra cosa en estas direcciones. Purga en Cloudflare solo estas\n  ${cached.map(describeBad).join('\n  ')}`,
    );
    return false;
  }
  deps.log(`Todo en verde, ${String(entries.length)} archivos de precarga con su tipo y contenido`);
  return true;
}

// Uso desde la línea de comandos
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const args = parsePublishedArgs(process.argv.slice(2));
  if (args === null) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    const ok = await checkPublished(args, {
      fetch,
      sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
      log: (line) => {
        console.warn(line);
      },
    });
    process.exitCode = ok ? 0 : 1;
  }
}
