// Filas del panel de comisiones (E2). Forma en que llegan de las funciones de la migración
// 20261223000001_commissions.sql. Los montos llegan como número o como texto, según el tipo de Postgres. Ningún
// porcentaje ni precio vive en el código. Aquí solo se valida la forma
import { z } from 'zod';

const Money = z.coerce.number();
const Count = z.coerce.number().int().nonnegative();
const Stamp = z.string().min(10);

export const CUT_STATUSES = ['draft', 'closed', 'paid', 'abandoned'] as const;
export type CutStatus = (typeof CUT_STATUSES)[number];

export const BalanceRowSchema = z.object({
  promoter_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  active: z.boolean(),
  direct_pct: Money,
  second_pct: Money,
  available_mxn: Money,
  pending_mxn: Money,
  paid_mxn: Money,
  balance_mxn: Money,
});

/** El saldo de créditos de un alumno (admin_list_credit_balances). net en negativo es una deuda */
export const CreditBalanceRowSchema = z.object({
  user_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  available_mxn: Money,
  pending_mxn: Money,
  reserved_mxn: Money,
  used_mxn: Money,
  net_mxn: Money,
});

export const CutRowSchema = z.object({
  id: z.uuid(),
  month: z.string().min(10),
  cutoff_at: Stamp,
  status: z.enum(CUT_STATUSES),
  promoters: Count,
  payable_mxn: Money,
  paid_mxn: Money,
  created_at: Stamp,
  closed_at: Stamp.nullable(),
});

export const CutLineRowSchema = z.object({
  promoter_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  accrued_mxn: Money,
  reversed_mxn: Money,
  previous_paid_mxn: Money,
  balance_mxn: Money,
  payable_mxn: Money,
  paid_mxn: Money,
  reference: z.string().nullable(),
  paid_at: Stamp.nullable(),
});

export const SkipRowSchema = z.object({
  order_id: z.uuid(),
  promoter_id: z.uuid(),
  alias: z.string().nullable(),
  reason: z.string(),
  created_at: Stamp,
  total: Count,
});

export const DraftReplySchema = z.object({
  cut_id: z.uuid(),
  status: z.enum(CUT_STATUSES),
});
export const CloseReplySchema = z.object({
  cut_id: z.uuid(),
  status: z.enum(CUT_STATUSES),
});
