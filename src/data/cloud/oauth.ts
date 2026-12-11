// Entrar con Google (B9 del plan del cambio, respuesta 26) y con Apple (pregrado). Supabase lleva al alumno al
// proveedor y lo regresa a la app con la sesión en la dirección (flujo implicit, como el enlace del correo). Desde
// ahí el puente de la nube une la cuenta y reclama el dispositivo igual que con el correo. Si Supabase no deja
// entrar, regresa con el error en la dirección y aquí se traduce. El enlace del correo vencido o ya usado regresa
// igual, así que la salida al proveedor se marca en la pestaña, con su nombre, y solo con esa marca el error se lee
// como del proveedor.
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Marca con la que el gancho Before User Created rechaza un correo sin invitación (migración
 * 20261020000001). El mensaje del gancho llega tal cual en el error de Supabase Auth. Vive aquí y no en account.ts
 * porque este archivo va en el JavaScript inicial y account.ts no: importarla de allá lo arrastraba (14.4)
 */
export const INVITATION_REQUIRED_MARK = 'invitation_required';

/** Los proveedores con los que se puede entrar, además del correo. Facebook no */
export const OAUTH_PROVIDERS = ['google', 'apple'] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

const isOAuthProvider = (value: string): value is OAuthProvider =>
  (OAUTH_PROVIDERS as readonly string[]).includes(value);

/**
 * Marca de que esta pestaña salió a un proveedor. Vive en sessionStorage, que sobrevive al viaje de ida y vuelta.
 * Guarda el proveedor y la hora, como apple:1700000000000. La clave conserva su nombre de siempre, porque los
 * identificadores guardados no se renombran, y una marca vieja con solo la hora cuenta como de Google
 */
export const GOOGLE_REDIRECT_KEY = 'enarm.google-redirect.v1';
export const OAUTH_REDIRECT_KEY = GOOGLE_REDIRECT_KEY;
/** Después de esto la marca no cuenta. Ir al proveedor y volver toma segundos */
export const GOOGLE_REDIRECT_TTL_MS = 60 * 60 * 1000;
export const OAUTH_REDIRECT_TTL_MS = GOOGLE_REDIRECT_TTL_MS;

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    // El navegador puede negar el acceso, por ejemplo con el almacenamiento bloqueado
    return null;
  }
}

function forgetOAuthRedirect(): void {
  try {
    storage()?.removeItem(OAUTH_REDIRECT_KEY);
  } catch {
    // Sin acceso no hay nada que quitar
  }
}

/** Cuándo empezó a cargar esta página. 0 si el navegador no lo dice */
function pageStartedAt(): number {
  return typeof performance !== 'undefined' && Number.isFinite(performance.timeOrigin)
    ? performance.timeOrigin
    : 0;
}

/** El proveedor y la hora de la marca. La de antes de Apple trae solo la hora y es de Google */
function parseMark(raw: string): { provider: OAuthProvider; markedAt: number } {
  const separator = raw.indexOf(':');
  if (separator === -1) return { provider: 'google', markedAt: Number(raw) };
  const provider = raw.slice(0, separator);
  const markedAt = Number(raw.slice(separator + 1));
  return isOAuthProvider(provider) ? { provider, markedAt } : { provider: 'google', markedAt: NaN };
}

/**
 * De qué proveedor volvió esta pestaña, o null si no salió a ninguno hace poco. La marca se borra al leerla, así
 * cuenta para un solo regreso. Una marca que puso esta misma página no se toca, porque es de la salida que está
 * por pasar. Ocurre cuando el alumno pulsa Continuar con Google o con Apple antes de que termine de cargar el
 * puente de la nube, que se baja aparte. nowMs y pageStartMs son la hora de ahora y la del inicio de la página,
 * para las pruebas
 */
export function takeOAuthRedirect(
  nowMs: number = Date.now(),
  pageStartMs: number = pageStartedAt(),
): OAuthProvider | null {
  let raw: string | null;
  try {
    raw = storage()?.getItem(OAUTH_REDIRECT_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === null) return null;
  const { provider, markedAt } = parseMark(raw);
  if (Number.isFinite(markedAt) && markedAt >= pageStartMs && pageStartMs > 0) return null;
  forgetOAuthRedirect();
  const age = nowMs - markedAt;
  return Number.isFinite(age) && age >= 0 && age <= OAUTH_REDIRECT_TTL_MS ? provider : null;
}

/** Si esta pestaña volvió de Google. Igual que takeOAuthRedirect, también borra la marca de Apple */
export function takeGoogleRedirect(
  nowMs: number = Date.now(),
  pageStartMs: number = pageStartedAt(),
): boolean {
  return takeOAuthRedirect(nowMs, pageStartMs) === 'google';
}

/**
 * Lleva al alumno al proveedor. Antes marca la salida en esta pestaña, con el nombre del proveedor. Solo vuelve si
 * Supabase no pudo armar la dirección, y entonces quita la marca
 */
export async function signInWithProvider(
  cloud: Pick<SupabaseClient, 'auth'>,
  provider: OAuthProvider,
  redirectTo: string,
): Promise<{ ok: boolean }> {
  try {
    storage()?.setItem(OAUTH_REDIRECT_KEY, `${provider}:${String(Date.now())}`);
  } catch {
    // Sin la marca, un error al volver se avisa como del enlace del correo. Entrar sigue funcionando
  }
  try {
    const { error } = await cloud.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) forgetOAuthRedirect();
    return { ok: !error };
  } catch {
    forgetOAuthRedirect();
    return { ok: false };
  }
}

/** Lleva al alumno a Google. Es signInWithProvider con Google, para la bienvenida del ENARM */
export function signInWithGoogle(
  cloud: Pick<SupabaseClient, 'auth'>,
  redirectTo: string,
): Promise<{ ok: boolean }> {
  return signInWithProvider(cloud, 'google', redirectTo);
}

/**
 * Por qué Supabase regresó a la app con un error. De Google o de Apple, invitation_required, el correo no tiene
 * invitación y el registro sigue cerrado. cancelled, el alumno no dio permiso en el proveedor. failed,
 * cualquier otra cosa. Del enlace del correo, link_expired, venció o ya se usó (otp_expired), y
 * link_failed, cualquier otra cosa
 */
export type OAuthRedirectError =
  'invitation_required' | 'cancelled' | 'failed' | 'link_expired' | 'link_failed';

/** Si el error viene del enlace del correo y no de Google ni de Apple */
export const isLinkError = (
  error: OAuthRedirectError,
): error is Extract<OAuthRedirectError, 'link_expired' | 'link_failed'> =>
  error === 'link_expired' || error === 'link_failed';

/**
 * Lo que Supabase Auth pone en la dirección al regresar con un error. sb lo agrega a todo regreso suyo
 * para que se distinga de otros (redirectErrors y prepErrorRedirectURL de supabase/auth)
 */
const ERROR_PARAMS = ['error', 'error_code', 'error_description', 'sb'] as const;

function paramsOf(href: string): { url: URL; hash: URLSearchParams } | null {
  try {
    const url = new URL(href);
    return { url, hash: new URLSearchParams(url.hash.replace(/^#/, '')) };
  } catch {
    return null;
  }
}

/**
 * El error con el que Supabase regresó a la app, o null si la dirección no trae uno. Lo pone en el
 * fragmento y, al volver del proveedor, también en la consulta. Trae error y, según el caso, error_code y
 * error_description. Si el alumno cancela en Google o en Apple llega error=access_denied sin código, y el enlace
 * del correo vencido o ya usado llega con error=access_denied y error_code=otp_expired. provider dice de qué
 * proveedor volvió esta pestaña (takeOAuthRedirect), y solo con esa marca el error se lee como del proveedor.
 * fromGoogle es la forma de antes y equivale a provider google. El rechazo por invitación lleva su marca y solo
 * puede venir de un proveedor, porque con el correo la cuenta se crea al pedir el código y no al abrir el enlace
 */
export function readOAuthRedirectError(
  href: string,
  options: { provider?: OAuthProvider | null; fromGoogle?: boolean },
): OAuthRedirectError | null {
  const parsed = paramsOf(href);
  if (!parsed) return null;
  const read = (name: (typeof ERROR_PARAMS)[number]) =>
    parsed.url.searchParams.get(name) ?? parsed.hash.get(name);
  const error = read('error');
  const description = read('error_description');
  const code = read('error_code');
  // Un parámetro error suelto de otra cosa no basta. Supabase manda también la descripción, el código
  // o la marca sb
  const fromSupabase =
    description !== null || code !== null || (error !== null && read('sb') !== null);
  if (!fromSupabase) return null;
  if (description?.includes(INVITATION_REQUIRED_MARK)) return 'invitation_required';
  const fromProvider = (options.provider ?? null) !== null || options.fromGoogle === true;
  if (fromProvider) return error === 'access_denied' && !code ? 'cancelled' : 'failed';
  return code === 'otp_expired' ? 'link_expired' : 'link_failed';
}

/** La misma dirección sin los parámetros del error, para que recargar no vuelva a mostrar el aviso */
export function withoutOAuthError(href: string): string | null {
  const parsed = paramsOf(href);
  if (!parsed) return null;
  for (const name of ERROR_PARAMS) {
    parsed.url.searchParams.delete(name);
    parsed.hash.delete(name);
  }
  const hash = parsed.hash.toString();
  parsed.url.hash = hash === '' ? '' : `#${hash}`;
  return parsed.url.toString();
}
