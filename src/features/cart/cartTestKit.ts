// Ayudas de las pruebas del carrito. Ids y cotizaciones inventados. Los montos son de prueba, no de ningún producto
import type { CartQuote, QuoteLine, QuoteResult } from '@/data/commerce/cartCheckout';

export const A = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
export const B = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e52';
export const C = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e53';
export const CHECKOUT = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

export const TITLES: Record<string, string> = {
  [A]: 'Anatomía del tórax',
  [B]: 'Fisiología renal',
  [C]: 'Bioquímica general',
};

export function line(productId: string, listMxn: number, discountMxn = 0): QuoteLine {
  return {
    productId,
    title: TITLES[productId] ?? 'Curso',
    kind: 'block',
    listMxn,
    discountMxn,
    chargedMxn: listMxn - discountMxn,
  };
}

/** Una cotización aceptada. Los totales los arma la prueba, como si los diera el servidor */
export function accepted(
  lines: QuoteLine[],
  options: {
    code?: string | null;
    oxxoMaxMxn?: number | null;
    credits?: CartQuote['credits'];
    creditsMxn?: number;
  } = {},
): QuoteResult {
  const listMxn = lines.reduce((sum, item) => sum + item.listMxn, 0);
  const discountMxn = lines.reduce((sum, item) => sum + item.discountMxn, 0);
  const creditsMxn = options.creditsMxn ?? 0;
  const quote: CartQuote = {
    lines,
    listMxn,
    discountMxn,
    chargedMxn: listMxn - discountMxn - creditsMxn,
    amountCents: Math.round((listMxn - discountMxn - creditsMxn) * 100),
    couponCode: options.code ?? null,
    creditsMxn,
    credits: options.credits ?? null,
    oxxoMaxMxn: options.oxxoMaxMxn ?? null,
  };
  return { ok: true, quote };
}

export const rejected = (
  reason: Extract<QuoteResult, { ok: false; oxxoMaxMxn: number | null }>['reason'],
  extra: Record<string, unknown> = {},
): QuoteResult => ({ ok: false, reason, oxxoMaxMxn: null, ...extra });
