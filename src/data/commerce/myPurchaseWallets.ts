// Con qué billetera se pagaron las compras del alumno (Apple Pay o Google Pay), por my_purchase_wallets (migración
// 20270213000001_payment_wallet.sql). Stripe las cobra como tarjeta, así que sin esto Mis compras decía Tarjeta. Solo
// lectura. Si la función todavía no existe en la base, el fallo es failed y la pantalla sigue diciendo Tarjeta. Nada
// lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { classifySessionError } from '@/data/catalog/rpcError';

export const PAYMENT_WALLETS = ['apple_pay', 'google_pay'] as const;
export type PaymentWallet = (typeof PAYMENT_WALLETS)[number];

const RowSchema = z.object({
  id: z.uuid(),
  wallet: z.enum(PAYMENT_WALLETS),
});

export type MyPurchaseWalletsResult =
  | { ok: true; wallets: ReadonlyMap<string, PaymentWallet> }
  | { ok: false; reason: ReturnType<typeof classifySessionError> };

/** La billetera de cada compra del carrito y de cada orden que la tiene, por su id */
export async function loadMyPurchaseWallets(
  cloud: SupabaseClient,
): Promise<MyPurchaseWalletsResult> {
  try {
    const reply = await cloud.rpc('my_purchase_wallets');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return { ok: true, wallets: new Map(parsed.data.map((row) => [row.id, row.wallet])) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
