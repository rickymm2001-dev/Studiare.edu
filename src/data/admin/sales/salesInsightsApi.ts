// Capa de datos de la gráfica de ventas y de la tabla por instructor del tablero del admin (contrato en types.ts). Cada
// llamada es una función de la base que pide sesión, rol admin y dispositivo activo por dentro (migraciones
// 20270111000001_sales_insights.sql y 20270215000004_sales_series_detail.sql). Aquí solo se llaman, se validan con zod y
// se traducen sus errores. Nada lanza
import { z } from 'zod';
import type {
  AdminOrder,
  CourseAdminCloud,
  CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import { OrderRowSchema } from '@/data/admin/courses/schemas';
import { isMissingFunction } from '@/data/catalog/rpcError';
import type {
  InstructorSales,
  RoyaltyAmount,
  RoyaltyShare,
  SalesRange,
  SalesSeries,
} from './types';

const Money = z.coerce.number();
const Count = z.coerce.number().int();

/** Lo opcional solo lo manda admin_sales_series_detail */
const SeriesSchema = z.object({
  bucket: z.enum(['hour', 'day', 'week', 'month', 'year']),
  points: z.array(
    z.object({
      start: z.iso.datetime({ offset: true }),
      income_mxn: Money,
      students: Count,
      sales: Count.optional(),
    }),
  ),
  total_mxn: Money,
  // Sin coerce, porque null es que el rango no tiene anterior y no un cero
  previous_mxn: z.number().nullable(),
  total_sales: Count.optional(),
  previous_sales: z.number().int().nullable().optional(),
  total_students: Count.optional(),
  previous_students: z.number().int().nullable().optional(),
});

const InstructorRowSchema = z.object({
  instructor_id: z.uuid().nullable(),
  name: z.string().nullable(),
  students: Count,
  promoter_pct: Money,
  refund_pct: Money,
  royalty_mxn: Money,
  balance_mxn: Money,
});

const RoyaltySharesSchema = z.array(z.object({ label: z.string(), pct: z.number() }));
const RoyaltyAmountSchema = z.object({ label: z.string(), amount_mxn: Money });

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

/** Con older, si el servidor todavía no tiene fn se usa esa, con los mismos datos. Otra falla no se intenta dos veces */
async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => { value: T } | null,
  older?: string,
): Promise<CourseAdminResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (older && isMissingFunction(reply.error)) return await call(cloud, older, args, read);
    if (reply.error) return failureOf(reply.error);
    const found = read(reply.data);
    return found === null ? { ok: false, reason: 'unknown' } : { ok: true, value: found.value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

function readSeries(data: unknown): { value: SalesSeries } | null {
  const parsed = SeriesSchema.safeParse(data);
  if (!parsed.success) return null;
  const found = parsed.data;
  return {
    value: {
      bucket: found.bucket,
      points: found.points.map((point) => ({
        start: point.start,
        incomeMxn: point.income_mxn,
        students: point.students,
        ...(point.sales === undefined ? {} : { sales: point.sales }),
      })),
      totalMxn: found.total_mxn,
      previousMxn: found.previous_mxn,
      ...(found.total_sales === undefined ? {} : { totalSales: found.total_sales }),
      ...(found.previous_sales === undefined ? {} : { previousSales: found.previous_sales }),
      ...(found.total_students === undefined ? {} : { totalStudents: found.total_students }),
      ...(found.previous_students === undefined
        ? {}
        : { previousStudents: found.previous_students }),
    },
  };
}

/** Los puntos de la gráfica, sin huecos, con el total del rango y el del rango anterior. Los finos si la base ya los da */
export function series(cloud: CourseAdminCloud, range: SalesRange) {
  return call(
    cloud,
    'admin_sales_series_detail',
    { p_range: range },
    readSeries,
    'admin_sales_series',
  );
}

/** Un renglón por instructor con ventas en el rango. instructorId null son los cursos sin instructor */
export function byInstructor(cloud: CourseAdminCloud, range: SalesRange) {
  return call(cloud, 'admin_sales_by_instructor', { p_range: range }, (data) => {
    const parsed = z.array(InstructorRowSchema).safeParse(data ?? []);
    if (!parsed.success) return null;
    const value = parsed.data.map((row): InstructorSales => ({
      instructorId: row.instructor_id,
      name: row.name,
      students: row.students,
      promoterPct: row.promoter_pct,
      refundPct: row.refund_pct,
      royaltyMxn: row.royalty_mxn,
      balanceMxn: row.balance_mxn,
    }));
    return { value };
  });
}

/** Las partes vigentes de la regalía de la plataforma. Vacío es que no se retiene nada */
export function royalty(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_royalty', undefined, (data) => {
    const parsed = RoyaltySharesSchema.safeParse(data);
    if (!parsed.success) return null;
    const value: RoyaltyShare[] = parsed.data;
    return { value };
  });
}

/** Guarda las partes. false es que ya eran esas y no se agregó nada */
export function saveRoyalty(cloud: CourseAdminCloud, shares: RoyaltyShare[]) {
  const wire = shares.map(({ label, pct }) => ({ label, pct }));
  return call(cloud, 'admin_set_royalty', { p_shares: wire }, (data) =>
    typeof data === 'boolean' ? { value: data } : null,
  );
}

/** Lo que le toca a cada parte en el rango, las vigentes primero */
export function royaltySplit(cloud: CourseAdminCloud, range: SalesRange) {
  return call(cloud, 'admin_royalty_split', { p_range: range }, (data) => {
    const parsed = z.array(RoyaltyAmountSchema).safeParse(data ?? []);
    if (!parsed.success) return null;
    const value = parsed.data.map((row): RoyaltyAmount => ({
      label: row.label,
      amountMxn: row.amount_mxn,
    }));
    return { value };
  });
}

/** Una compra por su id. null si no existe */
export function order(cloud: CourseAdminCloud, orderId: string) {
  return call(cloud, 'admin_order', { p_order: orderId }, (data) => {
    const parsed = z.array(OrderRowSchema).safeParse(data ?? []);
    if (!parsed.success) return null;
    const row = parsed.data[0];
    const value: AdminOrder | null = row
      ? {
          id: row.id,
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          kind: row.kind,
          title: row.title,
          listPriceMxn: row.list_price_mxn,
          creditsAppliedMxn: row.credits_applied_mxn,
          chargedMxn: row.charged_mxn,
          method: row.method,
          status: row.status,
          createdAt: row.created_at,
          paidAt: row.paid_at,
          ...(row.expires_at === undefined ? {} : { expiresAt: row.expires_at }),
          incidentCount: row.incident_count,
        }
      : null;
    return { value };
  });
}
