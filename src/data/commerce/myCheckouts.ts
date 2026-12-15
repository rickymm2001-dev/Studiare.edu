// Las compras con carrito del alumno, por my_checkouts (migración del carrito). Solo lectura. Si la función todavía no
// existe en la base, el fallo es failed y la pantalla lo ignora. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { classifySessionError } from '@/data/catalog/rpcError';
import { CART_METHODS, type CartMethod } from './courseCheckout';

const RowSchema = z.object({
  id: z.uuid(),
  status: z.enum(['pending', 'paid', 'expired', 'failed', 'canceled']),
  method: z.enum(CART_METHODS).nullable(),
  charged_total_mxn: z.coerce.number(),
  discount_total_mxn: z.coerce.number(),
  item_count: z.coerce.number(),
  created_at: z.string(),
  paid_at: z.string().nullable(),
});

export interface MyCheckout {
  id: string;
  status: 'pending' | 'paid' | 'expired' | 'failed' | 'canceled';
  method: CartMethod | null;
  chargedMxn: number;
  discountMxn: number;
  itemCount: number;
  createdAt: string;
  paidAt: string | null;
}

export type MyCheckoutsResult =
  | { ok: true; checkouts: MyCheckout[] }
  | { ok: false; reason: ReturnType<typeof classifySessionError> };

export async function loadMyCheckouts(cloud: SupabaseClient): Promise<MyCheckoutsResult> {
  try {
    const reply = await cloud.rpc('my_checkouts');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      checkouts: parsed.data.map((row) => ({
        id: row.id,
        status: row.status,
        method: row.method,
        chargedMxn: row.charged_total_mxn,
        discountMxn: row.discount_total_mxn,
        itemCount: row.item_count,
        createdAt: row.created_at,
        paidAt: row.paid_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
