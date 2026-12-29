// Lo que el carrito dice de lo que lleva. Un renglón del carrito puede ser una clase, una unidad o el curso completo, y
// desde que la clase con candado se compra con el carrito la clase sola es común. Esos textos dicen producto, como el
// aviso de carrito lleno del botón, y no curso. Antes una clase sola leía «Este curso dejó de venderse»
import { describe, expect, it } from 'vitest';
import { cartLaneText } from './cart';
import { commerceLaneText } from './commerce';

const CURSO = /\bcursos?\b/i;

describe('textos del carrito sobre lo que lleva', () => {
  it('no llaman curso a un renglón que puede ser una clase o una unidad', () => {
    const { screen, pay, summary, credits, coupon, result } = cartLaneText;
    // screen.intro queda fuera. Habla de la compra en general, con las palabras que escribió Ricardo en su lámina 8
    const texts: string[] = [
      screen.linesLabel,
      screen.unknownProduct,
      ...Object.values(screen.flags),
      screen.flagsSummary(1),
      screen.flagsSummary(3),
      screen.tooMany(10),
      screen.minCharge('el mínimo'),
      screen.minChargeCredits('el mínimo'),
      screen.invalid,
      coupon.reasons.not_applicable,
      credits.usable('tus créditos', 50),
      credits.before.usable('tus créditos', 50),
      summary.noDiscountChange,
      pay.blocked,
      ...Object.values(pay.failures),
      result.itemsLabel,
      result.paidBody,
      result.paidWaitingAccess,
      // El aviso de una ficha sin pagar sale en el carrito y en la compra de la clase sola
      commerceLaneText.purchase.waitingVoucher.body,
    ];
    for (const text of texts) expect(text).not.toMatch(CURSO);
  });

  it('el tope del carrito se cuenta igual en el botón, en la pantalla y al pagar', () => {
    expect(cartLaneText.add.full(10)).toContain('10 productos');
    expect(cartLaneText.screen.tooMany(10)).toContain('10 productos');
    expect(cartLaneText.pay.failures.too_many_items).toContain('productos');
  });
});
