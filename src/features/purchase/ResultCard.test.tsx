// @vitest-environment jsdom
// La tarjeta común del resultado de un pago. El sello de cada estado, los pasos de un pago en espera y que el título viva
// en la región que el lector de pantalla anuncia. Los montos son de prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { PendingSteps, ResultCard, ResultItem, ResultItems, type ResultTone } from './ResultCard';

afterEach(cleanup);

const text = commerceLaneText.result;
const seal = () => document.querySelector('[data-result-seal]')?.getAttribute('data-result-seal');

describe('la tarjeta del resultado', () => {
  it('cada estado lleva su sello, y cargando no lleva ninguno', () => {
    const tones: ResultTone[] = ['paid', 'waiting', 'closed', 'notice'];
    for (const tone of tones) {
      const view = render(<ResultCard tone={tone} title="Título" />);
      expect(seal()).toBe(tone);
      view.unmount();
    }
    render(<ResultCard tone="loading" title="Título" />);
    expect(seal()).toBeUndefined();
  });

  it('el título y su explicación se anuncian juntos', () => {
    render(
      <ResultCard tone="paid" title="Quedó tu pago" message={<p>Ya puedes entrar</p>}>
        <p>Lo comprado</p>
      </ResultCard>,
    );
    const live = screen.getByRole('status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(within(live).getByRole('heading', { level: 1, name: 'Quedó tu pago' })).toBeVisible();
    expect(live).toHaveTextContent('Ya puedes entrar');
    expect(live).not.toHaveTextContent('Lo comprado');
  });

  it('un pago en espera enseña tres pasos y marca el del alumno', () => {
    render(<PendingSteps first={text.steps.slip} />);
    const steps = within(screen.getByRole('list', { name: text.steps.label })).getAllByRole(
      'listitem',
    );
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(steps[0]).toHaveTextContent(text.steps.slip);
    expect(steps[1]).toHaveTextContent(text.steps.arrives);
    expect(steps[1]).not.toHaveAttribute('aria-current');
    expect(steps[2]).toHaveTextContent(text.steps.access);
  });

  it('lo comprado sale con su monto solo si se le da', () => {
    render(
      <ResultItems label="Lo que compraste" footer={<p>Total</p>}>
        <ResultItem title="Con monto" amount="2 MXN" />
        <ResultItem title="Sin monto" />
      </ResultItems>,
    );
    const list = screen.getByRole('region', { name: 'Lo que compraste' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Con monto2 MXN', 'Sin monto']);
    expect(list).toHaveTextContent('Total');
  });
});
