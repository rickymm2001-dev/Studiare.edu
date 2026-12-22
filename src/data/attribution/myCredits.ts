// Mis créditos (E3). Lo que el alumno ha ganado por invitar, lo que usó y lo que le queda. Viene de my_credits, que solo
// contesta lo de quien la llama y no trae ningún dato de quien compró (ni nombre, ni correo, ni curso, ni id), ni la hora
// de nada. Con la bandera referralRewards apagada en el servidor contesta enabled en falso y la pantalla no muestra nada.
// Las reglas y los montos los decide la base, aquí solo se leen y se validan. 1 crédito vale 1 peso
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type Rpc = Pick<SupabaseClient, 'rpc'>;

/** De cuántos en cuántos renglones crece la lista, y el tope que acepta la base */
export const MY_CREDITS_PAGE = 25;
export const MY_CREDITS_MAX = 500;

// Solo el día en la zona de los créditos, sin hora
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Num = z.coerce.number();

const RowSchema = z.object({
  kind: z.enum(['earn', 'use']),
  amount_mxn: Num,
  status: z.enum(['pending', 'available', 'expired', 'reversed', 'used', 'reserved']),
  created_on: DAY,
  available_on: DAY.nullable(),
  expires_on: DAY.nullable(),
});

const ReplySchema = z.union([
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    rules: z.object({
      percent: Num,
      available_after_days: Num,
      expires_months: Num,
      max_share_percent: Num,
      // Llega desde 20270204000002
      with_coupon: z.boolean().optional(),
    }),
    summary: z.object({
      available_mxn: Num,
      pending_mxn: Num,
      next_expiry_on: DAY.nullable(),
      next_expiry_mxn: Num.nullable(),
    }),
    total: z.coerce.number().int().nonnegative(),
    rows: z.array(RowSchema),
  }),
]);

export type CreditStatus = z.infer<typeof RowSchema>['status'];

export interface MyCreditRow {
  kind: 'earn' | 'use';
  amountMxn: number;
  status: CreditStatus;
  /** AAAA-MM-DD */
  createdOn: string;
  /** AAAA-MM-DD */
  availableOn: string | null;
  /** AAAA-MM-DD */
  expiresOn: string | null;
}

export type MyCredits =
  | { enabled: false }
  | {
      enabled: true;
      rules: {
        percent: number;
        availableAfterDays: number;
        expiresMonths: number;
        maxSharePercent: number;
        /** El servidor ya junta los créditos con un cupón. Con la base de antes es false */
        withCoupon: boolean;
      };
      availableMxn: number;
      pendingMxn: number;
      /** Lo primero que vence, o null si no hay nada disponible */
      nextExpiry: { on: string; amountMxn: number } | null;
      total: number;
      rows: MyCreditRow[];
    };

/** Mis créditos, los primeros count renglones. null si la nube no responde o la respuesta no tiene la forma esperada */
export async function fetchMyCredits(cloud: Rpc, count: number): Promise<MyCredits | null> {
  try {
    const reply = await cloud.rpc('my_credits', {
      p_limit: Math.min(Math.max(count, 1), MY_CREDITS_MAX),
      p_offset: 0,
    });
    if (reply.error) {
      // PGRST202 es que la base todavía no tiene la función. Es lo mismo que tenerlos apagados
      return reply.error.code === 'PGRST202' ? { enabled: false } : null;
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return null;
    const data = parsed.data;
    if (!data.enabled) return { enabled: false };
    const { next_expiry_on: on, next_expiry_mxn: amount } = data.summary;
    return {
      enabled: true,
      rules: {
        percent: data.rules.percent,
        availableAfterDays: data.rules.available_after_days,
        expiresMonths: data.rules.expires_months,
        maxSharePercent: data.rules.max_share_percent,
        withCoupon: data.rules.with_coupon === true,
      },
      availableMxn: data.summary.available_mxn,
      pendingMxn: data.summary.pending_mxn,
      nextExpiry: on !== null && amount !== null && amount > 0 ? { on, amountMxn: amount } : null,
      total: data.total,
      rows: data.rows.map((row): MyCreditRow => ({
        kind: row.kind,
        amountMxn: row.amount_mxn,
        status: row.status,
        createdOn: row.created_on,
        availableOn: row.available_on,
        expiresOn: row.expires_on,
      })),
    };
  } catch {
    return null;
  }
}
