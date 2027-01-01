// Las semanas de la actividad como puntos de la gráfica. Función pura, sin React
import { panelHomeText } from '@/i18n/lanes/panelHome';
import type { SeriesPoint } from '@/ui/charts/series-lines';
import type { WeeklyActivity } from './homeData';

const text = panelHomeText.instructor.activity;
export type Measure = 'active' | 'orders';

const DAY_MS = 86_400_000;
const short = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const long = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Los puntos de la gráfica. La última semana todavía no termina, y se dice */
export function activityPoints(weeks: WeeklyActivity['weeks'], measure: Measure): SeriesPoint[] {
  return weeks.map((week, index) => {
    const start = new Date(`${week.weekStart}T00:00:00Z`);
    const name = text.week(long.format(start), long.format(new Date(start.getTime() + 6 * DAY_MS)));
    return {
      label: short.format(start),
      fullLabel: index === weeks.length - 1 ? text.current(name) : name,
      values: [week[measure]],
    };
  });
}
