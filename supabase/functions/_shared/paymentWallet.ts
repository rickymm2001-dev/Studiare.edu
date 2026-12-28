// La billetera con que se pagó una compra de curso (Apple Pay o Google Pay). Stripe la cobra como tarjeta, así que la
// orden y la compra del carrito guardan card en method y Mis compras decía Tarjeta. La billetera sale del cargo del
// cobro y se anota aparte, en wallet, con record_payment_wallet (migración 20270213000001_payment_wallet.sql).
//
// Campos de la API de Stripe, de su documentación vigente
//   GET /v1/payment_intents/:id con expand[]=latest_charge   https://docs.stripe.com/api/payment_intents/object
//   latest_charge.payment_method_details.card.wallet.type    https://docs.stripe.com/api/charges/object
//   (apple_pay, google_pay y otras billeteras que la app no ofrece, como link o samsung_pay)
//
// La llaman los avisos de pago del carrito (courseCart.ts) y de la orden suelta (courseCheckout.ts) después de liquidar
// la compra. Es un extra. Nunca lanza ni cambia la respuesta a Stripe, así un fallo aquí no detiene ningún acceso. Si
// la función todavía no existe en la base (se publicó el webhook antes de la migración) solo deja una línea en el
// registro. El registro lleva ids y estados, nunca datos del pagador
import type { FunctionEnv } from './billingTypes.ts';
import type { CourseRpc } from './courseCheckout.ts';
import { asRecord, asString, type Json } from './http.ts';
import { idOf, stripeCall, stripeFailureLine } from './stripe.ts';

export const PAYMENT_WALLETS = ['apple_pay', 'google_pay'] as const;
export type PaymentWallet = (typeof PAYMENT_WALLETS)[number];

export interface WalletDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  log: (line: string) => void;
  rpc: CourseRpc;
}

/** La billetera de un cargo de Stripe. null con la tarjeta directa, con otra billetera o sin cargo legible */
export function walletOfCharge(charge: unknown): PaymentWallet | null {
  const details = asRecord(asRecord(charge).payment_method_details);
  const type = asString(asRecord(asRecord(details.card).wallet).type);
  return type === 'apple_pay' || type === 'google_pay' ? type : null;
}

/** El PaymentIntent con su último cargo, que trae la forma de pago */
export function intentWithChargeParams(): URLSearchParams {
  const params = new URLSearchParams();
  params.append('expand[]', 'latest_charge');
  return params;
}

/**
 * Anota la billetera del cobro de una sesión de Checkout ya liquidada. Solo con tarjeta, que es como Stripe cobra
 * Apple Pay y Google Pay. Devuelve la billetera anotada, o null si no hubo billetera o no se pudo anotar. Nunca lanza
 */
export async function noteSessionWallet(
  deps: WalletDeps,
  session: Json,
): Promise<PaymentWallet | null> {
  if (asRecord(session.metadata).method !== 'card') return null;
  const intent = idOf(session.payment_intent);
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (!intent || key === '') return null;
  try {
    const reply = await stripeCall(
      { key, fetch: deps.fetch },
      'GET',
      `/v1/payment_intents/${encodeURIComponent(intent)}`,
      intentWithChargeParams(),
    );
    if (!reply.ok) {
      deps.log(`No se pudo leer la billetera del cobro ${intent}. ${stripeFailureLine(reply)}`);
      return null;
    }
    const wallet = walletOfCharge(reply.body.latest_charge);
    if (!wallet) return null;
    const saved = await deps.rpc('record_payment_wallet', {
      p_payment_intent: intent,
      p_wallet: wallet,
    });
    if (!saved.ok) {
      deps.log(
        saved.code === 'PGRST202' || saved.status === 404
          ? 'record_payment_wallet no existe todavía en la base'
          : `record_payment_wallet falló ${String(saved.status)} ${saved.code}`,
      );
      return null;
    }
    return wallet;
  } catch {
    deps.log(`No se pudo anotar la billetera del cobro ${intent}`);
    return null;
  }
}
