// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SALES_RANGES } from '@/data/admin/sales/types';
import { spanTicks } from './axisTicks';
import { PriceLine, type PricePoint } from './price-line';
import { PRICE_RANGES } from './priceRanges';
import { SeriesLines, type SeriesPoint } from './series-lines';

const day = (n: number, values: (number | null)[]): SeriesPoint => ({
  label: String(n),
  fullLabel: `${String(n)} de enero`,
  values,
});

describe('SeriesLines', () => {
  const props = {
    caption: 'Clases por día',
    value: (n: number) => `${String(n)} clases`,
    empty: 'Todavía no hay actividad.',
  };

  it('con dos líneas hay leyenda, tabla y trazos distintos además del color', () => {
    const { container } = render(
      <SeriesLines
        {...props}
        names={['Esta semana', 'La pasada']}
        points={[day(1, [2, 1]), day(2, [4, 3])]}
      />,
    );
    expect(container.querySelectorAll('ul li')).toHaveLength(2);
    const table = screen.getByRole('table', { name: 'Clases por día' });
    expect(within(table).getByRole('columnheader', { name: 'La pasada' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: '2 de enero 4 clases 3 clases' })).toBeVisible();
    const [first, second] = container.querySelectorAll('svg[role="img"] path[fill="none"]');
    expect(first).not.toHaveAttribute('stroke-dasharray');
    expect(second).toHaveAttribute('stroke-dasharray');
  });

  it('las flechas, Inicio, Fin y Escape recorren los puntos y se anuncian', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SeriesLines
        {...props}
        names={['Vistas']}
        points={[day(1, [2]), day(2, [4]), day(3, [6])]}
      />,
    );
    const live = container.querySelector('[aria-live="polite"]');
    await user.tab();
    expect(screen.getByRole('img', { name: 'Clases por día' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(live).toHaveTextContent('1 de enero. Vistas, 2 clases');
    await user.keyboard('{End}');
    expect(live).toHaveTextContent('3 de enero. Vistas, 6 clases');
    await user.keyboard('{ArrowLeft}');
    expect(live).toHaveTextContent('2 de enero');
    await user.keyboard('{Escape}');
    expect(live).toBeEmptyDOMElement();
    // Con una sola línea no hace falta leyenda
    expect(container.querySelector('ul')).toBeNull();
  });

  it('un hueco parte la línea y dice que no hay dato', () => {
    const { container } = render(
      <SeriesLines
        {...props}
        names={['Vistas']}
        points={[day(1, [2]), day(2, [null]), day(3, [6]), day(4, [7])]}
      />,
    );
    const d = container.querySelector('path[fill="none"]')?.getAttribute('d') ?? '';
    expect(d.match(/M/g)).toHaveLength(2);
    expect(screen.getByRole('cell', { name: 'Sin dato' })).toBeInTheDocument();
  });

  it('sin ningún dato lo dice y no pinta ejes', () => {
    render(<SeriesLines {...props} names={['Vistas']} points={[day(1, [null])]} />);
    expect(screen.getByText('Todavía no hay actividad.')).toBeVisible();
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('PriceLine', () => {
  const point = (n: number, value: number): PricePoint => ({
    label: String(n),
    fullLabel: `${String(n)} de enero`,
    value,
  });
  const props = {
    title: 'Ventas',
    caption: 'Ventas acumuladas',
    value: (n: number) => `$${String(n)}`,
    empty: 'No hay ventas en este periodo.',
    range: '1M' as const,
    onRange: vi.fn(),
  };

  it('los periodos son los que pide la gráfica de ventas, en su orden y con nombre completo', async () => {
    expect(PRICE_RANGES).toEqual(SALES_RANGES);
    const user = userEvent.setup();
    const onRange = vi.fn();
    render(<PriceLine {...props} onRange={onRange} points={[point(1, 10), point(2, 15)]} />);
    const group = screen.getByRole('group', { name: 'Periodo de la gráfica' });
    expect(within(group).getAllByRole('radio')).toHaveLength(8);
    const current = within(group).getByRole('radio', { name: '1M, último mes' });
    expect(current).toBeChecked();
    current.focus();
    await user.keyboard('{ArrowRight}');
    expect(onRange).toHaveBeenCalledWith('6M');
    await user.click(within(group).getByRole('radio', { name: 'YTD, desde el 1 de enero' }));
    expect(onRange).toHaveBeenLastCalledWith('YTD');
  });

  it('en lo angosto los ocho periodos van en dos renglones de cuatro, a 44 px y sin nada que recorrer de lado', () => {
    // jsdom no mide, así que se fija el acomodo. A 320 px dentro de una tarjeta quedan unos 248, que son cuatro de 58
    render(<PriceLine {...props} points={[point(1, 10), point(2, 15)]} />);
    const group = screen.getByRole('group', { name: 'Periodo de la gráfica' });
    expect(group).toHaveClass('grid', 'grid-cols-4', '@sm:flex');
    expect(group.className).not.toMatch(/overflow|scrollbar/);
    // Lo que decide es el ancho de la gráfica, y su contenido no puede ensanchar la página
    expect(group.parentElement).toHaveClass('@container');
    const cells = within(group)
      .getAllByRole('radio')
      .map((radio) => radio.closest('label'));
    expect(cells).toHaveLength(8);
    for (const cell of cells) {
      expect(cell).toHaveClass('min-h-touch', 'min-w-0');
      expect(cell).not.toHaveClass('min-w-touch');
    }
  });

  it('las etiquetas de día con hora van más separadas, para que las dos últimas no se encimen', () => {
    const gaps = (label: string) => {
      const points = Array.from({ length: 120 }, (_, i) => ({ ...point(i, i), label }));
      const { container, unmount } = render(<PriceLine {...props} points={points} />);
      const xs = [...container.querySelectorAll('svg text')]
        .filter((item) => item.textContent === label)
        .map((item) => Number(item.getAttribute('x')));
      unmount();
      expect(xs.length).toBeGreaterThan(2);
      return xs.slice(1).map((x, i) => x - (xs[i] ?? 0));
    };
    // dom 14:00 mide 57 px en Inter a 11 px. La última termina en la orilla y la anterior va centrada
    expect(Math.min(...gaps('dom 14:00'))).toBeGreaterThan(57 * 1.5);
    // Las cortas siguen igual de juntas que antes
    expect(Math.min(...gaps('16 dic'))).toBeLessThan(70);
  });

  it('una etiqueta junto a la orilla izquierda se recorre para que no se corte', () => {
    const points = Array.from({ length: 120 }, (_, i) => ({ ...point(i, i), label: 'lun 02:00' }));
    const { container } = render(<PriceLine {...props} points={points} />);
    const centered = [...container.querySelectorAll('svg text[text-anchor="middle"]')];
    expect(centered.length).toBeGreaterThan(1);
    // lun 02:00 mide unos 52 px. Centrada, su mitad tiene que caber a la izquierda de su punto
    for (const item of centered) expect(Number(item.getAttribute('x'))).toBeGreaterThan(26);
  });

  it('mientras carga sin nada que mostrar, el aviso se lee completo y no atenuado', () => {
    const { rerender } = render(
      <PriceLine {...props} points={[]} empty="Cargando las ventas…" busy />,
    );
    expect(screen.getByText('Cargando las ventas…').closest('.opacity-50')).toBeNull();
    // Con la gráfica anterior puesta, esa sí se atenúa
    rerender(<PriceLine {...props} points={[point(1, 10), point(2, 12)]} busy />);
    expect(screen.getByRole('img').closest('.opacity-50')).not.toBeNull();
  });

  it('un año por día se recorre de varios en varios, y la tabla solo lleva los días en que cambia', async () => {
    const user = userEvent.setup();
    // Solo hay dos días con ventas
    const points = Array.from({ length: 366 }, (_, i) =>
      point(i + 1, i < 100 ? 0 : i < 300 ? 5 : 9),
    );
    const { container } = render(<PriceLine {...props} points={points} />);
    const live = container.querySelector('[aria-live="polite"]');
    screen.getByRole('img', { name: 'Ventas acumuladas' }).focus();
    await user.keyboard('{PageDown}');
    expect(live).toHaveTextContent('37 de enero');
    await user.keyboard('{PageDown}{PageDown}{PageUp}');
    expect(live).toHaveTextContent('74 de enero');
    await user.keyboard('{End}{PageDown}');
    expect(live).toHaveTextContent('366 de enero');
    await user.keyboard('{Home}{PageUp}');
    expect(live).toHaveTextContent('1 de enero');
    const table = screen.getByRole('table', { name: /^Ventas acumuladas\. Solo salen/ });
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['1 de enero', '101 de enero', '301 de enero', '366 de enero']);
  });

  it('arriba va el último valor y su cambio, y con el teclado los de cada punto', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PriceLine {...props} points={[point(1, 10), point(2, 8), point(3, 15)]} />,
    );
    const headline = container.querySelector('.text-4xl');
    expect(headline).toHaveTextContent('$15');
    expect(screen.getByText(/^Subió \$5/)).toHaveTextContent('50');
    screen.getByRole('img', { name: 'Ventas acumuladas' }).focus();
    await user.keyboard('{End}{ArrowLeft}');
    expect(headline).toHaveTextContent('$8');
    expect(screen.getByText(/^Bajó \$2/)).toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('2 de enero. $8');
    await user.keyboard('{Escape}');
    expect(headline).toHaveTextContent('$15');
  });

  it('con una cifra de reposo, un punto lleva su valor y su fecha sin decir cuánto cambió', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PriceLine
        {...props}
        rest={{ title: 'Último mes', value: '$33', note: 'Más que el mes anterior' }}
        points={[point(1, 10), point(2, 8), point(3, 15)]}
      />,
    );
    const headline = container.querySelector('.text-4xl');
    expect(screen.getByRole('heading', { name: 'Último mes' })).toBeVisible();
    expect(headline).toHaveTextContent('$33');
    expect(screen.getByText('Más que el mes anterior')).toBeVisible();
    expect(screen.queryByText(/^(Subió|Bajó)/)).toBeNull();
    screen.getByRole('img', { name: 'Ventas acumuladas' }).focus();
    await user.keyboard('{End}{ArrowLeft}');
    expect(screen.getByRole('heading', { name: 'Ventas' })).toBeVisible();
    expect(headline).toHaveTextContent('$8');
    expect(screen.getByText('2 de enero', { selector: 'span' })).toBeVisible();
    expect(screen.queryByText('Más que el mes anterior')).toBeNull();
    expect(screen.queryByText(/^(Subió|Bajó)/)).toBeNull();
    await user.keyboard('{Escape}');
    expect(headline).toHaveTextContent('$33');
  });

  it('desde cero no inventa un porcentaje', () => {
    render(<PriceLine {...props} baseline={0} points={[point(1, 10), point(2, 15)]} />);
    expect(screen.getByText('Subió $15 en el periodo')).toBeInTheDocument();
  });

  it('el área bajo la línea solo se rellena si el eje parte de cero', () => {
    const { rerender } = render(<PriceLine {...props} points={[point(1, 0), point(2, 15)]} />);
    const paths = () =>
      screen.getByRole('img', { name: 'Ventas acumuladas' }).querySelectorAll('path');
    expect(paths()).toHaveLength(2);
    rerender(<PriceLine {...props} points={[point(1, 102), point(2, 148)]} />);
    expect(paths()).toHaveLength(1);
  });

  it('con un dato pinta un punto sin línea, y sin datos lo dice', () => {
    const { container, rerender } = render(<PriceLine {...props} points={[point(1, 10)]} />);
    const svg = screen.getByRole('img', { name: 'Ventas acumuladas' });
    expect(svg.querySelectorAll('circle')).toHaveLength(1);
    expect(svg.querySelectorAll('path')).toHaveLength(0);
    expect(screen.getByText('Sin cambio en el periodo')).toBeVisible();
    rerender(<PriceLine {...props} points={[]} />);
    expect(screen.getByText('No hay ventas en este periodo.')).toBeVisible();
    expect(container.querySelector('.text-4xl')).toBeNull();
    // Los periodos siguen ahí para salir de uno vacío
    expect(screen.getAllByRole('radio')).toHaveLength(8);
  });

  it('las marcas cubren los datos con pasos redondos y no bajan de cero sin motivo', () => {
    expect(spanTicks(102, 148, 3)).toEqual([100, 120, 140, 160]);
    expect(spanTicks(0, 0, 3)[0]).toBe(0);
    const flat = spanTicks(50, 50, 3);
    expect(flat[0]).toBeLessThan(50);
    expect(flat.at(-1)).toBeGreaterThan(50);
    expect(spanTicks(-5, 5, 2)[0]).toBeLessThanOrEqual(-5);
  });
});
