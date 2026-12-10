// Mis comisiones (E2). La vista del promotor de lo que ha ganado, con montos, fechas y estado. Viene de my_commissions,
// que solo contesta lo de quien la llama y NO trae ningún dato de quien compró (ni correo, ni nombre, ni id de orden o
// de cuenta). Una cuenta que no es promotor recibe promoter en falso, y la pantalla no muestra nada. Las tasas y los
// montos los decide la base, aquí solo se leen y se validan
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type Rpc = Pick<SupabaseClient, 'rpc'>;

export const MY_COMMISSIONS_PAGE = 25;

const RowSchema = z.object({
  kind: z.enum(['accrual', 'reversal', 'payout']),
  amount_mxn: z.coerce.number(),
  level: z.enum(['direct', 'second']).nullable(),
  pct: z.coerce.number().nullable(),
  reason: z.enum(['refund', 'chargeback']).nullable(),
  status: z.enum(['pending', 'available', 'reversed', 'paid']),
  created_at: z.string().min(10),
  available_at: z.string().min(10).nullable(),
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
  reason: 'refund' | 'chargeback' | null;
  status: CommissionStatus;
  createdAt: string;
  availableAt: string | null;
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

/** Mis comisiones, una página. null si la nube no responde, no hay sesión válida o la respuesta no tiene la forma esperada */
export async function fetchMyCommissions(cloud: Rpc, page: number): Promise<MyCommissions | null> {
  try {
    const reply = await cloud.rpc('my_commissions', {
      p_limit: MY_COMMISSIONS_PAGE,
      p_offset: Math.max(page, 0) * MY_COMMISSIONS_PAGE,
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
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at,
        availableAt: row.available_at,
      })),
    };
  } catch {
    return null;
  }
}
