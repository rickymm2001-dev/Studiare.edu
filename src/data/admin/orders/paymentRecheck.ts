// Volver a consultar el pago de una compra del carrito que se quedó pendiente. Lo hace la Edge Function
// course-payment-recheck del servidor, que revisa que quien pide sea administrador, le pregunta a la pasarela y, si ya
// está pagada, liquida la compra por el mismo camino que el aviso de pago. Aquí solo se llama y se lee la respuesta. La
// pantalla recibe la función por parámetro (con recheckPayment como valor por omisión), así su prueba no toca la nube.
// La respuesta nunca trae datos del pagador ni de la tarjeta
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadCloud } from '@/data/cloud/client';

/**
 * Lo que resultó. paid quedó pagada ahora, already_paid ya lo estaba, still_pending la pasarela todavía no tiene el pago,
 * closed la compra ya no admite pago, amount_mismatch se pagó otro monto, needs_review el pago existe y quedó como
 * incidente, no_reference la compra no tiene una sesión o una order que consultar y not_found no existe
 */
export const PAYMENT_RECHECK_STATUSES = [
  'paid',
  'already_paid',
  'still_pending',
  'closed',
  'amount_mismatch',
  'needs_review',
  'no_reference',
  'not_found',
] as const;
export type PaymentRecheckStatus = (typeof PAYMENT_RECHECK_STATUSES)[number];

/**
 * unavailable es que la herramienta todavía no está en el servidor (la función sin publicar, sin su migración o sin la
 * llave de la pasarela). provider es que la pasarela no contestó. network es que no se llegó al servidor
 */
export type PaymentRecheckFailure =
  'unavailable' | 'provider' | 'unauthorized' | 'forbidden' | 'rate_limited' | 'network' | 'failed';

export type PaymentRecheckResult =
  | { ok: true; status: PaymentRecheckStatus; expiresAt: string | null }
  | { ok: false; reason: PaymentRecheckFailure };

export type PaymentRecheck = (checkoutId: string) => Promise<PaymentRecheckResult>;

const ReplySchema = z.object({
  status: z.enum(PAYMENT_RECHECK_STATUSES),
  expiresAt: z.string().nullable().optional(),
});

/** El estado de la respuesta y el código de error que mandó la función. null si no hubo respuesta del servidor */
async function failureOf(error: unknown): Promise<{ status: number; code: string | null } | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!(context instanceof Response)) return null;
  try {
    const body: unknown = await context.clone().json();
    const code = (body as { error?: unknown } | null)?.error;
    return { status: context.status, code: typeof code === 'string' ? code : null };
  } catch {
    return { status: context.status, code: null };
  }
}

/** Pide a course-payment-recheck que vuelva a consultar el pago de una compra del carrito. Nunca lanza */
export async function recheckCoursePayment(
  cloud: Pick<SupabaseClient, 'functions'>,
  checkoutId: string,
): Promise<PaymentRecheckResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('course-payment-recheck', {
      body: { checkoutId },
    });
    if (reply.error) {
      const failure = await failureOf(reply.error);
      if (failure === null) return { ok: false, reason: 'network' };
      const { status, code } = failure;
      if (code === 'not_configured') return { ok: false, reason: 'unavailable' };
      if (
        code === 'provider' ||
        code === 'unauthorized' ||
        code === 'forbidden' ||
        code === 'rate_limited'
      ) {
        return { ok: false, reason: code };
      }
      // Un 404 sin el código de la función lo da la puerta de Supabase. La función no está publicada
      if (code === null && status === 404) return { ok: false, reason: 'unavailable' };
      return { ok: false, reason: 'failed' };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return { ok: true, status: parsed.data.status, expiresAt: parsed.data.expiresAt ?? null };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Arma la función con una que da el cliente de la nube. null es que la nube no está configurada */
export function createPaymentRecheck(
  getCloud: () => Promise<Pick<SupabaseClient, 'functions'> | null>,
): PaymentRecheck {
  return async (checkoutId) => {
    const cloud = await getCloud();
    return cloud ? recheckCoursePayment(cloud, checkoutId) : { ok: false, reason: 'network' };
  };
}

export const recheckPayment: PaymentRecheck = createPaymentRecheck(loadCloud);
