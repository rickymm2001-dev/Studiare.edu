// Cupones del carrito para el administrador (docs/CARRITO_Y_CUPONES.md). Cada llamada es una función de la base que pide
// rol admin o dueño por dentro (admin_list_coupons, admin_create_coupon, admin_update_coupon, admin_remove_coupon). Aquí solo
// se llaman, se validan con zod y se traducen sus errores, igual que el resto del panel de cursos. Ningún monto ni
// porcentaje vive en el código, los teclea el admin. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';

export type CouponCloud = Pick<SupabaseClient, 'rpc'>;

export type CouponResult<T> = CourseAdminResult<T>;
/** Crear un cupón puede chocar con un código que ya existe */
export type CreateCouponResult = CouponResult<string> | { ok: false; reason: 'duplicate' };

/** El código de un cupón nuevo. Los que ya existen con guion o más largos siguen sirviendo */
export const COUPON_CODE = /^[A-Z0-9]{4,15}$/;

const Count = z.coerce.number().int();
const Money = z.coerce.number();
const Stamp = z.string();

const CouponRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  kind: z.enum(['percent', 'fixed']),
  percent_off: Money.nullable(),
  amount_off_mxn: Money.nullable(),
  valid_from: Stamp,
  valid_until: Stamp.nullable(),
  max_redemptions: Count.nullable(),
  max_per_user: Count,
  scope: z.enum(['all', 'products', 'subjects']),
  active: z.boolean(),
  note: z.string().nullable(),
  created_at: Stamp,
  paid_uses: Count,
  pending_uses: Count,
  over_limit_uses: Count,
  discount_given_mxn: Money,
  targets: z
    .array(z.object({ product_id: z.uuid().nullable(), subject_id: z.uuid().nullable() }))
    .default([]),
});

export interface Coupon {
  id: string;
  code: string;
  kind: 'percent' | 'fixed';
  /** El porcentaje si es percent, los pesos si es fixed */
  value: number;
  validFrom: string;
  validUntil: string | null;
  maxRedemptions: number | null;
  maxPerUser: number;
  scope: 'all' | 'products' | 'subjects';
  active: boolean;
  note: string | null;
  createdAt: string;
  paidUses: number;
  pendingUses: number;
  overLimitUses: number;
  discountGivenMxn: number;
  targetCount: number;
  /** Lo que cubre. Vacías si el alcance es todo */
  productIds: string[];
  subjectIds: string[];
}

export interface NewCoupon {
  code: string;
  kind: 'percent' | 'fixed';
  value: number;
  validFrom: string | null;
  validUntil: string | null;
  maxRedemptions: number | null;
  maxPerUser: number;
  scope: 'all' | 'products' | 'subjects';
  productIds: string[];
  subjectIds: string[];
  note: string | null;
}

/** Solo lo que cambia. El código nunca. Lo ya pagado y las compras abiertas conservan su descuento */
export interface CouponPatch {
  active?: boolean;
  /** Si cambia el tipo tiene que venir value */
  kind?: 'percent' | 'fixed';
  value?: number;
  /** null es que empiece ahora */
  validFrom?: string | null;
  validUntil?: string | null;
  maxRedemptions?: number | null;
  maxPerUser?: number;
  scope?: 'all' | 'products' | 'subjects';
  /** La lista completa de lo que cubre, no lo que se agrega */
  productIds?: string[];
  subjectIds?: string[];
  note?: string | null;
}

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

function failureOf(error: RpcError): CouponResult<never> {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 lo lanza la base con un texto en español que dice qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

export async function listCoupons(cloud: CouponCloud): Promise<CouponResult<Coupon[]>> {
  try {
    const reply = await cloud.rpc('admin_list_coupons');
    if (reply.error) return failureOf(reply.error);
    const parsed = z.array(CouponRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    return {
      ok: true,
      value: parsed.data.map((row) => ({
        id: row.id,
        code: row.code,
        kind: row.kind,
        value: (row.kind === 'percent' ? row.percent_off : row.amount_off_mxn) ?? 0,
        validFrom: row.valid_from,
        validUntil: row.valid_until,
        maxRedemptions: row.max_redemptions,
        maxPerUser: row.max_per_user,
        scope: row.scope,
        active: row.active,
        note: row.note,
        createdAt: row.created_at,
        paidUses: row.paid_uses,
        pendingUses: row.pending_uses,
        overLimitUses: row.over_limit_uses,
        discountGivenMxn: row.discount_given_mxn,
        targetCount: row.targets.length,
        productIds: row.targets.flatMap((target) => target.product_id ?? []),
        subjectIds: row.targets.flatMap((target) => target.subject_id ?? []),
      })),
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function createCoupon(
  cloud: CouponCloud,
  input: NewCoupon,
): Promise<CreateCouponResult> {
  try {
    const reply = await cloud.rpc('admin_create_coupon', {
      p_code: input.code,
      p_kind: input.kind,
      p_value: input.value,
      p_valid_from: input.validFrom,
      p_valid_until: input.validUntil,
      p_max_redemptions: input.maxRedemptions,
      p_max_per_user: input.maxPerUser,
      p_scope: input.scope,
      p_products: input.scope === 'products' ? input.productIds : null,
      p_subjects: input.scope === 'subjects' ? input.subjectIds : null,
      p_note: input.note,
    });
    if (reply.error) {
      return reply.error.code === '23505'
        ? { ok: false, reason: 'duplicate' }
        : failureOf(reply.error);
    }
    const id = z.uuid().safeParse(reply.data);
    return id.success ? { ok: true, value: id.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Con un alcance nuevo solo viaja su lista, así un formulario puede mandar las dos sin que la base lo rechace */
function wirePatch(patch: CouponPatch): CouponPatch {
  if (patch.scope === undefined) return patch;
  const { productIds, subjectIds, ...rest } = patch;
  return {
    ...rest,
    ...(patch.scope === 'products' && productIds ? { productIds } : {}),
    ...(patch.scope === 'subjects' && subjectIds ? { subjectIds } : {}),
  };
}

export async function updateCoupon(
  cloud: CouponCloud,
  couponId: string,
  patch: CouponPatch,
): Promise<CouponResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_update_coupon', {
      p_coupon: couponId,
      p_patch: wirePatch(patch),
    });
    if (reply.error) return failureOf(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Lo quita de la lista y deja de aceptarse. Conserva sus usos y su código queda ocupado. false si ya estaba eliminado */
export async function removeCoupon(
  cloud: CouponCloud,
  couponId: string,
): Promise<CouponResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_remove_coupon', { p_coupon: couponId });
    if (reply.error) return failureOf(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export interface CouponsApi {
  list: () => Promise<CouponResult<Coupon[]>>;
  create: (input: NewCoupon) => Promise<CreateCouponResult>;
  update: (couponId: string, patch: CouponPatch) => Promise<CouponResult<boolean>>;
  remove: (couponId: string) => Promise<CouponResult<boolean>>;
}

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createCouponsApi(getCloud: () => Promise<SupabaseClient | null>): CouponsApi {
  const withCloud =
    <A extends unknown[], T>(fn: (cloud: CouponCloud, ...args: A) => Promise<T>, offline: T) =>
    async (...args: A): Promise<T> => {
      const cloud = await getCloud();
      return cloud ? fn(cloud, ...args) : offline;
    };
  const offline = { ok: false, reason: 'network' } as const;
  return {
    list: withCloud(listCoupons, offline),
    create: withCloud(createCoupon, offline),
    update: withCloud(updateCoupon, offline),
    remove: withCloud(removeCoupon, offline),
  };
}
