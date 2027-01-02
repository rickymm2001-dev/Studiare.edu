// A dónde volver después de crear cuenta o entrar. Quien llega a Crear cuenta o a Entrar desde otra pantalla, por
// ejemplo desde la ficha de un curso con ganas de comprar, regresa ahí al terminar y no al inicio.
//
// Solo se aceptan rutas internas de la app. Una dirección que no empiece con una sola diagonal, que lleve a otro
// sitio o que lleve a las pantallas de acceso nunca se guarda ni se usa, para que un enlace armado por otra
// persona no pueda mandar a nadie a otro lado después de entrar (redirección abierta).
//
// Dos piezas. El origen, que es la última pantalla que el alumno vio fuera de las de acceso, vive solo en
// memoria y lo anota el router. La ruta pendiente se guarda en el navegador cuando el alumno ya mandó el
// formulario y el camino puede salir de la página, como al abrir el enlace del correo o volver de Google, y
// caduca en una hora. Sin React, para probarlo aparte.

/** Dónde se guarda la ruta pendiente. Sobrevive a abrir el enlace del correo en otra pestaña */
export const RETURN_PATH_KEY = 'studiare.return-path.v1';
/** Después de esto la ruta pendiente ya no cuenta. Entrar por el correo o por Google toma minutos */
export const RETURN_PATH_TTL_MS = 60 * 60 * 1000;
/** Una ruta más larga que esto no es de la app */
const MAX_LENGTH = 400;
/** Se compara contra un origen que nadie usa. Si la ruta cambia de origen, no era una ruta interna */
const PROBE_ORIGIN = 'https://ruta-interna.invalid';

/** Pantallas a las que nunca se regresa, porque son las del propio acceso, la portada o pasos que no son un destino */
const EXCLUDED_PREFIXES: readonly string[] = ['/acceso/', '/bienvenida/', '/portada/'];

type ReturnStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function safeLocalStorage(): ReturnStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // El acceso mismo puede lanzar con las cookies y datos de sitios bloqueados
    return null;
  }
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * La ruta interna y limpia, o null si no sirve. Pide que empiece con una sola diagonal, sin barras invertidas ni
 * caracteres de control, que no cambie de origen al resolverla y que no sea una pantalla de acceso. Devuelve
 * ruta, consulta y fragmento, sin tocar nada más. La raíz sola también es null, porque ya es a donde se va
 */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  // Barras invertidas y caracteres de control. Algunos navegadores leen /\\sitio.com como //sitio.com
  if (value.includes('\\') || hasControlCharacter(value)) return null;
  let parsed: URL;
  try {
    parsed = new URL(value, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (parsed.origin !== PROBE_ORIGIN) return null;
  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (parsed.pathname === '/') return null;
  if (EXCLUDED_PREFIXES.some((prefix) => `${parsed.pathname}/`.startsWith(prefix))) return null;
  return path;
}

/**
 * Lo que otra pantalla dejó en el estado de la navegación como de dónde viene, ya sea la ruta sola o un objeto
 * con pathname, search y hash, que es el aspecto de una location de React Router. Viaja en el estado y no en la
 * dirección, para que no quede en el historial ni en los registros
 */
export function returnPathFromState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const from = (state as { from?: unknown }).from;
  if (typeof from === 'string') return safeReturnPath(from);
  if (typeof from !== 'object' || from === null) return null;
  const { pathname, search, hash } = from as {
    pathname?: unknown;
    search?: unknown;
    hash?: unknown;
  };
  if (typeof pathname !== 'string') return null;
  return safeReturnPath(
    `${pathname}${typeof search === 'string' ? search : ''}${typeof hash === 'string' ? hash : ''}`,
  );
}

// ===================================================================== Origen, solo en memoria
let origin: string | null = null;

/** Anota una pantalla que el alumno acaba de ver. Las de acceso y la raíz no cuentan, así el origen se conserva */
export function noteVisitedPath(path: string): void {
  const clean = safeReturnPath(path);
  if (clean) origin = clean;
}

/** La última pantalla que el alumno vio antes de llegar a las de acceso, o null si empezó ahí */
export function originPath(): string | null {
  return origin;
}

/** Para las pruebas */
export function forgetOriginPath(): void {
  origin = null;
}

// ===================================================================== Pendiente, en el navegador
let memoryPending: { path: string; at: number } | null = null;

/**
 * Deja guardada la ruta a la que volver cuando el camino pueda salir de la página, como al pedir el correo con
 * el enlace. Con una ruta que no sirve, o con null, borra lo que hubiera guardado, para no mandar al alumno a
 * una pantalla vieja
 */
export function rememberReturnPath(
  path: string | null,
  now: number = Date.now(),
  storage: ReturnStorage | null = safeLocalStorage(),
): void {
  const clean = safeReturnPath(path);
  if (!clean) {
    clearReturnPath(storage);
    return;
  }
  memoryPending = { path: clean, at: now };
  try {
    storage?.setItem(RETURN_PATH_KEY, JSON.stringify(memoryPending));
  } catch {
    // Ventana privada o almacenamiento lleno. Queda en memoria mientras dure la página
  }
}

function readPending(
  now: number,
  storage: ReturnStorage | null,
): { path: string; at: number } | null {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(RETURN_PATH_KEY) ?? null;
  } catch {
    // Lectura bloqueada. Se usa la de memoria
  }
  let stored: { path: string; at: number } | null = memoryPending;
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      const record = parsed as { path?: unknown; at?: unknown } | null;
      stored =
        record && typeof record.path === 'string' && typeof record.at === 'number'
          ? { path: record.path, at: record.at }
          : null;
    } catch {
      stored = null;
    }
  }
  if (!stored) return null;
  const age = now - stored.at;
  if (!Number.isFinite(age) || age < 0 || age > RETURN_PATH_TTL_MS) return null;
  // Se valida otra vez al leer, por si alguien escribió en el almacenamiento
  const clean = safeReturnPath(stored.path);
  return clean ? { path: clean, at: stored.at } : null;
}

/** La ruta guardada, sin borrarla, o null si no hay, caducó o no sirve */
export function peekReturnPath(
  now: number = Date.now(),
  storage: ReturnStorage | null = safeLocalStorage(),
): string | null {
  return readPending(now, storage)?.path ?? null;
}

/** Borra la ruta guardada */
export function clearReturnPath(storage: ReturnStorage | null = safeLocalStorage()): void {
  memoryPending = null;
  try {
    storage?.removeItem(RETURN_PATH_KEY);
  } catch {
    // Nada que borrar si el almacenamiento está bloqueado
  }
}

/** La ruta guardada y la borra. Una sola vez por entrada */
export function takeReturnPath(
  now: number = Date.now(),
  storage: ReturnStorage | null = safeLocalStorage(),
): string | null {
  const path = peekReturnPath(now, storage);
  clearReturnPath(storage);
  return path;
}
