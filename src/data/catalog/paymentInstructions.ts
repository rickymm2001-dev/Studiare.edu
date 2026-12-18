// La ficha de OXXO y las instrucciones de SPEI de las compras pendientes del alumno. my_payment_instructions
// (20270103000004_course_payment_instructions.sql) da, por orden pendiente, el enlace a la página que aloja Stripe, que es
// donde están el número de la ficha o la CLABE. La app solo abre el enlace, nunca guarda ni muestra esos números. Siempre
// con la sesión y desde el dispositivo activo. Nada lanza. Un fallo es unauthorized (sin sesión), device (otro
// dispositivo es el activo) o failed
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from './rpcError';

/** Solo se abre un enlace de Stripe por https. Lo demás se rechaza aunque venga de la base */
export const StripeHostedUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        (url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com'))
      );
    } catch {
      return false;
    }
  }, 'El enlace no es de Stripe por https');

const PaymentInstructionsRowSchema = z.strictObject({
  order_id: z.uuid(),
  kind: z.enum(['oxxo', 'spei']),
  hosted_url: StripeHostedUrlSchema,
  expires_at: DbTimestampSchema.nullable(),
});

export type PaymentInstructionKind = 'oxxo' | 'spei';

/** El enlace de la ficha o de las instrucciones de una orden pendiente */
export interface PaymentInstructions {
  orderId: string;
  kind: PaymentInstructionKind;
  url: string;
  /** Cuándo vence la ficha. null si Stripe no lo dio, como en SPEI */
  expiresAt: string | null;
}

export type PaymentInstructionsResult =
  { ok: true; instructions: PaymentInstructions[] } | { ok: false; reason: SessionFailure };

export async function loadMyPaymentInstructions(
  cloud: SupabaseClient,
): Promise<PaymentInstructionsResult> {
  try {
    const reply = await cloud.rpc('my_payment_instructions');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(PaymentInstructionsRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      instructions: parsed.data.map((row) => ({
        orderId: row.order_id,
        kind: row.kind,
        url: row.hosted_url,
        expiresAt: row.expires_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Las formas de pago que tienen una ficha o unas instrucciones que abrir */
export function hasHostedInstructions(method: string | null): method is PaymentInstructionKind {
  return method === 'oxxo' || method === 'spei';
}

/**
 * La ficha de una compra, que puede traer varias órdenes. La primera que tenga enlace, o null. Una compra con
 * carrito hoy no guarda el suyo, así que sale null y la pantalla lo dice sin inventar un enlace
 */
export function instructionsOfOrders(
  instructions: readonly PaymentInstructions[],
  orderIds: readonly string[],
): PaymentInstructions | null {
  for (const orderId of orderIds) {
    const found = instructionsOfOrder(instructions, orderId);
    if (found) return found;
  }
  return null;
}

/** La ficha de una orden, o undefined si no hay (todavía no llegó el aviso de Stripe, o ya venció) */
export function instructionsOfOrder(
  instructions: readonly PaymentInstructions[],
  orderId: string,
): PaymentInstructions | undefined {
  return instructions.find((entry) => entry.orderId === orderId);
}
