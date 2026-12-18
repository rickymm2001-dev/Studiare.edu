// Capa de datos del corte de comisiones del admin (E2). Cada llamada es una función de la base que pide sesión,
// rol admin y dispositivo activo por dentro (migraciones 20261223000001_commissions.sql y
// 20270111000003_commission_balance_payout.sql). Aquí solo se llaman, se
// validan con zod y se traducen sus errores. Nada lanza. Nunca viaja ni se guarda una cuenta bancaria, solo la
// referencia que da el banco al hacer la transferencia
import { z } from 'zod';
import type {
  CourseAdminCloud,
  CourseAdminResult,
  Page,
} from '@/data/admin/courses/courseAdminApi';
import {
  BalanceRowSchema,
  CloseReplySchema,
  CreditBalanceRowSchema,
  CutLineRowSchema,
  CutRowSchema,
  DraftReplySchema,
  LedgerRowSchema,
  SkipRowSchema,
  type CutStatus,
  type LedgerKind,
} from './schemas';

export const COMMISSIONS_PAGE_SIZE = 25;

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

function failureOf(error: RpcError): CourseAdminResult<never> {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 lo lanzan las funciones con un texto en español que sirve para decirle qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | null,
  /** Lo que vale cuando la base todavía no tiene la función (PGRST202) */
  whenMissing?: T,
): Promise<CourseAdminResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) {
      return whenMissing !== undefined && reply.error.code === 'PGRST202'
        ? { ok: true, value: whenMissing }
        : failureOf(reply.error);
    }
    const value = read(reply.data);
    return value === null ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

function listOf<S extends z.ZodType>(schema: S) {
  return (data: unknown): z.infer<S>[] | null => {
    const parsed = z.array(schema).safeParse(data ?? []);
    return parsed.success ? parsed.data : null;
  };
}

export interface PromoterBalance {
  promoterId: string;
  alias: string | null;
  email: string | null;
  active: boolean;
  directPct: number;
  secondPct: number;
  availableMxn: number;
  pendingMxn: number;
  paidMxn: number;
  balanceMxn: number;
}

export interface CommissionCut {
  id: string;
  /** Primer día del mes que se cierra, AAAA-MM-DD */
  month: string;
  cutoffAt: string;
  status: CutStatus;
  promoters: number;
  payableMxn: number;
  paidMxn: number;
  createdAt: string;
  closedAt: string | null;
}

export interface CutLine {
  promoterId: string;
  alias: string | null;
  email: string | null;
  accruedMxn: number;
  reversedMxn: number;
  previousPaidMxn: number;
  balanceMxn: number;
  payableMxn: number;
  paidMxn: number;
  reference: string | null;
  paidAt: string | null;
}

export interface SkippedCommission {
  orderId: string;
  promoterId: string;
  alias: string | null;
  reason: string;
  createdAt: string;
}

export function listBalances(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_commission_balances', undefined, (data) => {
    const rows = listOf(BalanceRowSchema)(data);
    return rows
      ? rows.map((row): PromoterBalance => ({
          promoterId: row.promoter_id,
          alias: row.alias,
          email: row.email,
          active: row.active,
          directPct: row.direct_pct,
          secondPct: row.second_pct,
          availableMxn: row.available_mxn,
          pendingMxn: row.pending_mxn,
          paidMxn: row.paid_mxn,
          balanceMxn: row.balance_mxn,
        }))
      : null;
  });
}

export function listCuts(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_commission_cuts', undefined, (data) => {
    const rows = listOf(CutRowSchema)(data);
    return rows
      ? rows.map((row): CommissionCut => ({
          id: row.id,
          month: row.month.slice(0, 10),
          cutoffAt: row.cutoff_at,
          status: row.status,
          promoters: row.promoters,
          payableMxn: row.payable_mxn,
          paidMxn: row.paid_mxn,
          createdAt: row.created_at,
          closedAt: row.closed_at,
        }))
      : null;
  });
}

export function listCutLines(cloud: CourseAdminCloud, cutId: string) {
  return call(cloud, 'admin_commission_cut_lines', { p_cut: cutId }, (data) => {
    const rows = listOf(CutLineRowSchema)(data);
    return rows
      ? rows.map((row): CutLine => ({
          promoterId: row.promoter_id,
          alias: row.alias,
          email: row.email,
          accruedMxn: row.accrued_mxn,
          reversedMxn: row.reversed_mxn,
          previousPaidMxn: row.previous_paid_mxn,
          balanceMxn: row.balance_mxn,
          payableMxn: row.payable_mxn,
          paidMxn: row.paid_mxn,
          reference: row.reference,
          paidAt: row.paid_at,
        }))
      : null;
  });
}

export function listSkipped(cloud: CourseAdminCloud, page: number) {
  return call(
    cloud,
    'admin_list_commission_skips',
    { p_limit: COMMISSIONS_PAGE_SIZE, p_offset: Math.max(page, 0) * COMMISSIONS_PAGE_SIZE },
    (data): Page<SkippedCommission> | null => {
      const rows = listOf(SkipRowSchema)(data);
      return rows
        ? {
            rows: rows.map((row) => ({
              orderId: row.order_id,
              promoterId: row.promoter_id,
              alias: row.alias,
              reason: row.reason,
              createdAt: row.created_at,
            })),
            total: rows[0]?.total ?? 0,
          }
        : null;
    },
  );
}

/** Un renglón del libro de comisiones. El libro solo se agrega, aquí solo se lee */
export interface LedgerEntry {
  id: number;
  kind: LedgerKind;
  promoterId: string;
  alias: string | null;
  orderId: string | null;
  /** direct o second. Solo en una ganancia */
  level: string | null;
  pct: number | null;
  baseMxn: number | null;
  /** Con signo. La ganancia suma, la reversa y el pago restan */
  amountMxn: number;
  availableAt: string | null;
  /** refund o chargeback. Solo en una reversa */
  reason: string | null;
  cutId: string | null;
  /** La referencia de la transferencia, solo en un pago. Nunca una cuenta bancaria */
  reference: string | null;
  createdAt: string;
}

/** El libro de comisiones, del renglón más nuevo al más viejo. Con promoterId, solo los de ese promotor */
export function listLedger(
  cloud: CourseAdminCloud,
  page: number,
  promoterId: string | null = null,
) {
  return call(
    cloud,
    'admin_list_commission_ledger',
    {
      p_promoter: promoterId,
      p_limit: COMMISSIONS_PAGE_SIZE,
      p_offset: Math.max(page, 0) * COMMISSIONS_PAGE_SIZE,
    },
    (data): Page<LedgerEntry> | null => {
      const rows = listOf(LedgerRowSchema)(data);
      return rows
        ? {
            rows: rows.map((row) => ({
              id: row.id,
              kind: row.kind,
              promoterId: row.promoter_id,
              alias: row.alias,
              orderId: row.order_id,
              level: row.level,
              pct: row.pct,
              baseMxn: row.base_mxn,
              amountMxn: row.amount_mxn,
              availableAt: row.available_at,
              reason: row.reason,
              cutId: row.cut_id,
              reference: row.reference,
              createdAt: row.created_at,
            })),
            total: rows[0]?.total ?? 0,
          }
        : null;
    },
  );
}

export interface CreditBalance {
  userId: string;
  alias: string | null;
  email: string | null;
  availableMxn: number;
  pendingMxn: number;
  reservedMxn: number;
  usedMxn: number;
  /** En negativo es lo que se descontará de sus siguientes créditos */
  netMxn: number;
}

/** Los créditos por invitar de cada alumno (E3), de mayor a menor saldo */
export function listCreditBalances(cloud: CourseAdminCloud) {
  return call<CreditBalance[]>(
    cloud,
    'admin_list_credit_balances',
    undefined,
    (data) => {
      const rows = listOf(CreditBalanceRowSchema)(data);
      return rows
        ? rows.map((row): CreditBalance => ({
            userId: row.user_id,
            alias: row.alias,
            email: row.email,
            availableMxn: row.available_mxn,
            pendingMxn: row.pending_mxn,
            reservedMxn: row.reserved_mxn,
            usedMxn: row.used_mxn,
            netMxn: row.net_mxn,
          }))
        : null;
    },
    [],
  );
}

/** Arma o rearma el borrador del mes (AAAA-MM-01). Devuelve el corte y su estado */
export function draftCut(cloud: CourseAdminCloud, month: string) {
  return call(cloud, 'admin_commission_cut_draft', { p_month: month }, (data) => {
    const parsed = DraftReplySchema.safeParse(data);
    return parsed.success ? { cutId: parsed.data.cut_id, status: parsed.data.status } : null;
  });
}

export function closeCut(cloud: CourseAdminCloud, cutId: string) {
  return call(cloud, 'admin_close_commission_cut', { p_cut: cutId }, (data) => {
    const parsed = CloseReplySchema.safeParse(data);
    return parsed.success ? { cutId: parsed.data.cut_id, status: parsed.data.status } : null;
  });
}

export function recordPayout(
  cloud: CourseAdminCloud,
  cutId: string,
  promoterId: string,
  reference: string,
) {
  return call(
    cloud,
    'admin_record_commission_payout',
    { p_cut: cutId, p_promoter: promoterId, p_reference: reference },
    (data) => {
      const parsed = z.coerce.number().int().safeParse(data);
      return parsed.success ? parsed.data : null;
    },
  );
}

/** Da por terminado un corte cerrado que no se pagó completo. Lo no pagado pasa al corte siguiente */
export function abandonCut(cloud: CourseAdminCloud, cutId: string, note: string) {
  return call(cloud, 'admin_abandon_commission_cut', { p_cut: cutId, p_note: note }, (data) => {
    const parsed = z.object({ unpaid_mxn: z.coerce.number() }).safeParse(data);
    return parsed.success ? { unpaidMxn: parsed.data.unpaid_mxn } : null;
  });
}

/** Repite la comisión de una orden (el alta y, si la orden ya se revirtió, su reversa) */
export function retryCommission(cloud: CourseAdminCloud, orderId: string) {
  return call(cloud, 'admin_retry_commission', { p_order: orderId }, (data) => {
    const parsed = z.object({ rows_added: z.coerce.number().int() }).safeParse(data);
    return parsed.success ? { rowsAdded: parsed.data.rows_added } : null;
  });
}

/**
 * Registra la transferencia por todo el saldo de hoy de un promotor. Devuelve el monto que quedó registrado. expectedMxn es
 * lo que la pantalla le mostró al admin. Si el saldo cambió en lo que hacía la transferencia, no registra nada y lo dice
 */
export function payBalance(
  cloud: CourseAdminCloud,
  promoterId: string,
  reference: string,
  expectedMxn?: number,
) {
  return call(
    cloud,
    'admin_pay_promoter',
    {
      p_promoter: promoterId,
      p_reference: reference,
      ...(expectedMxn === undefined ? {} : { p_expected_mxn: expectedMxn }),
    },
    (data) => {
      const parsed = z
        .union([z.number(), z.string().min(1)])
        .transform(Number)
        .pipe(z.number().positive())
        .safeParse(data);
      return parsed.success ? parsed.data : null;
    },
  );
}

/** Arma y cierra los cortes de los meses que ya terminaron. Devuelve cuántos. Repetirla no hace nada */
export function refreshCuts(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_refresh_commission_cuts', undefined, (data) => {
    const parsed = z.number().int().min(0).safeParse(data);
    return parsed.success ? parsed.data : null;
  });
}
