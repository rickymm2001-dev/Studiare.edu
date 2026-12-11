// Hasta cuándo tiene acceso el alumno por cada compra pagada. my_order_access (20270103000003_my_order_access.sql)
// da un renglón por orden con el inicio y el fin del acceso que esa orden dio y si sigue activo. Se junta con las
// compras de my_orders por el id de la orden. Siempre con la sesión y desde el dispositivo activo. Nada lanza. Un
// fallo es unauthorized (sin sesión), device (otro dispositivo es el activo) o failed
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from './rpcError';

/** Una fila de my_order_access(). Sin la razón de un acceso quitado */
const OrderAccessRowSchema = z.strictObject({
  order_id: z.uuid(),
  starts_at: DbTimestampSchema,
  ends_at: DbTimestampSchema,
  active: z.boolean(),
});

/** El acceso que dio una orden */
export interface OrderAccess {
  orderId: string;
  startsAt: string;
  endsAt: string;
  /** Falso cuando el acceso se quitó, por ejemplo por un reembolso, o ya terminó */
  active: boolean;
}

export type OrderAccessResult =
  { ok: true; access: OrderAccess[] } | { ok: false; reason: SessionFailure };

export async function loadMyOrderAccess(cloud: SupabaseClient): Promise<OrderAccessResult> {
  try {
    const reply = await cloud.rpc('my_order_access');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(OrderAccessRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      access: parsed.data.map((row) => ({
        orderId: row.order_id,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        active: row.active,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** El acceso de una orden, o undefined si no dio ninguno (pendiente, vencida o sin acceso todavía) */
export function accessOfOrder(
  access: readonly OrderAccess[],
  orderId: string,
): OrderAccess | undefined {
  return access.find((entry) => entry.orderId === orderId);
}
