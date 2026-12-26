// El reporte de regalías de un mes y sus tasas, para el admin (migración 20270206000001_royalty_taxes.sql). La cuenta
// entera la hace la base, que también revisa por dentro que sea admin. Aquí solo se llama, se valida con zod y se traducen
// los errores. Nada lanza. Mientras el servidor no tenga la función, la falla trae SERVER_UPDATE_NEEDED en message
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { loadCloud } from '@/data/cloud/client';

export const SERVER_UPDATE_NEEDED = 'server_update_needed';

/** Lo más alto que acepta la base en cada tasa */
export const TAX_MAX_PCT = 50;

export interface RoyaltyTaxes {
  /** El IVA que ya viene adentro del precio. 0 es que no se separa */
  ivaPct: number;
  /** Las dos retenciones las define el contador y no mueven ninguna cuenta */
  isrWithholdingPct: number;
  ivaWithholdingPct: number;
}

/** Un cambio de tasas guardado. La lista solo crece, y con la misma fecha vale el más reciente */
export interface RoyaltyTaxChange extends RoyaltyTaxes {
  /** El día 1 del mes desde el que valen, AAAA-MM-DD. null es desde siempre */
  since: string | null;
  changedAt: string;
  /** Quién lo guardó. null es el valor inicial o una cuenta que ya no existe */
  changedBy: string | null;
}

/** Los pasos de la cuenta. Cada uno sale del anterior y todo va en pesos con centavos */
export interface RoyaltySteps {
  orders: number;
  /** Lo cobrado en dinero, con IVA y ya sin créditos ni descuentos */
  grossMxn: number;
  ivaMxn: number;
  /** grossMxn - ivaMxn */
  netOfIvaMxn: number;
  /** Lo devuelto, sin IVA */
  refundedMxn: number;
  commissionMxn: number;
  /** netOfIvaMxn - refundedMxn - commissionMxn */
  royaltyBaseMxn: number;
  /** Lo que se queda la plataforma */
  royaltyMxn: number;
  /** Lo que le toca al instructor. royaltyBaseMxn - royaltyMxn, y 0 en los cursos sin instructor */
  balanceMxn: number;
  /** Lo de los cursos sin instructor asignado. Todavía no le toca a nadie */
  unassignedMxn: number;
  isrWithholdingMxn: number;
  ivaWithholdingMxn: number;
}

export interface RoyaltyReportRow extends RoyaltySteps {
  /** null junta los cursos sin instructor asignado */
  instructorId: string | null;
  name: string | null;
  /** Los cursos con ventas en el mes */
  courses: string[];
}

export interface RoyaltyReport {
  /** El primer día del mes, AAAA-MM-DD */
  month: string;
  /**
   * Las tasas de ese mes, que son las vigentes el día en que se cobró cada venta. configured en false es que no hay
   * ninguna guardada
   */
  taxes: RoyaltyTaxes & { since: string | null; configured: boolean };
  /** Todos los cambios de tasas, del que vale más tarde al primero */
  history: RoyaltyTaxChange[];
  rows: RoyaltyReportRow[];
  /** La suma de los renglones con instructor. Es lo que sirve para pagar */
  instructors: RoyaltySteps;
  /** Todo lo cobrado, también lo de los cursos sin instructor */
  total: RoyaltySteps;
  /** Los cursos que hoy no tienen instructor, con o sin ventas */
  unassigned: string[];
}

export interface RoyaltyReportApi {
  /** month es cualquier día de ese mes, AAAA-MM-DD */
  report(month: string): Promise<CourseAdminResult<RoyaltyReport>>;
  /** from es el día 1 de un mes, del actual en adelante. false es que ese mes ya tenía esas tasas */
  saveTaxes(taxes: RoyaltyTaxes, from: string): Promise<CourseAdminResult<boolean>>;
}

const Money = z.coerce.number();
const Count = z.coerce.number().int();

const steps = {
  orders: Count,
  gross_mxn: Money,
  iva_mxn: Money,
  net_of_iva_mxn: Money,
  refunded_mxn: Money,
  commission_mxn: Money,
  royalty_base_mxn: Money,
  royalty_mxn: Money,
  balance_mxn: Money,
  unassigned_mxn: Money,
  isr_withholding_mxn: Money,
  iva_withholding_mxn: Money,
};
const StepsSchema = z.object(steps);

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const rates = {
  ivaPct: Money,
  isrWithholdingPct: Money,
  ivaWithholdingPct: Money,
  since: Day.nullable(),
};

const ReportSchema = z.object({
  month: Day,
  taxes: z.object({ ...rates, configured: z.boolean() }),
  history: z.array(z.object({ ...rates, changedAt: z.string(), changedBy: z.string().nullable() })),
  rows: z.array(
    z.object({
      ...steps,
      instructor_id: z.uuid().nullable(),
      name: z.string().nullable(),
      courses: z.array(z.string()),
    }),
  ),
  instructors: StepsSchema,
  total: StepsSchema,
  unassigned: z.array(z.string()),
});

const toSteps = (row: z.infer<typeof StepsSchema>): RoyaltySteps => ({
  orders: row.orders,
  grossMxn: row.gross_mxn,
  ivaMxn: row.iva_mxn,
  netOfIvaMxn: row.net_of_iva_mxn,
  refundedMxn: row.refunded_mxn,
  commissionMxn: row.commission_mxn,
  royaltyBaseMxn: row.royalty_base_mxn,
  royaltyMxn: row.royalty_mxn,
  balanceMxn: row.balance_mxn,
  unassignedMxn: row.unassigned_mxn,
  isrWithholdingMxn: row.isr_withholding_mxn,
  ivaWithholdingMxn: row.iva_withholding_mxn,
});

/** PostgREST no encuentra la función, o la base dice que no existe */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

/** Las fallas de las funciones de la regalía y del libro de pagos. 42501 es que falta ser admin o el segundo factor */
export function royaltyFailureOf(error: {
  code?: string;
  message?: string;
}): CourseAdminResult<never> {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 trae un texto en español que sirve para decirle qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  if (MISSING_FUNCTION_CODES.has(error.code)) {
    return { ok: false, reason: 'unknown', message: SERVER_UPDATE_NEEDED };
  }
  return { ok: false, reason: 'unknown' };
}

export async function loadRoyaltyReport(
  cloud: CourseAdminCloud,
  month: string,
): Promise<CourseAdminResult<RoyaltyReport>> {
  try {
    const reply = await cloud.rpc('admin_royalty_report', { p_month: month });
    if (reply.error) return royaltyFailureOf(reply.error);
    const parsed = ReportSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const { taxes, history, rows, instructors, total, unassigned } = parsed.data;
    return {
      ok: true,
      value: {
        month: parsed.data.month,
        taxes,
        history,
        rows: rows.map((row) => ({
          ...toSteps(row),
          instructorId: row.instructor_id,
          name: row.name,
          courses: row.courses,
        })),
        instructors: toSteps(instructors),
        total: toSteps(total),
        unassigned,
      },
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function saveRoyaltyTaxes(
  cloud: CourseAdminCloud,
  taxes: RoyaltyTaxes,
  from: string,
): Promise<CourseAdminResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_set_royalty_taxes', {
      p_iva_pct: taxes.ivaPct,
      p_isr_withholding_pct: taxes.isrWithholdingPct,
      p_iva_withholding_pct: taxes.ivaWithholdingPct,
      p_from: from,
    });
    if (reply.error) return royaltyFailureOf(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const offline = { ok: false, reason: 'network' } as const satisfies CourseAdminResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createRoyaltyReportApi(
  getCloud: () => Promise<SupabaseClient | null>,
): RoyaltyReportApi {
  return {
    report: async (month) => {
      const cloud = await getCloud();
      return cloud ? loadRoyaltyReport(cloud, month) : offline;
    },
    saveTaxes: async (taxes, from) => {
      const cloud = await getCloud();
      return cloud ? saveRoyaltyTaxes(cloud, taxes, from) : offline;
    },
  };
}

export const royaltyReportApi: RoyaltyReportApi = createRoyaltyReportApi(loadCloud);
