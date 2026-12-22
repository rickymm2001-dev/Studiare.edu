// Planes por suscripción, claves plus (Pro) y pro (Ultra), mapa en src/i18n/lanes/plans.ts (B3, docs/SUSCRIPCIONES.md). El navegador lee los planes visibles y sus precios
// de la base, pide a create-plan-checkout la dirección donde pagar y a create-portal-session el portal para
// administrar o cancelar. Ningún monto vive en el código ni viaja desde aquí. Solo se llama con la bandera
// coursePlans prendida
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isAllowedCheckoutUrl } from '@/data/payments/checkout';
import { functionErrorCode } from '@/data/payments/functionError';
import { isAllowedPortalUrl } from '@/data/payments/portal';
import { MoneyMxnSchema, type PlanTier } from '@/data/schemas/commerce';

/** Los planes que tienen pantalla. La clave premium (Max) está preparada en la base pero no se muestra */
export const SHOWN_PLANS = ['plus', 'pro'] as const satisfies readonly PlanTier[];
export type ShownPlan = (typeof SHOWN_PLANS)[number];
export type PlanBilling = 'month' | 'year';

export interface PlanOffer {
  productId: string;
  plan: ShownPlan;
  /** Precio en pesos con IVA por cada periodo que la base tiene vigente. Sin la clave, ese cobro no se vende */
  prices: Partial<Record<PlanBilling, number>>;
}

export type PlanOffersResult = { ok: true; offers: PlanOffer[] } | { ok: false };

const ProductColumns = z.object({ id: z.uuid(), plan: z.enum(['plus', 'pro', 'premium']) });
const PriceColumns = z.object({
  product_id: z.uuid(),
  billing: z.enum(['one_time', 'month', 'year']),
  amount_mxn: MoneyMxnSchema.refine((value) => value > 0),
  stripe_price_id: z.string().nullable(),
});

/** Los planes visibles con su precio vigente. Un periodo sin Price de Stripe no se ofrece */
export async function loadPlanOffers(cloud: SupabaseClient): Promise<PlanOffersResult> {
  try {
    const [products, prices] = await Promise.all([
      cloud.from('products').select('id, plan').eq('kind', 'plan').eq('visible', true),
      cloud
        .from('current_product_prices')
        .select('product_id, billing, amount_mxn, stripe_price_id')
        .in('billing', ['month', 'year']),
    ]);
    if (products.error || prices.error) return { ok: false };
    const parsedProducts = z.array(ProductColumns).safeParse(products.data);
    const parsedPrices = z.array(PriceColumns).safeParse(prices.data);
    if (!parsedProducts.success || !parsedPrices.success) return { ok: false };
    const offers: PlanOffer[] = [];
    for (const plan of SHOWN_PLANS) {
      const product = parsedProducts.data.find((row) => row.plan === plan);
      if (!product) continue;
      const own: PlanOffer['prices'] = {};
      for (const price of parsedPrices.data) {
        if (price.product_id !== product.id || price.stripe_price_id === null) continue;
        if (price.billing === 'month' || price.billing === 'year') {
          own[price.billing] = price.amount_mxn;
        }
      }
      if (own.month !== undefined || own.year !== undefined) {
        offers.push({ productId: product.id, plan, prices: own });
      }
    }
    return { ok: true, offers };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------------------------------------
// Mi suscripción

export interface MyPlanSubscription {
  plan: PlanTier;
  status: 'active' | 'past_due' | 'ended';
  /** Cuándo se renueva, o cuándo termina si se canceló */
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Hasta cuándo tiene acceso pagado */
  accessUntil: string | null;
  endedAt: string | null;
}

export type MyPlanResult =
  | { ok: true; subscription: MyPlanSubscription | null }
  | { ok: false; reason: 'unauthorized' | 'failed' };

const SubscriptionRow = z.object({
  plan: z.enum(['plus', 'pro', 'premium']),
  status: z.enum(['active', 'past_due', 'ended']),
  current_period_end: z.string().nullable(),
  cancel_at_period_end: z.boolean(),
  access_until: z.string().nullable(),
  ended_at: z.string().nullable(),
});

export async function loadMyPlan(cloud: SupabaseClient): Promise<MyPlanResult> {
  try {
    const reply = await cloud.rpc('my_course_subscription');
    if (reply.error) {
      return { ok: false, reason: reply.error.code === '28000' ? 'unauthorized' : 'failed' };
    }
    const rows = z.array(SubscriptionRow).safeParse(reply.data ?? []);
    if (!rows.success) return { ok: false, reason: 'failed' };
    const row = rows.data[0];
    if (!row) return { ok: true, subscription: null };
    return {
      ok: true,
      subscription: {
        plan: row.plan,
        status: row.status,
        periodEnd: row.current_period_end,
        cancelAtPeriodEnd: row.cancel_at_period_end,
        accessUntil: row.access_until,
        endedAt: row.ended_at,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------
// Pagar y administrar

export type PlanCheckoutFailure =
  | 'unauthorized'
  | 'unavailable'
  | 'no_price'
  | 'already_subscribed'
  | 'rate_limited'
  | 'unsafe_url'
  | 'failed';
export type PlanCheckoutResult =
  { ok: true; url: string } | { ok: false; reason: PlanCheckoutFailure };

const KNOWN: readonly PlanCheckoutFailure[] = [
  'unauthorized',
  'unavailable',
  'no_price',
  'already_subscribed',
  'rate_limited',
];

export async function startPlanCheckout(
  cloud: SupabaseClient,
  productId: string,
  billing: PlanBilling,
): Promise<PlanCheckoutResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('create-plan-checkout', {
      body: { productId, billing },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      return { ok: false, reason: KNOWN.find((reason) => reason === code) ?? 'failed' };
    }
    const parsed = z.object({ url: z.string() }).safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return isAllowedCheckoutUrl(parsed.data.url, 'stripe')
      ? { ok: true, url: parsed.data.url }
      : { ok: false, reason: 'unsafe_url' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type PlanPortalResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'no_subscription' | 'not_configured' | 'unsafe_url' | 'failed' };

export async function openPlanPortal(cloud: SupabaseClient): Promise<PlanPortalResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('create-portal-session', {
      body: { kind: 'course_plan' },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      if (code === 'no_subscription' || code === 'no_customer') {
        return { ok: false, reason: 'no_subscription' };
      }
      return { ok: false, reason: code === 'not_configured' ? 'not_configured' : 'failed' };
    }
    const parsed = z.object({ url: z.string() }).safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return isAllowedPortalUrl(parsed.data.url)
      ? { ok: true, url: parsed.data.url }
      : { ok: false, reason: 'unsafe_url' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
