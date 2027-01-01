// @vitest-environment jsdom
// Cómo ganas créditos. Las cifras son las que se le pasan, que en la app vienen de my_credits. Aquí van distintas a las
// sembradas en la base (10 %, 7 días) para cachar una cifra escrita en el código
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { HowCreditsWork } from './HowCreditsWork';

const text = referralsLaneText.how;
afterEach(cleanup);

describe('HowCreditsWork', () => {
  it('explica los tres pasos con el porcentaje y los días que recibe', () => {
    render(<HowCreditsWork percent={12} availableAfterDays={9} />);
    const card = screen.getByRole('region', { name: text.title });
    const steps = within(card).getAllByRole('listitem');
    expect(steps.map((step) => within(step).getByRole('heading').textContent)).toEqual([
      text.share.title,
      text.buy.title,
      text.arrive.title,
    ]);
    expect(steps[1]).toHaveTextContent('12 %');
    expect(steps[2]).toHaveTextContent('9 días completos');
    // Ninguna otra cifra
    expect(card.textContent.match(/\d+/g)).toEqual(['12', '9']);
  });

  it('con un día va en singular y sin espera no habla de cero días', () => {
    const { rerender } = render(<HowCreditsWork percent={5} availableAfterDays={1} />);
    expect(screen.getByText(/pasa 1 día completo de su compra/)).toBeVisible();
    rerender(<HowCreditsWork percent={5} availableAfterDays={0} />);
    expect(screen.queryByText(/\b0\b/)).toBeNull();
  });
});
