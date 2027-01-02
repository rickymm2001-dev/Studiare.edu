// @vitest-environment jsdom
// El heatmap pinta cada día con la escala de cinco pasos de la paleta (D-128), del token heatmap-0
// para el día sin actividad al heatmap-4 para el más activo, y la leyenda enseña los cinco pasos
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { buildSnapshot, type Snapshot } from '../snapshot';
import { HeatmapWidget } from './HeatmapWidget';

const day = (cards: number) => ({ cards, questions: 0, focusMinutes: 0, xp: 0 });

// Un alumno sin eventos con la actividad que lee el heatmap. El máximo es 40, así 40, 30, 20 y 1
// caen en los pasos 4, 3, 2 y 1
const user = makeUser();
const snapshot: Snapshot = {
  ...buildSnapshot({ events: [], user, settings: user.settings, now: new Date() }),
  today: '2026-10-14',
  activity: {
    '2026-10-14': day(40),
    '2026-10-13': day(30),
    '2026-10-12': day(20),
    '2026-10-11': day(1),
  },
};

const metric = t.widgets.heatmap.metrics.cards.toLowerCase();

describe('heatmap de estudio', () => {
  it('cada día usa el paso de la escala heatmap-0 a heatmap-4 que le toca', () => {
    const { container } = render(
      <HeatmapWidget
        snapshot={snapshot}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
      />,
    );
    const cellOf = (date: string, value: number, name = metric) =>
      container.querySelector(`[title="${t.widgets.heatmap.cell(date, value, name)}"]`);

    expect(cellOf('2026-10-14', 40)).toHaveClass('bg-heatmap-4');
    expect(cellOf('2026-10-13', 30)).toHaveClass('bg-heatmap-3');
    expect(cellOf('2026-10-12', 20)).toHaveClass('bg-heatmap-2');
    expect(cellOf('2026-10-11', 1, t.widgets.heatmap.metricsOne.cards)).toHaveClass('bg-heatmap-1');
    expect(cellOf('2026-10-10', 0)).toHaveClass('bg-heatmap-0');
    // Ya no quedan las transparencias del color de acción de antes
    expect(container.innerHTML).not.toMatch(/bg-indicator|bg-muted/);
  });

  it('la leyenda de Menos a Más enseña los cinco pasos en orden', () => {
    const { getByText } = render(
      <HeatmapWidget
        snapshot={snapshot}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
      />,
    );
    const legend = getByText(t.widgets.heatmap.less).parentElement;
    const swatches = [...(legend?.querySelectorAll('span.size-3') ?? [])].map((swatch) =>
      [...swatch.classList].find((name) => name.startsWith('bg-')),
    );
    expect(swatches).toEqual([
      'bg-heatmap-0',
      'bg-heatmap-1',
      'bg-heatmap-2',
      'bg-heatmap-3',
      'bg-heatmap-4',
    ]);
  });
});

describe('clases y cuestionarios en pregrado', () => {
  const today = { ...snapshot, today: '2026-10-14', activity: {} };

  it('un día con clase o cuestionario cuenta como actividad y se pinta', () => {
    const { container } = render(
      <HeatmapWidget
        snapshot={today}
        settings={{ range: 180, metric: 'cards' }}
        since="2026-10-05"
        studyDays={{
          '2026-10-13': { lesson: true, quiz: false },
          '2026-10-14': { lesson: false, quiz: true },
        }}
      />,
    );
    // Diez días desde que abrió su cuenta, no los 180 del calendario
    expect(screen.getByText(t.widgets.heatmap.summary(2, 10, 0, metric))).toBeInTheDocument();
    const cell = container.querySelector(
      `[title="${t.widgets.heatmap.cell('2026-10-13', 0, metric)}"]`,
    ) as HTMLElement;
    expect(cell).toHaveClass('bg-heatmap-1');
    fireEvent.click(cell);
    expect(screen.getByRole('status')).toHaveTextContent(t.widgets.heatmap.lesson);
    expect(screen.getByRole('status')).not.toHaveTextContent(t.widgets.heatmap.quiz);
  });
});

describe('una sola tarjeta', () => {
  it('se dice en singular en el resumen y en el día', () => {
    const { container } = render(
      <HeatmapWidget
        snapshot={{ ...snapshot, activity: { '2026-10-14': day(1) } }}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-10-01"
      />,
    );
    expect(container.textContent).toContain('1 tarjeta en total');
    expect(container.querySelector('[title="2026-10-14, 1 tarjeta"]')).not.toBeNull();
    expect(container.querySelector('[title="2026-10-13, 0 tarjetas"]')).not.toBeNull();
  });
});

describe('calendario sin actividad', () => {
  it.runIf(isPregradoBuild())('dice que todavía no hay, sin contar 0 de 1 día', () => {
    expect(t.widgets.heatmap.summary(0, 1, 0, metric)).toBe('Todavía no hay actividad.');
    expect(t.widgets.heatmap.summary(1, 1, 12, metric)).toContain('1 de 1 día con actividad');
  });
});

describe('detalle de un día', () => {
  it('tocar un día dice sus cifras debajo y tocarlo otra vez lo quita', () => {
    const { container } = render(
      <HeatmapWidget
        snapshot={{
          ...snapshot,
          activity: {
            ...snapshot.activity,
            '2026-10-13': { ...day(30), questions: 12, focusMinutes: 45 },
          },
        }}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
      />,
    );
    const cell = container.querySelector(
      `[title="${t.widgets.heatmap.cell('2026-10-13', 30, metric)}"]`,
    ) as HTMLElement;
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(cell);
    expect(screen.getByRole('status').textContent).toBe(
      t.widgets.heatmap.detail('martes, 13 de octubre', 30, 12, 45),
    );
    fireEvent.click(cell);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('el día elegido se marca con el color de indicador, que pasa 3 a 1 también en oscuro', () => {
    const { container } = render(
      <HeatmapWidget
        snapshot={snapshot}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
      />,
    );
    const cell = container.querySelector(
      `[title="${t.widgets.heatmap.cell('2026-10-13', 30, metric)}"]`,
    ) as HTMLElement;
    fireEvent.click(cell);
    expect(cell).toHaveClass('ring-indicator');
    expect(container.innerHTML).not.toMatch(/ring-primary/);
  });

  it('pone el enlace que le pasan justo después del resumen, para llegar al detalle con teclado', () => {
    render(
      <HeatmapWidget
        snapshot={snapshot}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
        detailLink={<a href="/calendario">{t.calendar.heatmapLink}</a>}
      />,
    );
    const link = screen.getByRole('link', { name: t.calendar.heatmapLink });
    // Va dentro del mismo párrafo del resumen, así el lector lo lee junto
    expect(link.parentElement?.textContent).toMatch(/días con actividad/);
    expect(link.closest('[aria-hidden]')).toBeNull();
  });

  it('al empezar un mes su nombre se recarga a la derecha, para que el calendario no se desborde', () => {
    const at = (today: string) =>
      render(
        <HeatmapWidget
          snapshot={{ ...snapshot, today, activity: {} }}
          settings={{ range: 90, metric: 'cards' }}
          since="2026-07-01"
          fluid
        />,
      );
    // El viernes 1 de enero el mes lleva una sola columna, más angosta que la palabra
    const first = at('2027-01-01');
    expect(screen.getByText('ene')).toHaveClass('self-end');
    expect(screen.getByText('dic')).not.toHaveClass('self-end');
    first.unmount();
    // Desde el lunes 4 ya son dos columnas y el nombre vuelve a su lugar
    at('2027-01-04');
    expect(screen.getByText('ene')).not.toHaveClass('self-end');
  });

  it('sin enlace el resumen queda como estaba', () => {
    render(
      <HeatmapWidget
        snapshot={snapshot}
        settings={{ range: 90, metric: 'cards' }}
        since="2026-07-01"
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});
