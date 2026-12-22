// La cotización del carrito, con lo que el servidor rechaza. El servidor rechaza el carrito entero por un solo curso
// (ya lo tienes, dejó de venderse, se traslapa con otro). Aquí ese curso se señala y se vuelve a cotizar con los demás,
// para que uno no bloquee al resto. Un cupón que el servidor no acepta se descarta y se cotiza sin él. Ningún precio
// se calcula aquí, todo viene de quote_course_cart
import { useEffect, useRef, useState } from 'react';
import type { CartCouponReason, CartQuote, QuoteCredits } from '@/data/commerce/cartCheckout';
import type { QuoteCartFn } from './cartLoaders';

export type FlagReason = 'already_owned' | 'unavailable' | 'no_price' | 'cart_overlap';

export interface FlaggedLine {
  productId: string;
  reason: FlagReason;
}

/** Lo que impide pagar aunque haya cotización */
export type Blocking =
  | { kind: 'too_many_items'; maxItems: number | null }
  | {
      kind: 'min_charge';
      minChargeMxn: number | null;
      /** El cupón que dejó el total debajo del mínimo, para poder quitarlo */
      couponCode: string | null;
      /** Los créditos que alcanzan para cubrir toda la compra. null si están apagados */
      credits: QuoteCredits | null;
    }
  | { kind: 'invalid' };

export type QuoteView =
  | {
      status: 'ready';
      /** null cuando ningún curso del carrito se puede cobrar */
      quote: CartQuote | null;
      flagged: FlaggedLine[];
      blocking: Blocking | null;
      couponProblem: CartCouponReason | null;
      oxxoMaxMxn: number | null;
    }
  | { status: 'error'; reason: 'failed' | 'device' }
  | { status: 'unauthorized' };

const FLAGGABLE: readonly string[] = ['already_owned', 'unavailable', 'no_price'];

async function resolveQuote(
  quoteFn: QuoteCartFn,
  ids: readonly string[],
  coupon: string | null,
  useCredits: boolean | null,
  titles: Map<string, string>,
): Promise<QuoteView> {
  const flagged: FlaggedLine[] = [];
  let active = [...ids];
  let code = coupon;
  let couponProblem: CartCouponReason | null = null;
  let oxxoMaxMxn: number | null = null;
  // Cada vuelta señala un curso o descarta el cupón, así que no puede pasar de aquí
  for (let turn = 0; turn <= ids.length + 1; turn += 1) {
    if (active.length === 0) {
      return { status: 'ready', quote: null, flagged, blocking: null, couponProblem, oxxoMaxMxn };
    }
    const result = await quoteFn(active, code, useCredits);
    if (result.ok) {
      for (const line of result.quote.lines) titles.set(line.productId, line.title);
      return {
        status: 'ready',
        quote: result.quote,
        flagged,
        blocking: null,
        couponProblem,
        oxxoMaxMxn: result.quote.oxxoMaxMxn,
      };
    }
    if (result.reason === 'unauthorized') return { status: 'unauthorized' };
    if (result.reason === 'device' || result.reason === 'failed') {
      return { status: 'error', reason: result.reason };
    }
    if (!('oxxoMaxMxn' in result)) return { status: 'error', reason: 'failed' };
    const rejected = result;
    oxxoMaxMxn = rejected.oxxoMaxMxn;
    if (rejected.reason === 'coupon_invalid' && code !== null) {
      couponProblem = rejected.couponReason ?? 'not_found';
      code = null;
      continue;
    }
    if (
      FLAGGABLE.includes(rejected.reason) &&
      rejected.productId !== undefined &&
      active.includes(rejected.productId)
    ) {
      flagged.push({ productId: rejected.productId, reason: rejected.reason as FlagReason });
      active = active.filter((id) => id !== rejected.productId);
      continue;
    }
    if (
      rejected.reason === 'cart_overlap' &&
      rejected.productIds &&
      rejected.productIds.length > 1
    ) {
      // De dos cursos que se traslapan se señala el segundo. El primero se queda en el total
      const second = rejected.productIds[1];
      if (second !== undefined && active.includes(second)) {
        flagged.push({ productId: second, reason: 'cart_overlap' });
        active = active.filter((id) => id !== second);
        continue;
      }
    }
    const blocking: Blocking =
      rejected.reason === 'too_many_items'
        ? { kind: 'too_many_items', maxItems: rejected.maxItems ?? null }
        : rejected.reason === 'min_charge'
          ? {
              kind: 'min_charge',
              minChargeMxn: rejected.minChargeMxn ?? null,
              couponCode: code,
              credits: rejected.credits ?? null,
            }
          : { kind: 'invalid' };
    return { status: 'ready', quote: null, flagged, blocking, couponProblem, oxxoMaxMxn };
  }
  return { status: 'error', reason: 'failed' };
}

export interface UseCartQuote {
  view: QuoteView | null;
  /** true mientras se calcula de nuevo. view sigue siendo lo último que se supo */
  refreshing: boolean;
  /** Los títulos que el servidor ha dado en esta visita, por id de producto */
  titles: Map<string, string>;
  reload: () => void;
}

export function useCartQuote(
  quoteFn: QuoteCartFn,
  ids: readonly string[],
  coupon: string | null,
  useCredits: boolean | null,
  enabled: boolean,
): UseCartQuote {
  const [state, setState] = useState<{ key: string; view: QuoteView } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [titles] = useState(() => new Map<string, string>());
  const key = `${ids.join(',')}|${coupon ?? ''}|${String(useCredits)}|${String(attempt)}`;
  const fnRef = useRef(quoteFn);
  useEffect(() => {
    fnRef.current = quoteFn;
  });

  useEffect(() => {
    if (!enabled || ids.length === 0) return;
    let stopped = false;
    void resolveQuote(fnRef.current, ids, coupon, useCredits, titles).then((view) => {
      if (!stopped) setState({ key, view });
    });
    return () => {
      stopped = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key ya resume ids, coupon, useCredits y attempt
  }, [key, enabled]);

  return {
    view: state?.view ?? null,
    refreshing: enabled && ids.length > 0 && state?.key !== key,
    titles,
    reload: () => {
      setAttempt((value) => value + 1);
    },
  };
}
