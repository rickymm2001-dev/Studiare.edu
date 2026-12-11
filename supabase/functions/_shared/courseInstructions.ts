// La ficha de OXXO y las instrucciones de SPEI de una compra de curso pendiente. Stripe las pone en el PaymentIntent
// (next_action) y las avisa con payment_intent.requires_action. Aquí solo se guarda el enlace de la página que aloja
// Stripe, para que el alumno la vuelva a abrir desde la app (my_payment_instructions). Nunca se llama a Stripe y el
// número de la ficha o la CLABE nunca pasan por la base, solo el enlace.
//
// Campos de la API de Stripe, de su documentación vigente
//   OXXO  next_action.type oxxo_display_details con hosted_voucher_url y expires_after (segundos Unix)
//         https://docs.stripe.com/payments/oxxo/accept-a-payment?payment-ui=checkout
//   SPEI  next_action.type display_bank_transfer_instructions con hosted_instructions_url
//         https://docs.stripe.com/payments/bank-transfers/accept-a-payment?payment-ui=direct-api&country=mx
//   Aviso payment_intent.requires_action, https://docs.stripe.com/api/events/types
//
// La llama handleCourseEvent (courseCheckout.ts). Solo atiende los cobros de una orden suelta (metadata mode course).
// Los del carrito (mode course_cart) y todo lo demás devuelven null y siguen su camino
import { isUuid } from './billingTypes.ts';
import { asRecord, asString, text, type Json } from './http.ts';
import { unixToIso } from './stripe.ts';
import type { CourseRpc } from './courseCheckout.ts';

export interface InstructionsDeps {
  log: (line: string) => void;
  rpc: CourseRpc;
}

/** Lo que se guarda de un aviso. null si el aviso no trae una ficha que mostrar */
export interface PaymentInstructions {
  kind: 'oxxo' | 'spei';
  url: string;
  expiresAt: string | null;
}

/** Saca el enlace y el vencimiento del next_action de un PaymentIntent */
export function instructionsOf(intent: Json): PaymentInstructions | null {
  const action = asRecord(intent.next_action);
  if (action.type === 'oxxo_display_details') {
    const details = asRecord(action.oxxo_display_details);
    const url = asString(details.hosted_voucher_url);
    if (!url) return null;
    return { kind: 'oxxo', url, expiresAt: unixToIso(details.expires_after) };
  }
  if (action.type === 'display_bank_transfer_instructions') {
    const url = asString(
      asRecord(action.display_bank_transfer_instructions).hosted_instructions_url,
    );
    if (!url) return null;
    return { kind: 'spei', url, expiresAt: null };
  }
  return null;
}

const done = (line: string) => text(line, 200);

export async function handleInstructionsEvent(
  event: Json,
  deps: InstructionsDeps,
): Promise<Response | null> {
  if (asString(event.type) !== 'payment_intent.requires_action') return null;
  const intent = asRecord(asRecord(event.data).object);
  const metadata = asRecord(intent.metadata);
  if (metadata.mode !== 'course') return null;
  const orderId = metadata.order_id;
  if (!isUuid(orderId)) {
    deps.log('Aviso de ficha sin orden válida');
    return done('Ignorado');
  }
  const found = instructionsOf(intent);
  if (!found) return done('Ignorado');
  let result;
  try {
    result = await deps.rpc('record_course_payment_instructions', {
      p_order: orderId,
      p_kind: found.kind,
      p_url: found.url,
      p_expires_at: found.expiresAt,
      p_payment_intent: asString(intent.id),
    });
  } catch {
    return text('No se pudo aplicar', 500);
  }
  if (result.ok) return done(result.data === true ? 'Ficha guardada' : 'Sin cambios');
  // 22023 es un dato que la base rechaza o una orden que no existe. Reintentarlo no lo arregla
  if (result.code === '22023') {
    deps.log(`La ficha de la orden ${orderId} no se guardó, la base la rechazó`);
    return done('Ignorado');
  }
  deps.log(`record_course_payment_instructions falló ${String(result.status)} ${result.code}`);
  return text('No se pudo aplicar', 500);
}
