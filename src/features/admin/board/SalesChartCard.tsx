// Ventas, la gráfica de Inicio de Administración, como la de una casa de bolsa. Ocupa una mitad cuadrada en computadora.
// Empieza en lo acumulado del último mes, porque con pocas ventas lo de cada día es un serrucho de ceros. El periodo que
// se elige aquí también mueve Ventas por instructor
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { SALES_RANGES, type SalesRange, type SalesSeries } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { PriceLine } from '@/ui/charts/price-line';
import { cn } from '@/ui/cn';
import { SegmentedControl } from '@/ui/components/segmented';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import {
  moneyTick,
  needsDays,
  salesChange,
  salesDots,
  yearByDay,
  type SalesView,
} from './salesView';

const text = adminBoardText.sales;

/*
 * PriceLine compara el último punto con el primero, que aquí repetía el total o contradecía la comparación contra el periodo
 * anterior. Mientras no tenga una propiedad para eso, su cambio no se pinta, su encabezado sale solo al recorrer un punto
 * (que es cuando agrega la fecha, el segundo span) y en reposo va el de esta tarjeta, con las mismas medidas para que la
 * gráfica no brinque. AdminHomeSection.test.tsx avisa si cambia por dentro
 */
const REST_ONLY = 'group-has-[section>div:first-child>p>span+span]/sales:hidden';
const POINT_ONLY = [
  '[&>div:first-child]:hidden group-has-[section>div:first-child>p>span+span]/sales:[&>div:first-child]:flex',
  '[&>div:first-child>p>span:first-child]:hidden [&>div:first-child>p:last-child]:min-h-5 max-[26rem]:[&>div:first-child>p:last-child]:min-h-10',
];
/** En el teléfono los ocho periodos van en dos renglones de cuatro, todos a la vista */
const ALL_RANGES =
  'max-sm:[&>fieldset]:grid max-sm:[&>fieldset]:grid-cols-4 max-sm:[&>fieldset]:rounded-2xl';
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
  return { ok: true as const, value: { range, series } };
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
  const series = shown?.series;
  const bucket = series?.bucket ?? 'day';
  const names: Record<SalesView, string> = {
    running: text.running,
    each: text.per[bucket],
    students: text.students,
  };
  const rangeName = text.rangeNames[shown?.range ?? range];
  const people = view === 'students';
  const dots = series ? salesDots(series, view) : [];
  const last = dots.at(-1);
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
      {state.status === 'failed' ? (
        <FailureNotice failure={state.failure} onRetry={reload} />
      ) : null}
      <div className="group/sales flex min-w-0 flex-1 flex-col">
        <div className={cn('flex flex-col gap-0.5 pb-3', REST_ONLY)}>
          <p className="m-0 text-base font-semibold text-fg-muted">{rangeName}</p>
          {series && last ? (
            <>
              <p className="m-0 text-4xl font-extrabold tracking-tight text-fg tabular-nums">
                {people ? text.studentsValue(last.value) : formatMxn(series.totalMxn)}
              </p>
              {/* Los alumnos de cada punto no se suman, porque uno puede comprar en varios. Va el último, con su fecha */}
              <div className="min-h-5 text-sm max-[26rem]:min-h-10">
                {people ? (
                  <p className="m-0 text-fg-muted">{last.fullLabel}</p>
                ) : (
                  <Comparison series={series} />
                )}
              </div>
            </>
          ) : null}
        </div>
        <PriceLine
          className={cn('flex-1', POINT_ONLY, ALL_RANGES)}
          title={text.heading(names[view], rangeName)}
          points={dots}
          range={range}
          ranges={SALES_RANGES}
          onRange={onRange}
          value={people ? text.studentsValue : formatMxn}
          tick={people ? wholeTick : moneyTick}
          {...(view === 'running' ? { baseline: 0 } : {})}
          caption={text.caption(names[view], rangeName)}
          empty={series ? text.empty : state.status === 'loading' ? text.loading : ''}
          busy={state.status === 'loading' || (shown !== null && shown.range !== range)}
        />
      </div>
      {series && dots.length > 0 ? (
        <p className="m-0 text-sm text-fg-muted">
          {`${people ? text.buyers : text.income} ${dots.length === 1 ? text.single : text.point[bucket]}`}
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
