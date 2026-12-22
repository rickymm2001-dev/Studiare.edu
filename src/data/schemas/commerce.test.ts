// Esquemas de productos, precios, órdenes y accesos de pregrado (F1). Las listas cerradas son las mismas
// que acepta la base. Los montos de estas pruebas son de ejemplo y no son precios de venta
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACCESS_SCOPES,
  ACCESS_SOURCES,
  AccessGrantRowSchema,
  CurrentProductPriceRowSchema,
  MoneyMxnSchema,
  MyAccessRowSchema,
  MyOrderRowSchema,
  ORDER_METHODS,
  ORDER_PROVIDERS,
  ORDER_STATUSES,
  OrderRowSchema,
  PLAN_TIERS,
  PRICE_BILLINGS,
  PRODUCT_KINDS,
  ProductPriceRowSchema,
  ProductRowSchema,
  REVOKE_REASONS,
} from './commerce';

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261210000001_course_catalog_access.sql', import.meta.url),
  'utf8',
);

/** Los valores de "check (<columna> in (...))" dentro del create table de una tabla */
function checkedValues(table: string, column: string): string[] {
  const start = migration.indexOf(`create table if not exists public.${table} (`);
  const end = migration.indexOf('\n);', start);
  if (start < 0 || end < 0) throw new Error(`La migración no crea la tabla ${table}`);
  const match = new RegExp(`check \\(${column} in \\(([^)]*)\\)\\)`).exec(
    migration.slice(start, end),
  );
  if (!match?.[1]) throw new Error(`La tabla ${table} no restringe ${column} con una lista`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1] ?? '');
}

const at = '2026-12-10T15:30:00.123456+00:00';
const later = '2027-12-10T15:30:00+00:00';
const uuid = (n: number) => `6f1c2a54-7b1e-4d0a-9a51-3c2b1a0f9e${String(n).padStart(2, '0')}`;

const product = {
  id: uuid(1),
  kind: 'subject',
  lesson_id: null,
  block_id: null,
  subject_id: uuid(2),
  plan: null,
  access_months: 12,
  visible: true,
  created_at: at,
  updated_at: at,
};
const price = {
  id: uuid(3),
  product_id: product.id,
  amount_mxn: 100,
  billing: 'one_time',
  stripe_price_id: null,
  valid_from: at,
  created_by: uuid(4),
  created_at: at,
};
const order = {
  id: uuid(5),
  user_id: uuid(6),
  product_id: product.id,
  price_id: price.id,
  list_price_mxn: 100,
  credits_applied_mxn: 20,
  charged_mxn: 80,
  method: 'oxxo',
  status: 'pending',
  provider: 'stripe',
  checkout_session_id: 'cs_test_1',
  payment_intent_id: null,
  access_months: 12,
  created_at: at,
  updated_at: at,
  paid_at: null,
  expires_at: later,
};
const grant = {
  id: uuid(7),
  user_id: uuid(6),
  scope: 'subject',
  lesson_id: null,
  block_id: null,
  subject_id: uuid(2),
  starts_at: at,
  ends_at: later,
  source: 'purchase',
  order_id: order.id,
  subscription_ref: null,
  granted_by: null,
  note: null,
  created_at: at,
  revoked_at: null,
  revoked_by: null,
  revoke_reason: null,
};

// La escalera de planes (20261230000001) amplía el check de scope con ai. La lista de la tabla original queda como estaba
const ladder = readFileSync(
  new URL('../../../supabase/migrations/20261230000001_plan_scopes_ladder.sql', import.meta.url),
  'utf8',
);

/** Los valores de un "check (scope in (...))" que la migración de la escalera agrega a una restricción con nombre */
function ladderScopes(constraint: string): string[] {
  const match = new RegExp(
    `add constraint ${constraint}\\s+check \\(scope in \\(([^)]*)\\)\\)`,
  ).exec(ladder);
  if (!match?.[1]) throw new Error(`La escalera no amplía ${constraint}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1] ?? '');
}

describe('listas cerradas iguales a la base', () => {
  it('productos y precios', () => {
    expect(checkedValues('products', 'kind')).toEqual([...PRODUCT_KINDS]);
    expect(checkedValues('products', 'plan')).toEqual([...PLAN_TIERS]);
    expect(checkedValues('product_prices', 'billing')).toEqual([...PRICE_BILLINGS]);
  });

  it('órdenes', () => {
    expect(checkedValues('orders', 'status')).toEqual([...ORDER_STATUSES]);
    // La tabla original solo acepta Stripe. Mercado Pago lo suma la migración de su cobro, del otro frente
    expect(checkedValues('orders', 'method')).toEqual(
      ORDER_METHODS.filter((method) => method !== 'mercadopago'),
    );
    expect(checkedValues('orders', 'provider')).toEqual(
      ORDER_PROVIDERS.filter((provider) => provider !== 'mercadopago'),
    );
  });

  it('accesos', () => {
    expect(checkedValues('access_grants', 'scope')).toEqual(
      ACCESS_SCOPES.filter((scope) => scope !== 'ai'),
    );
    expect(ladderScopes('access_grants_scope_check')).toEqual([...ACCESS_SCOPES]);
    expect(checkedValues('access_grants', 'source')).toEqual([...ACCESS_SOURCES]);
    expect(checkedValues('access_grants', 'revoke_reason')).toEqual([...REVOKE_REASONS]);
  });
});

describe('montos', () => {
  it('acepta número o texto de Postgres con hasta dos decimales', () => {
    expect(MoneyMxnSchema.parse('149.50')).toBe(149.5);
    expect(MoneyMxnSchema.parse(0.1 + 0.2)).toBeCloseTo(0.3);
    expect(MoneyMxnSchema.safeParse('1.005').success).toBe(false);
    expect(MoneyMxnSchema.safeParse(-1).success).toBe(false);
    expect(MoneyMxnSchema.safeParse(null).success).toBe(false);
    expect(MoneyMxnSchema.safeParse('').success).toBe(false);
  });
});

describe('productos y precios', () => {
  it('un producto vende exactamente lo que dice su tipo', () => {
    expect(ProductRowSchema.safeParse(product).success).toBe(true);
    expect(ProductRowSchema.safeParse({ ...product, lesson_id: uuid(8) }).success).toBe(false);
    expect(ProductRowSchema.safeParse({ ...product, kind: 'block' }).success).toBe(false);
    expect(ProductRowSchema.safeParse({ ...product, access_months: null }).success).toBe(false);
    expect(
      ProductRowSchema.safeParse({
        ...product,
        kind: 'plan',
        subject_id: null,
        plan: 'plus',
        access_months: null,
      }).success,
    ).toBe(true);
  });

  it('un precio es mayor que cero y por mes o año lleva su Price de Stripe', () => {
    expect(ProductPriceRowSchema.safeParse(price).success).toBe(true);
    expect(ProductPriceRowSchema.safeParse({ ...price, amount_mxn: 0 }).success).toBe(false);
    expect(ProductPriceRowSchema.safeParse({ ...price, billing: 'month' }).success).toBe(false);
    expect(
      ProductPriceRowSchema.safeParse({ ...price, billing: 'month', stripe_price_id: 'price_1Abc' })
        .success,
    ).toBe(true);
    expect(
      CurrentProductPriceRowSchema.safeParse({
        id: price.id,
        product_id: price.product_id,
        amount_mxn: '100.00',
        billing: 'one_time',
        stripe_price_id: null,
        valid_from: at,
      }).success,
    ).toBe(true);
  });
});

describe('órdenes', () => {
  it('lo cobrado y los créditos caben en la lista, con o sin cupón, y lo cobrado puede ser 0', () => {
    expect(OrderRowSchema.safeParse(order).success).toBe(true);
    const amounts = (credits: number, charged: number) =>
      OrderRowSchema.safeParse({ ...order, credits_applied_mxn: credits, charged_mxn: charged })
        .success;
    expect(amounts(20, 100)).toBe(false);
    expect(amounts(60, 40)).toBe(true);
    // Con un cupón de 10
    expect(amounts(20, 70)).toBe(true);
    expect(amounts(90, 0)).toBe(true);
    expect(amounts(100, 0)).toBe(true);
    // Nada queda en 0 sin créditos
    expect(amounts(0, 0)).toBe(false);
  });

  it('los meses de acceso van de 1 a 36 y un plan no los lleva', () => {
    expect(OrderRowSchema.safeParse({ ...order, access_months: null }).success).toBe(true);
    expect(OrderRowSchema.safeParse({ ...order, access_months: 36 }).success).toBe(true);
    expect(OrderRowSchema.safeParse({ ...order, access_months: 0 }).success).toBe(false);
    expect(OrderRowSchema.safeParse({ ...order, access_months: 37 }).success).toBe(false);
    const { access_months: _omitted, ...withoutMonths } = order;
    expect(OrderRowSchema.safeParse(withoutMonths).success).toBe(false);
  });

  it('una orden pagada lleva su fecha', () => {
    expect(OrderRowSchema.safeParse({ ...order, status: 'paid' }).success).toBe(false);
    expect(OrderRowSchema.safeParse({ ...order, status: 'paid', paid_at: at }).success).toBe(true);
  });

  it('una orden de Mercado Pago lleva su método y su pasarela juntos', () => {
    const mp = {
      ...order,
      method: 'mercadopago',
      provider: 'mercadopago',
      checkout_session_id: '123456789-0a1b2c3d-4e5f-6789-abcd-ef0123456789',
      payment_intent_id: '987654321',
    };
    expect(OrderRowSchema.safeParse(mp).success).toBe(true);
    expect(OrderRowSchema.safeParse({ ...mp, provider: 'stripe' }).success).toBe(false);
    expect(OrderRowSchema.safeParse({ ...mp, method: 'oxxo' }).success).toBe(false);
    expect(OrderRowSchema.safeParse({ ...mp, provider: 'paypal' }).success).toBe(false);
  });

  it('my_orders no trae los ids de la pasarela ni la cuenta', () => {
    const mine = {
      id: order.id,
      product_id: order.product_id,
      kind: 'subject',
      title: 'Anatomía I',
      list_price_mxn: 100,
      credits_applied_mxn: 20,
      charged_mxn: 80,
      method: 'oxxo',
      status: 'pending',
      created_at: at,
      paid_at: null,
      expires_at: later,
    };
    expect(MyOrderRowSchema.safeParse(mine).success).toBe(true);
    // La hija de una compra con carrito cobrada con Mercado Pago
    expect(MyOrderRowSchema.safeParse({ ...mine, method: 'mercadopago' }).success).toBe(true);
    expect(MyOrderRowSchema.safeParse({ ...mine, method: 'paypal' }).success).toBe(false);
    expect(MyOrderRowSchema.safeParse({ ...mine, payment_intent_id: 'pi_1' }).success).toBe(false);
    expect(MyOrderRowSchema.safeParse({ ...mine, user_id: order.user_id }).success).toBe(false);
  });
});

describe('accesos', () => {
  it('apunta exactamente a lo que dice su alcance', () => {
    expect(AccessGrantRowSchema.safeParse(grant).success).toBe(true);
    expect(AccessGrantRowSchema.safeParse({ ...grant, scope: 'block' }).success).toBe(false);
    expect(
      AccessGrantRowSchema.safeParse({ ...grant, scope: 'all_courses', subject_id: null }).success,
    ).toBe(true);
    expect(AccessGrantRowSchema.safeParse({ ...grant, scope: 'tools' }).success).toBe(false);
  });

  it('siempre tiene fin, después de empezar', () => {
    expect(AccessGrantRowSchema.safeParse({ ...grant, ends_at: null }).success).toBe(false);
    expect(AccessGrantRowSchema.safeParse({ ...grant, ends_at: at }).success).toBe(false);
  });

  it('un acceso quitado lleva su motivo', () => {
    expect(AccessGrantRowSchema.safeParse({ ...grant, revoked_at: later }).success).toBe(false);
    expect(
      AccessGrantRowSchema.safeParse({ ...grant, revoked_at: later, revoke_reason: 'refund' })
        .success,
    ).toBe(true);
  });

  it('una fila de Mis cursos', () => {
    expect(
      MyAccessRowSchema.safeParse({
        scope: 'tools',
        subject_id: null,
        block_id: null,
        lesson_id: null,
        title: null,
        subject_title: null,
        starts_at: at,
        ends_at: later,
        source: 'subscription',
      }).success,
    ).toBe(true);
  });
});
