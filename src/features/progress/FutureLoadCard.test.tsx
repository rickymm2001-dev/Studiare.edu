// @vitest-environment jsdom
// La carga futura en líneas para pregrado y en barras para el ENARM, con los mismos números
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/es-MX';
import { FutureLoadCard } from './FutureLoadCard';
import type { FutureLoad } from './futureLoad';
import { loadSummary, studentLoadSummary } from './loadFormat';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

const text = t.progress.futureLoad;
const days = Array.from({ length: 30 }, (_, index) => ({
  day: new Date(Date.UTC(2027, 0, 15 + index)).toISOString().slice(0, 10),
  reviews: index % 5,
  newCards: 1,
}));
const load: FutureLoad = {
  horizon: 30,
  days,
  weeks: [],
  totalReviews: 60,
  totalNew: 30,
  averageReviews: 2,
  peak: days[4] ?? null,
  cardCount: 90,
};
const show = (chart?: 'bars' | 'lines') =>
  render(
    <MemoryRouter>
      <FutureLoadCard load={load} horizon={30} onHorizon={vi.fn()} {...(chart ? { chart } : {})} />
    </MemoryRouter>,
  );

describe('FutureLoadCard', () => {
  it('en líneas trae una por repasos y otra por nuevas, con su tabla por día', () => {
    show('lines');
    const table = screen.getByRole('table', { name: studentLoadSummary(load).chartLabel });
    expect(within(table).getByRole('columnheader', { name: text.reviews })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: text.fresh })).toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(load.days.length + 1);
  });

  it('un promedio menor a uno no se lee como cero, ni a la vista ni en el lector de pantalla', () => {
    expect(studentLoadSummary({ ...load, averageReviews: 0.4 }).average).toBe('Menos de 1');
    expect(studentLoadSummary({ ...load, averageReviews: 0.4 }).chartLabel).toContain('menos de 1');
    expect(studentLoadSummary({ ...load, averageReviews: 0 }).average).toBe('0');
    expect(studentLoadSummary({ ...load, averageReviews: 2.34 }).average).toBe('2.3');
    expect(studentLoadSummary({ ...load, averageReviews: 23.4 }).average).toBe('23');
  });

  it('si nadie pide líneas conserva las barras', () => {
    show();
    expect(screen.getByRole('img', { name: loadSummary(load).chartLabel })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: loadSummary(load).chartLabel })).toBeNull();
  });
});
