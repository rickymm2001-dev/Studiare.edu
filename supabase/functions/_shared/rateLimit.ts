// El tope de peticiones por cuenta de las funciones caras. La cuenta vive en la base (take_rate_limit,
// 20270203000001_rate_limits.sql y 20270203000007_rate_limit_actions.sql) y se llama con el token de quien pide, para que
// auth.uid() sea esa persona. withRateLimit envuelve a la función en su index.ts y cuenta antes de leer el cuerpo o de
// hablar con Bunny, con una pasarela o con la IA. La sesión la sigue revisando cada función por su cuenta.
//
// Si la base no contesta o todavía no tiene la función o la acción, la petición pasa y queda una línea en el registro. El
// tope es un freno contra el abuso y no un permiso, así que su falla no debe dejar a un alumno sin su clase ni sin pagar.
//
// Este archivo no importa nada, porque ai-proxy lo empaqueta y no debe cargar el resto (scripts/deploy/closure.test.ts).

export interface RateLimit {
  /** El nombre que acepta take_rate_limit. La lista cerrada está en 20270203000007_rate_limit_actions.sql */
  action:
    | 'lesson_playback'
    | 'lesson_file'
    | 'lesson_progress'
    | 'lesson_video_upload'
    | 'lesson_video_status'
    | 'lesson_file_upload'
    | 'cart_checkout'
    | 'course_checkout'
    | 'plan_checkout'
    | 'payment_recheck'
    | 'course_refund'
    | 'ai_proxy';
  max: number;
  windowSeconds: 60 | 600 | 3600;
}

const MINUTE = 60;
const TEN_MINUTES = 600;
const HOUR = 3600;

/**
 * Un tope por función publicada, por cuenta. Son holgados a propósito, para que nadie los alcance con un uso normal. Para
 * mover uno se cambia aquí y se publica esa función, sin tocar la base
 */
export const RATE_LIMITS = {
  'lesson-playback': { action: 'lesson_playback', max: 60, windowSeconds: MINUTE },
  'lesson-file': { action: 'lesson_file', max: 60, windowSeconds: MINUTE },
  'lesson-progress': { action: 'lesson_progress', max: 60, windowSeconds: MINUTE },
  // Un instructor puede subir un curso entero de una sentada
  'lesson-video-upload': { action: 'lesson_video_upload', max: 100, windowSeconds: HOUR },
  // El panel pregunta cada 20 segundos por cada clase abierta
  'lesson-video-status': { action: 'lesson_video_status', max: 60, windowSeconds: MINUTE },
  'lesson-file-upload': { action: 'lesson_file_upload', max: 60, windowSeconds: TEN_MINUTES },
  // Los botones de Apple Pay y Google Pay piden otra sesión cada vez que cambia el carrito
  'create-cart-checkout': { action: 'cart_checkout', max: 30, windowSeconds: TEN_MINUTES },
  'create-course-checkout': { action: 'course_checkout', max: 20, windowSeconds: TEN_MINUTES },
  'create-plan-checkout': { action: 'plan_checkout', max: 20, windowSeconds: TEN_MINUTES },
  'course-payment-recheck': { action: 'payment_recheck', max: 30, windowSeconds: TEN_MINUTES },
  'course-refund': { action: 'course_refund', max: 30, windowSeconds: TEN_MINUTES },
  // Aparte de los topes diarios y de gasto de ai_admit_v2
  'ai-proxy': { action: 'ai_proxy', max: 30, windowSeconds: MINUTE },
} as const satisfies Record<string, RateLimit>;

export type RateLimitedFunction = keyof typeof RATE_LIMITS;

/** Lo que espera el conteo antes de dejar pasar. Una base lenta no detiene un pago */
export const RATE_LIMIT_TIMEOUT_MS = 2000;

export type RateLimitAnswer =
  { ok: true; data: unknown } | { ok: false; status: number; code: string };

export interface RateLimitDeps {
  /** Llama a una función de la base con el token de quien pidió, nunca con la llave de servicio */
  rpc: (
    authorization: string,
    name: string,
    args: Record<string, unknown>,
  ) => Promise<RateLimitAnswer>;
  log: (line: string) => void;
}

export interface RateLimitSource extends RateLimitDeps {
  /** Los encabezados de CORS de la función para ese origen. Sin ellos el navegador no deja leer el 429 */
  cors: (origin: string | null) => Record<string, string>;
}

/** La llamada a la base por su API, con el token de la persona y la llave pública */
export function rateLimitRpc(
  supabase: { url: string; anonKey: string },
  request: typeof fetch,
): RateLimitDeps['rpc'] {
  return async (authorization, name, args) => {
    const reply = await request(`${supabase.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: supabase.anonKey, authorization, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(RATE_LIMIT_TIMEOUT_MS),
    });
    if (reply.ok) return { ok: true, data: await reply.json() };
    const body: unknown = await reply.json().catch(() => null);
    const code = (body as { code?: unknown } | null)?.code;
    return { ok: false, status: reply.status, code: typeof code === 'string' ? code : '' };
  };
}

/** Cuenta la petición. false es que ya se pasó del tope y hay que contestar 429 */
export async function withinRateLimit(
  deps: RateLimitDeps,
  authorization: string,
  limit: RateLimit,
): Promise<boolean> {
  try {
    const result = await deps.rpc(authorization, 'take_rate_limit', {
      p_action: limit.action,
      p_max: limit.max,
      p_window: limit.windowSeconds,
    });
    if (result.ok) return result.data !== false;
    // Un 401 es un token vencido o sin sesión. No es una falla del conteo, y la función lo rechaza enseguida
    if (result.status !== 401) {
      deps.log(`tope ${limit.action}: la base respondió ${String(result.status)} ${result.code}`);
    }
  } catch {
    deps.log(`tope ${limit.action}: la base no respondió`);
  }
  return true;
}

/** La cabecera Retry-After de la respuesta 429, en segundos. A lo más falta una ventana entera */
export function retryAfter(limit: RateLimit): Record<string, string> {
  return { 'retry-after': String(limit.windowSeconds) };
}

const WAIT_TEXT: Record<RateLimit['windowSeconds'], string> = {
  60: 'Espera un minuto',
  600: 'Espera 10 minutos',
  3600: 'Espera una hora',
};

/** El 429. error es el código que lee la página y message el texto en español, igual que en las respuestas de ai-proxy */
export function rateLimitedResponse(limit: RateLimit, cors: Record<string, string>): Response {
  return new Response(
    JSON.stringify({
      error: 'rate_limited',
      message: `Hiciste muchos intentos seguidos. ${WAIT_TEXT[limit.windowSeconds]} y vuelve a intentarlo.`,
    }),
    {
      status: 429,
      headers: {
        ...cors,
        ...retryAfter(limit),
        'cache-control': 'no-store',
        'content-type': 'application/json; charset=utf-8',
      },
    },
  );
}

/**
 * Envuelve el manejador de una función publicada. Solo cuenta los POST con token, así que el preflight, las lecturas y lo
 * que llega sin sesión siguen como antes. source se arma al recibir la petición y no al cargar la función. Si armarlo
 * falla, la petición también pasa
 */
export function withRateLimit(
  name: RateLimitedFunction,
  handler: (request: Request) => Response | Promise<Response>,
  source: () => RateLimitSource,
): (request: Request) => Promise<Response> {
  const limit: RateLimit = RATE_LIMITS[name];
  return async (request) => {
    const authorization = request.headers.get('authorization');
    if (request.method !== 'POST' || authorization === null) return handler(request);
    let blocked: Response | null = null;
    try {
      const deps = source();
      if (!(await withinRateLimit(deps, authorization, limit))) {
        blocked = rateLimitedResponse(limit, deps.cors(request.headers.get('origin')));
      }
    } catch {
      // El tope nunca tumba la función
    }
    return blocked ?? handler(request);
  };
}
