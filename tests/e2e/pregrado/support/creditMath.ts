/**
 * La misma cuenta que credit_split en 20270204000001_coupon_with_credits.sql, para la nube simulada. Las dos se prueban con
 * tests/fixtures/credit-split-cases.json, así que si una cambia sola, su prueba falla. La app nunca calcula esto, siempre
 * lo pide al servidor
 */
export interface CreditSplit {
  use: number[];
  total: number;
  limited: boolean;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Todo en centavos. net es lo que queda por pagar de cada renglón, ya con el cupón */
export function creditSplit(input: {
  net: readonly number[];
  available: number;
  share: number;
  minLine: number | null;
  minCharge: number | null;
}): CreditSplit {
  const { net, share } = input;
  const available = Math.max(0, input.available);
  const minLine = Math.max(1, input.minLine ?? 1);
  const minCharge = Math.max(1, input.minCharge ?? 1);
  const netTotal = sum(net);
  const shares = net.map((cents) => Math.floor((cents * share) / 100));
  if (netTotal > 0 && sum(shares) === netTotal && available >= netTotal) {
    return { use: [...net], total: netTotal, limited: false };
  }
  const caps = net.map((cents, index) =>
    Math.max(0, Math.min(shares[index] ?? 0, cents - minLine)),
  );
  const capTotal = sum(caps);
  const total = Math.max(0, Math.min(available, capTotal, netTotal - minCharge));
  const use = caps.map((cap) => (capTotal > 0 ? Math.floor((total * cap) / capTotal) : 0));
  let left = total - sum(use);
  caps.forEach((cap, index) => {
    const extra = Math.min(left, cap - (use[index] ?? 0));
    use[index] = (use[index] ?? 0) + extra;
    left -= extra;
  });
  return { use, total, limited: total < Math.min(available, sum(shares)) };
}
