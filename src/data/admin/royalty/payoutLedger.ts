// El libro de pagos a instructores, para el admin (migración 20270210000001_instructor_payouts.sql). Cerrar un mes, anotar
// una transferencia que ya se hizo, anularla y leer lo que le toca, lo pagado y lo pendiente de cada instructor. Las
// cuentas las hace la base, que también revisa por dentro que sea admin. Aquí solo se llama, se valida con zod y se
// traducen los errores. Nada lanza. Mientras el servidor no tenga las funciones, la falla trae SERVER_UPDATE_NEEDED
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { loadCloud } from '@/data/cloud/client';
import { royaltyFailureOf } from './royaltyReport';

/** Un mes cerrado. Lo que le tocó a los instructores en ese cierre, con los ajustes de meses anteriores aparte */
export interface LedgerClose {
  /** El día 1 del mes, AAAA-MM-DD */
  month: string;
  closedAt: string;
  /** Quién lo cerró. null es una cuenta que ya no existe */
  closedBy: string | null;
  /** Todo lo de ese cierre para los instructores, con los ajustes */
  owedMxn: number;
  /** Lo que cambió de meses que ya estaban cerrados */
  adjustmentsMxn: number;
}

/** Lo de un instructor en todos los cierres */
export interface LedgerBalance {
  instructorId: string;
  name: string | null;
  owedMxn: number;
  paidMxn: number;
  /** owedMxn - paidMxn */
  pendingMxn: number;
}

/** Una transferencia anotada, o la anulación de una. Una anulación lleva el monto en negativo */
export interface LedgerPayout {
  id: number;
  instructorId: string;
  name: string | null;
  /** El mes cerrado que paga */
  month: string;
  amountMxn: number;
  /** El día de la transferencia, AAAA-MM-DD */
  paidOn: string;
  reference: string;
  receiptPath: string | null;
  /** El motivo, solo en una anulación */
  note: string | null;
  /** El pago que anula. null en un pago */
  correctsId: number | null;
  /** Ya tiene su anulación */
  voided: boolean;
  createdAt: string;
  createdBy: string | null;
}

export interface PayoutLedger {
  /** El mes de hoy en la hora de la plataforma. Un mes se cierra cuando ya terminó */
  currentMonth: string;
  /** El último mes cerrado. null es que todavía no hay ninguno */
  closedThrough: string | null;
  /** El que sigue del último cerrado. null es que el primero puede ser cualquiera que ya terminó */
  nextMonth: string | null;
  /** Los últimos cierres, del más reciente al más antiguo */
  closes: LedgerClose[];
  /** Un renglón por instructor con algo en el libro, del que tiene más pendiente al que menos */
  rows: LedgerBalance[];
  /** Lo de los cursos sin instructor en los cierres. Pasa al instructor que reciba el curso en el cierre siguiente */
  unassignedMxn: number;
  /** Los últimos pagos y anulaciones, del más reciente al más antiguo */
  payouts: LedgerPayout[];
}

export interface PayoutDraft {
  instructorId: string;
  /** El mes cerrado que paga, AAAA-MM-DD */
  month: string;
  amountMxn: number;
  /** AAAA-MM-DD, hasta hoy */
  paidOn: string;
  reference: string;
  /** Solo el texto de dónde quedó el comprobante. null es que no se anotó */
  receiptPath: string | null;
}

export interface PayoutLedgerApi {
  balance(): Promise<CourseAdminResult<PayoutLedger>>;
  /** Devuelve el mes cerrado, AAAA-MM-DD */
  closeMonth(month: string): Promise<CourseAdminResult<string>>;
  /** Devuelve el id del pago */
  recordPayout(draft: PayoutDraft): Promise<CourseAdminResult<number>>;
  /** Devuelve el id de la anulación */
  voidPayout(id: number, reason: string): Promise<CourseAdminResult<number>>;
}

const Money = z.coerce.number();
const Id = z.coerce.number().int();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const LedgerSchema = z.object({
  current_month: Day,
  closed_through: Day.nullable(),
  next_month: Day.nullable(),
  closes: z.array(
    z.object({
      month: Day,
      closed_at: z.string(),
      closed_by: z.string().nullable(),
      owed_mxn: Money,
      adjustments_mxn: Money,
    }),
  ),
  rows: z.array(
    z.object({
      instructor_id: z.uuid(),
      name: z.string().nullable(),
      owed_mxn: Money,
      paid_mxn: Money,
      pending_mxn: Money,
    }),
  ),
  unassigned_mxn: Money,
  payouts: z.array(
    z.object({
      id: Id,
      instructor_id: z.uuid(),
      name: z.string().nullable(),
      month: Day,
      amount_mxn: Money,
      paid_on: Day,
      reference: z.string(),
      receipt_path: z.string().nullable(),
      note: z.string().nullable(),
      corrects_id: Id.nullable(),
      voided: z.boolean(),
      created_at: z.string(),
      created_by: z.string().nullable(),
    }),
  ),
});

async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | null,
): Promise<CourseAdminResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return royaltyFailureOf(reply.error);
    const value = read(reply.data);
    return value === null ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const readId = (data: unknown): number | null => {
  const parsed = Id.safeParse(data);
  return parsed.success ? parsed.data : null;
};

export function loadPayoutLedger(cloud: CourseAdminCloud) {
  return call<PayoutLedger>(cloud, 'admin_instructor_balance', undefined, (data) => {
    const parsed = LedgerSchema.safeParse(data);
    if (!parsed.success) return null;
    const value = parsed.data;
    return {
      currentMonth: value.current_month,
      closedThrough: value.closed_through,
      nextMonth: value.next_month,
      closes: value.closes.map((close) => ({
        month: close.month,
        closedAt: close.closed_at,
        closedBy: close.closed_by,
        owedMxn: close.owed_mxn,
        adjustmentsMxn: close.adjustments_mxn,
      })),
      rows: value.rows.map((row) => ({
        instructorId: row.instructor_id,
        name: row.name,
        owedMxn: row.owed_mxn,
        paidMxn: row.paid_mxn,
        pendingMxn: row.pending_mxn,
      })),
      unassignedMxn: value.unassigned_mxn,
      payouts: value.payouts.map((payout) => ({
        id: payout.id,
        instructorId: payout.instructor_id,
        name: payout.name,
        month: payout.month,
        amountMxn: payout.amount_mxn,
        paidOn: payout.paid_on,
        reference: payout.reference,
        receiptPath: payout.receipt_path,
        note: payout.note,
        correctsId: payout.corrects_id,
        voided: payout.voided,
        createdAt: payout.created_at,
        createdBy: payout.created_by,
      })),
    };
  });
}

export function closeRoyaltyMonth(cloud: CourseAdminCloud, month: string) {
  return call<string>(cloud, 'admin_close_royalty_month', { p_month: month }, (data) => {
    const parsed = Day.safeParse(data);
    return parsed.success ? parsed.data : null;
  });
}

export function recordInstructorPayout(cloud: CourseAdminCloud, draft: PayoutDraft) {
  return call<number>(
    cloud,
    'admin_record_instructor_payout',
    {
      p_instructor: draft.instructorId,
      p_month: draft.month,
      p_amount: draft.amountMxn,
      p_paid_on: draft.paidOn,
      p_reference: draft.reference,
      p_receipt_path: draft.receiptPath,
    },
    readId,
  );
}

export function voidInstructorPayout(cloud: CourseAdminCloud, id: number, reason: string) {
  return call<number>(
    cloud,
    'admin_void_instructor_payout',
    { p_payout: id, p_reason: reason },
    readId,
  );
}

const offline = { ok: false, reason: 'network' } as const satisfies CourseAdminResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createPayoutLedgerApi(
  getCloud: () => Promise<SupabaseClient | null>,
): PayoutLedgerApi {
  return {
    balance: async () => {
      const cloud = await getCloud();
      return cloud ? loadPayoutLedger(cloud) : offline;
    },
    closeMonth: async (month) => {
      const cloud = await getCloud();
      return cloud ? closeRoyaltyMonth(cloud, month) : offline;
    },
    recordPayout: async (draft) => {
      const cloud = await getCloud();
      return cloud ? recordInstructorPayout(cloud, draft) : offline;
    },
    voidPayout: async (id, reason) => {
      const cloud = await getCloud();
      return cloud ? voidInstructorPayout(cloud, id, reason) : offline;
    },
  };
}

export const payoutLedgerApi: PayoutLedgerApi = createPayoutLedgerApi(loadCloud);
