// Ventas, la gráfica de Inicio de Administración, como la de una casa de bolsa. Ocupa una mitad cuadrada en computadora.
// Empieza en lo acumulado del último mes, porque con pocas ventas lo de cada día es un serrucho de ceros. El periodo que
// se elige aquí también mueve Ventas por instructor
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { SALES_RANGES, type SalesRange, type SalesSeries } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelDataText } from '@/i18n/lanes/panelData';
import { PriceLine } from '@/ui/charts/price-line';
import { cn } from '@/ui/cn';
import { SegmentedControl } from '@/ui/components/segmented';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import {
  byWeek,
  moneyTick,
  needsDays,
  salesChange,
  salesDots,
  tooManyDays,
  yearByDay,
  type SalesView,
} from './salesView';

const text = adminBoardText.sales;

/** Medio alumno no existe, así que esa marca va sin número */
const wholeTick = (value: number) => (Number.isInteger(value) ? String(value) : '');

type Load = (range: SalesRange) => Promise<CourseAdminResult<SalesSeries>>;

/** La serie con su periodo, para no ponerle a la anterior el nombre de la que viene en camino */
async function read(load: Load, range: SalesRange) {
  const found = await load(range);
  if (!found.ok) return found;
  let series = found.value;
  if (range === 'YTD' && needsDays(series)) {
    const month = await load('1M');
    if (month.ok) series = yearByDay(series, month.value) ?? series;
  }
  // Los alumnos de cada semana los cuenta la base en la serie de cinco años, que va por semana
  let students = series;
  if (tooManyDays(series)) {
    const long = await load('5A');
    const weekly = byWeek(series, long.ok ? long.value : null);
    // Sin las semanas de la base, Alumnos se queda por día antes que sumar dos veces a la misma persona
    students = weekly.students ?? series;
    series = weekly.money;
  }
  return { ok: true as const, value: { range, series, students } };
}

export function SalesChartCard({
  range,
  onRange,
  load,
  className,
}: {
  range: SalesRange;
  onRange: (range: SalesRange) => void;
  load: Load;
  className?: string;
}) {
  const [view, setView] = useState<SalesView>('running');
  const { state, reload } = useCourseAdminLoad(() => read(load, range), range);
  const shown = state.status === 'ready' ? state.value : null;
  const series = view === 'students' ? shown?.students : shown?.series;
  const bucket = series?.bucket ?? 'day';
  const names: Record<SalesView, string> = {
    running: text.running,
    each: text.per[shown?.series.bucket ?? 'day'],
    students: text.students,
  };
  const rangeName = text.rangeNames[shown?.range ?? range];
  const people = view === 'students';
  const dots = series ? salesDots(series, view) : [];
  const last = dots.at(-1);
  const failure =
    state.status === 'failed' ? <FailureNotice failure={state.failure} onRetry={reload} /> : null;
  return (
    <section
      aria-labelledby="tablero-ventas"
      className={cn(
        // relative contiene la tabla para lector de pantalla, que si no ensancha la página en el teléfono
        'relative flex min-w-0 flex-col gap-3 overflow-clip rounded-lg border border-line bg-surface p-4 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="tablero-ventas" className="m-0 text-xl font-bold text-fg">
          {text.title}
        </h2>
        <SegmentedControl
          label={text.views}
          value={view}
          onChange={setView}
          options={(['running', 'each', 'students'] as const).map((value) => ({
            value,
            label: names[value],
          }))}
          className="flex-nowrap"
          itemClassName="px-2.5 whitespace-nowrap pointer-coarse:min-h-touch"
        />
      </div>
      <PriceLine
        className="flex-1"
        title={text.heading(names[view], rangeName)}
        points={dots}
        range={range}
        ranges={SALES_RANGES}
        onRange={onRange}
        value={people ? text.studentsValue : formatMxn}
        tick={people ? wholeTick : moneyTick}
        {...(series && last
          ? {
              rest: {
                title: rangeName,
                // Los alumnos de cada punto no se suman, porque uno puede comprar en varios. Si la base no cuenta a los
                // distintos de todo el periodo, va el último punto con su fecha
                value: people
                  ? text.studentsValue(series.totalStudents ?? last.value)
                  : formatMxn(series.totalMxn),
                note: !people ? (
                  <Comparison series={series} />
                ) : series.totalStudents === undefined ? (
                  last.fullLabel
                ) : null,
              },
            }
          : {})}
        caption={text.caption(names[view], rangeName)}
        // La falla va en el lugar de la gráfica, para que no quede un hueco abajo
        empty={series ? text.empty : (failure ?? text.loading)}
        busy={state.status === 'loading' || (shown !== null && shown.range !== range)}
      />
      {series && dots.length > 0 ? (
        <p className="m-0 text-sm text-fg-muted">
          {[
            people ? text.buyers : text.income,
            dots.length === 1 ? text.single : text.point[bucket],
            people || series.totalSales === undefined
              ? null
              : panelDataText.sales.total(series.totalSales),
          ]
            .filter((item) => item !== null)
            .join(' ')}
        </p>
      ) : null}
    </section>
  );
}

/** Cuánto cambió contra el periodo anterior. Sin anterior, o sin ventas en los dos, no hay nada que comparar */
function Comparison({ series }: { series: SalesSeries }) {
  const change = salesChange(series);
  if (change.kind === 'total') return null;
  if (change.kind === 'same' || change.kind === 'fromZero') {
    return <p className="m-0 text-fg-muted">{text[change.kind]}</p>;
  }
  const up = change.kind === 'up';
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <p
      className={cn(
        'm-0 flex items-start gap-1 font-semibold',
        up ? 'text-success' : 'text-danger',
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {(up ? text.more : text.less)(change.pct, change.amount)}
    </p>
  );
}
