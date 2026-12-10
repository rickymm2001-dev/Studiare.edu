// Mis comisiones (E2). La vista del promotor de lo que ha ganado, con montos, días y estado. Viene de my_commissions,
// que solo contesta lo de quien la llama y NO trae ningún dato de quien compró (ni correo, ni nombre, ni id de orden o
// de cuenta), ni la hora de nada, ni la razón de una reversa, ni rastro de una disputa. Una cuenta que no es promotor
// recibe promoter en falso, y la pantalla no muestra nada. Las tasas y los montos los decide la base, aquí solo se leen
// y se validan
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type Rpc = Pick<SupabaseClient, 'rpc'>;

/**
 * De cuántos en cuántos renglones crece la lista, y el tope que acepta la base. Siempre se pide desde el primero, así
 * un movimiento nuevo no repite ni salta renglones
 */
export const MY_COMMISSIONS_PAGE = 25;
export const MY_COMMISSIONS_MAX = 500;

// Solo el día en la zona de las comisiones, sin hora
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const RowSchema = z.object({
  kind: z.enum(['accrual', 'reversal', 'payout']),
  amount_mxn: z.coerce.number(),
  level: z.enum(['direct', 'second']).nullable(),
  pct: z.coerce.number().nullable(),
  status: z.enum(['pending', 'available', 'reversed', 'paid']),
  created_on: DAY,
  available_on: DAY.nullable(),
});

const ReplySchema = z.union([
  z.object({ promoter: z.literal(false) }),
  z.object({
    promoter: z.literal(true),
    active: z.boolean(),
    summary: z.object({
      available_mxn: z.coerce.number(),
      pending_mxn: z.coerce.number(),
      paid_mxn: z.coerce.number(),
      balance_mxn: z.coerce.number(),
    }),
    total: z.coerce.number().int().nonnegative(),
    rows: z.array(RowSchema),
  }),
]);

export type CommissionKind = z.infer<typeof RowSchema>['kind'];
export type CommissionStatus = z.infer<typeof RowSchema>['status'];

export interface MyCommissionRow {
  kind: CommissionKind;
  amountMxn: number;
  level: 'direct' | 'second' | null;
  pct: number | null;
  status: CommissionStatus;
  /** AAAA-MM-DD */
  createdOn: string;
  /** AAAA-MM-DD */
  availableOn: string | null;
}

export type MyCommissions =
  | { promoter: false }
  | {
      promoter: true;
      active: boolean;
      availableMxn: number;
      pendingMxn: number;
      paidMxn: number;
      balanceMxn: number;
      total: number;
      rows: MyCommissionRow[];
    };

/** Mis comisiones, los primeros count renglones. null si la nube no responde o la respuesta no tiene la forma esperada */
export async function fetchMyCommissions(cloud: Rpc, count: number): Promise<MyCommissions | null> {
  try {
    const reply = await cloud.rpc('my_commissions', {
      p_limit: Math.min(Math.max(count, 1), MY_COMMISSIONS_MAX),
      p_offset: 0,
    });
    if (reply.error) return null;
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return null;
    const data = parsed.data;
    if (!data.promoter) return { promoter: false };
    return {
      promoter: true,
      active: data.active,
      availableMxn: data.summary.available_mxn,
      pendingMxn: data.summary.pending_mxn,
      paidMxn: data.summary.paid_mxn,
      balanceMxn: data.summary.balance_mxn,
      total: data.total,
      rows: data.rows.map((row): MyCommissionRow => ({
        kind: row.kind,
        amountMxn: row.amount_mxn,
        level: row.level,
        pct: row.pct,
        status: row.status,
        createdOn: row.created_on,
        availableOn: row.available_on,
      })),
    };
  } catch {
    return null;
  }
}
