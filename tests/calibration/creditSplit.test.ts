import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { creditSplit } from '../e2e/pregrado/support/creditMath';

const cents = z.number().int();
const fixture = z
  .object({
    cases: z.array(
      z.object({
        name: z.string(),
        net: z.array(cents),
        available: cents,
        share: z.number(),
        minLine: cents.nullable(),
        minCharge: cents.nullable(),
        use: z.array(cents),
        total: cents,
        limited: z.boolean(),
      }),
    ),
  })
  .parse(
    JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../fixtures/credit-split-cases.json'),
        'utf8',
      ),
    ),
  );

// Los mismos casos que coupon_with_credits_test.sql corre contra credit_split
describe('la cuenta de los créditos', () => {
  it.each(fixture.cases)('$name', ({ net, available, share, minLine, minCharge, ...expected }) => {
    const result = creditSplit({ net, available, share, minLine, minCharge });
    expect(result).toEqual({ use: expected.use, total: expected.total, limited: expected.limited });
  });

  it.each(fixture.cases)(
    'deja 0 o al menos el mínimo, y nunca un renglón negativo. $name',
    ({ net, available, share, minLine, minCharge }) => {
      const { use, total } = creditSplit({ net, available, share, minLine, minCharge });
      const rest = net.reduce((sum, value) => sum + value, 0) - total;
      expect(use.reduce((sum, value) => sum + value, 0)).toBe(total);
      expect(total).toBeLessThanOrEqual(Math.max(0, available));
      if (total > 0) expect(rest === 0 || rest >= (minCharge ?? 1)).toBe(true);
      net.forEach((value, index) => {
        expect(value - (use[index] ?? 0)).toBeGreaterThanOrEqual(0);
      });
    },
  );
});
