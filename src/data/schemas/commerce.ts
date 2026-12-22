// Productos, precios, órdenes y accesos de pregrado (F1 del plan de pregrado, sección 3). Filas con la
// forma en que llegan de Supabase, contrato de la migración 20261210000001_course_catalog_access.sql.
// Las listas cerradas se comparan con las restricciones de la migración en commerce.test.ts.
//
// Ningún precio vive aquí ni en otra parte del código. Los montos salen de product_prices, que edita el
// admin. Las órdenes y los accesos los escribe solo el servidor. El alumno los lee con my_orders() y
// my_access(), cuyas filas validan MyOrderRowSchema y MyAccessRowSchema
import { z } from 'zod';
import { DbTimestampSchema } from './catalog';

/** Monto en pesos mexicanos con IVA, con centavos. Postgres lo manda como número o como texto */
export const MoneyMxnSchema = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .transform(Number),
  ])
  .refine(
    (value) => Number.isFinite(value) && value >= 0,
    'El monto debe ser un número no negativo',
  )
  .refine(
    (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6,
    'El monto no puede tener más de dos decimales',
  );

// ---------------------------------------------------------------------------------------------------
// Productos y precios
// ---------------------------------------------------------------------------------------------------

export const PRODUCT_KINDS = ['lesson', 'block', 'subject', 'plan'] as const;
export const ProductKindSchema = z.enum(PRODUCT_KINDS);
export type ProductKind = z.infer<typeof ProductKindSchema>;

/** Planes por suscripción. plus (se muestra Pro) abre herramientas, premium (Max) herramientas e IA, pro (Ultra) todos los cursos con asesorías (B3, escalera en 20261230000001) */
export const PLAN_TIERS = ['plus', 'pro', 'premium'] as const;
export const PlanTierSchema = z.enum(PLAN_TIERS);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const ProductRowSchema = z
  .strictObject({
    id: z.uuid(),
    kind: ProductKindSchema,
    lesson_id: z.uuid().nullable(),
    block_id: z.uuid().nullable(),
    subject_id: z.uuid().nullable(),
    plan: PlanTierSchema.nullable(),
    /** Meses de acceso de una compra de un solo pago. null en un plan por suscripción */
    access_months: z.int().min(1).max(36).nullable(),
    visible: z.boolean(),
    created_at: DbTimestampSchema,
    updated_at: DbTimestampSchema,
  })
  .refine((row) => {
    const targets = {
      lesson: row.lesson_id,
      block: row.block_id,
      subject: row.subject_id,
      plan: row.plan,
    };
    const filled = Object.entries(targets).filter(([, value]) => value !== null);
    if (filled.length !== 1 || filled[0]?.[0] !== row.kind) return false;
    return row.kind === 'plan' || row.access_months !== null;
  }, 'Un producto vende exactamente lo que dice su tipo, y una clase, un bloque o una materia llevan meses de acceso');
export type ProductRow = z.infer<typeof ProductRowSchema>;

export const PRICE_BILLINGS = ['one_time', 'month', 'year'] as const;
export const PriceBillingSchema = z.enum(PRICE_BILLINGS);
export type PriceBilling = z.infer<typeof PriceBillingSchema>;

export const StripePriceIdSchema = z.string().regex(/^price_[A-Za-z0-9]{1,250}$/);

/** Un renglón de precio. Nunca se cambia. Cambiar un precio es agregar otro con su fecha de inicio */
export const ProductPriceRowSchema = z
  .strictObject({
    id: z.uuid(),
    product_id: z.uuid(),
    amount_mxn: MoneyMxnSchema.refine((value) => value > 0, 'Un precio es mayor que cero'),
    billing: PriceBillingSchema,
    stripe_price_id: StripePriceIdSchema.nullable(),
    valid_from: DbTimestampSchema,
    created_by: z.uuid().nullable(),
    created_at: DbTimestampSchema,
  })
  .refine(
    (row) => row.billing === 'one_time' || row.stripe_price_id !== null,
    'Un cobro por mes o por año lleva su Price de Stripe',
  );
export type ProductPriceRow = z.infer<typeof ProductPriceRowSchema>;

/** Una fila de la vista current_product_prices, el precio vigente de cada producto y cobro */
export const CurrentProductPriceRowSchema = z.strictObject({
  id: z.uuid(),
  product_id: z.uuid(),
  amount_mxn: MoneyMxnSchema.refine((value) => value > 0, 'Un precio es mayor que cero'),
  billing: PriceBillingSchema,
  stripe_price_id: StripePriceIdSchema.nullable(),
  valid_from: DbTimestampSchema,
});
export type CurrentProductPriceRow = z.infer<typeof CurrentProductPriceRowSchema>;

// ---------------------------------------------------------------------------------------------------
// Órdenes
// ---------------------------------------------------------------------------------------------------

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'expired',
  'failed',
  'canceled',
  'refunded',
  'disputed',
] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

/**
 * mercadopago es de las órdenes hijas de una compra con carrito cobrada con Mercado Pago (bandera courseMercadoPago). La
 * migración del catálogo solo acepta las tres de Stripe y la del cobro con Mercado Pago amplía la lista
 */
export const ORDER_METHODS = ['card', 'oxxo', 'spei', 'mercadopago'] as const;
export const OrderMethodSchema = z.enum(ORDER_METHODS);
export type OrderMethod = z.infer<typeof OrderMethodSchema>;

/** La pasarela de la orden. Siempre mercadopago si y solo si el método es mercadopago */
export const ORDER_PROVIDERS = ['stripe', 'mercadopago'] as const;
export const OrderProviderSchema = z.enum(ORDER_PROVIDERS);
export type OrderProvider = z.infer<typeof OrderProviderSchema>;

/**
 * Las reglas de montos de la orden. Lo cobrado es la lista menos el descuento del cupón y menos los créditos, y puede quedar
 * en 0. my_orders no manda el descuento, así que aquí solo se revisa que los créditos y lo cobrado quepan en la lista. La
 * cuenta exacta la cuida la base (orders_amounts)
 */
function amountsAreConsistent(row: {
  list_price_mxn: number;
  credits_applied_mxn: number;
  charged_mxn: number;
}): boolean {
  const cents = (value: number) => Math.round(value * 100);
  const list = cents(row.list_price_mxn);
  const credits = cents(row.credits_applied_mxn);
  const charged = cents(row.charged_mxn);
  return charged + credits <= list && charged + credits > 0;
}

/** Una orden completa, como la ve el admin por la tabla */
export const OrderRowSchema = z
  .strictObject({
    id: z.uuid(),
    user_id: z.uuid(),
    product_id: z.uuid(),
    price_id: z.uuid(),
    list_price_mxn: MoneyMxnSchema,
    credits_applied_mxn: MoneyMxnSchema,
    charged_mxn: MoneyMxnSchema,
    method: OrderMethodSchema.nullable(),
    status: OrderStatusSchema,
    provider: OrderProviderSchema,
    checkout_session_id: z.string().min(1).max(255).nullable(),
    payment_intent_id: z.string().min(1).max(255).nullable(),
    /** Meses de acceso que da la compra. Los copia la base del producto al crear la orden y no cambian. null en un plan */
    access_months: z.int().min(1).max(36).nullable(),
    created_at: DbTimestampSchema,
    updated_at: DbTimestampSchema,
    paid_at: DbTimestampSchema.nullable(),
    expires_at: DbTimestampSchema.nullable(),
  })
  .refine(amountsAreConsistent, 'Los montos de la orden no cuadran')
  .refine((row) => row.status !== 'paid' || row.paid_at !== null, 'Una orden pagada lleva su fecha')
  .refine(
    (row) =>
      row.method === null || (row.provider === 'mercadopago') === (row.method === 'mercadopago'),
    'Una orden de Mercado Pago lleva el método mercadopago y ninguna otra lo lleva',
  );
export type OrderRow = z.infer<typeof OrderRowSchema>;

/** Una fila de my_orders(). Sin los ids de la pasarela */
export const MyOrderRowSchema = z
  .strictObject({
    id: z.uuid(),
    product_id: z.uuid(),
    kind: ProductKindSchema,
    /** Título de la clase, el bloque o la materia, o el nombre del plan */
    title: z.string().nullable(),
    list_price_mxn: MoneyMxnSchema,
    credits_applied_mxn: MoneyMxnSchema,
    charged_mxn: MoneyMxnSchema,
    method: OrderMethodSchema.nullable(),
    status: OrderStatusSchema,
    created_at: DbTimestampSchema,
    paid_at: DbTimestampSchema.nullable(),
    expires_at: DbTimestampSchema.nullable(),
  })
  .refine(amountsAreConsistent, 'Los montos de la orden no cuadran');
export type MyOrderRow = z.infer<typeof MyOrderRowSchema>;

// ---------------------------------------------------------------------------------------------------
// Accesos
// ---------------------------------------------------------------------------------------------------

export const ACCESS_SCOPES = ['lesson', 'block', 'subject', 'tools', 'all_courses', 'ai'] as const;
export const AccessScopeSchema = z.enum(ACCESS_SCOPES);
export type AccessScope = z.infer<typeof AccessScopeSchema>;

export const ACCESS_SOURCES = ['purchase', 'subscription', 'manual', 'migration'] as const;
export const AccessSourceSchema = z.enum(ACCESS_SOURCES);
export type AccessSource = z.infer<typeof AccessSourceSchema>;

export const REVOKE_REASONS = [
  'refund',
  'chargeback',
  'admin',
  'subscription_ended',
  'other',
] as const;
export const RevokeReasonSchema = z.enum(REVOKE_REASONS);
export type RevokeReason = z.infer<typeof RevokeReasonSchema>;

/** Un acceso, como lo ven el admin y el instructor de su materia por la tabla. Siempre tiene fin */
export const AccessGrantRowSchema = z
  .strictObject({
    id: z.uuid(),
    user_id: z.uuid(),
    scope: AccessScopeSchema,
    lesson_id: z.uuid().nullable(),
    block_id: z.uuid().nullable(),
    subject_id: z.uuid().nullable(),
    starts_at: DbTimestampSchema,
    ends_at: DbTimestampSchema,
    source: AccessSourceSchema,
    order_id: z.uuid().nullable(),
    subscription_ref: z.string().min(1).max(255).nullable(),
    granted_by: z.uuid().nullable(),
    note: z.string().max(500).nullable(),
    created_at: DbTimestampSchema,
    revoked_at: DbTimestampSchema.nullable(),
    revoked_by: z.uuid().nullable(),
    revoke_reason: RevokeReasonSchema.nullable(),
  })
  .refine((row) => {
    const targets = { lesson: row.lesson_id, block: row.block_id, subject: row.subject_id };
    const filled = Object.entries(targets).filter(([, value]) => value !== null);
    if (row.scope === 'tools' || row.scope === 'all_courses' || row.scope === 'ai') {
      return filled.length === 0;
    }
    return filled.length === 1 && filled[0]?.[0] === row.scope;
  }, 'El acceso apunta exactamente a lo que dice su alcance')
  .refine(
    (row) => Date.parse(row.ends_at) > Date.parse(row.starts_at),
    'Un acceso termina después de empezar',
  )
  .refine(
    (row) => (row.revoked_at === null) === (row.revoke_reason === null),
    'Un acceso quitado lleva su motivo',
  );
export type AccessGrantRow = z.infer<typeof AccessGrantRowSchema>;

/** Una fila de my_access(), Mis cursos. Herramientas, todos los cursos y la IA no llevan título */
export const MyAccessRowSchema = z.strictObject({
  scope: AccessScopeSchema,
  subject_id: z.uuid().nullable(),
  block_id: z.uuid().nullable(),
  lesson_id: z.uuid().nullable(),
  title: z.string().nullable(),
  subject_title: z.string().nullable(),
  starts_at: DbTimestampSchema,
  ends_at: DbTimestampSchema,
  source: AccessSourceSchema,
});
export type MyAccessRow = z.infer<typeof MyAccessRowSchema>;
