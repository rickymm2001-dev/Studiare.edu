// Audiencia de la construcción (plan Studiare pregrado, 4.8 y F0, D-152). Una construcción sirve a una
// sola audiencia. Pregrado es la de hoy, con ciencias básicas, clases y cobro automático. ENARM es la
// anterior, que se conserva en el código y queda apagada, para retomarla después con los mismos alumnos.
// Se fija al construir con la variable VITE_AUDIENCE y este es el único archivo que la lee. El resto de la
// app pregunta aquí o por las banderas de featureFlags.ts, que ya saben de audiencia. No se renombra
// ningún identificador guardado con enarm (bases Dexie, localStorage, prefijos de CSS)

export const AUDIENCES = ['pregrado', 'enarm'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** La audiencia cuando la variable falta o trae un valor desconocido */
export const DEFAULT_AUDIENCE: Audience = 'pregrado';

/**
 * Las variables de la construcción. Dentro de Vite salen de import.meta.env. Las pruebas de punta a punta y
 * los scripts de Node cargan este archivo sin Vite, donde import.meta.env no existe, y ahí la variable sale
 * del proceso, que es de donde Vite la habría tomado
 */
export function buildEnv(
  viteEnv: Record<string, unknown> | null | undefined = (
    import.meta as { env?: Record<string, unknown> }
  ).env,
): Record<string, unknown> {
  if (viteEnv !== undefined && viteEnv !== null) return viteEnv;
  const proc = (globalThis as { process?: { env?: Record<string, unknown> } }).process;
  return proc?.env ?? {};
}

/**
 * Lee VITE_AUDIENCE. Sin la variable, o con un valor que no es de la lista, la audiencia es pregrado.
 * Un error de dedo nunca enciende el ENARM por accidente
 */
export function readAudience(env: Record<string, unknown> = buildEnv()): Audience {
  const raw = typeof env.VITE_AUDIENCE === 'string' ? env.VITE_AUDIENCE.trim().toLowerCase() : '';
  return (AUDIENCES as readonly string[]).includes(raw) ? (raw as Audience) : DEFAULT_AUDIENCE;
}

/** La audiencia de esta construcción */
export const AUDIENCE: Audience = readAudience();

/** Si esta construcción es para alumnos de pregrado */
export const isPregradoBuild = (audience: Audience = AUDIENCE): boolean => audience === 'pregrado';

/**
 * La audiencia vista desde un archivo que también leen Node y la configuración de Vite (marca, manifiesto).
 * Ahí no existe import.meta.env y buildEnv cae a process.env. Mismo criterio que readAudience, ante la duda
 * es pregrado
 */
export function audienceOfBuild(): Audience {
  return readAudience(buildEnv());
}).env;
  const nodeEnv = typeof process === 'undefined' ? undefined : process.env;
  return readAudience(viteEnv ?? nodeEnv ?? {});
}

/** Si esta construcción conserva la parte del ENARM encendida */
export const isEnarmBuild = (audience: Audience = AUDIENCE): boolean => audience === 'enarm';
