// Ventas, la gráfica de arriba en Administración. El periodo que se elige aquí también mueve Ventas por instructor
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { SALES_RANGES, type SalesRange, type SalesSeries } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { TwoAxisLines } from '@/ui/charts/two-axis-lines';
import { cn } from '@/ui/cn';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import { BoardCard } from './BoardCard';
import { bucketLabel, bucketName, moneyTick, salesChange } from './salesView';

const text = adminBoardText.sales;

export function SalesChartCard({
  range,
  onRange,
  load,
}: {
  range: SalesRange;
  onRange: (range: SalesRange) => void;
  load: (range: SalesRange) => Promise<CourseAdminResult<SalesSeries>>;
}) {
  const { state, reload } = useCourseAdminLoad(() => load(range), range);
  const series = state.status === 'ready' ? state.value : null;
  return (
    <BoardCard
      id="tablero-ventas"
      title={text.title}
      icon="$"
      className="lg:min-h-131"
      {...(series ? changeLine(series) : {})}
      actions={
        <div
          role="group"
          aria-label={text.ranges}
          className="grid w-full grid-cols-4 gap-1 min-[22.5rem]:grid-cols-8 sm:flex sm:w-auto sm:flex-wrap"
        >
          {SALES_RANGES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === range}
              aria-label={`${value}, ${text.rangeNames[value]}`}
              onClick={() => {
                onRange(value);
              }}
              className={cn(
                'min-h-9 rounded-full border text-sm font-bold sm:px-2.5',
                value === range
                  ? 'border-primary-ink bg-primary-ink text-surface'
                  : 'border-primary-ink bg-surface text-primary-ink hover:bg-primary-soft',
              )}
            >
              {value}
            </button>
          ))}
        </div>
      }
    >
      <div className="mt-4 flex flex-1 flex-col">
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reload} />
        ) : series ? (
          <TwoAxisLines
            className="flex-1"
            caption={text.caption(text.rangeNames[range])}
            hint={text.hint}
            empty={text.empty}
            left={{ name: text.income, axis: text.incomeAxis, tick: moneyTick, value: formatMxn }}
            right={{
              name: text.students,
              axis: text.studentsAxis,
              tick: String,
              value: text.studentsValue,
              whole: true,
            }}
            points={series.points.map((point) => ({
              label: bucketLabel(series.bucket, point.start),
              fullLabel: bucketName(series.bucket, point.start),
              left: point.incomeMxn,
              right: point.students,
            }))}
          />
        ) : (
          <LoadingState label={text.loading} />
        )}
      </div>
    </BoardCard>
  );
}

function changeLine(series: SalesSeries): {
  line: string;
  lineTone: 'muted' | 'success' | 'danger';
  lineLabel?: string;
} {
  const change = salesChange(series);
  switch (change.kind) {
    case 'total':
      return { line: text.total(formatMxn(series.totalMxn)), lineTone: 'muted' };
    case 'same':
      return { line: text.same, lineTone: 'muted' };
    case 'fromZero':
      return {
        line: text.fromZero(change.amount),
        lineTone: 'success',
        lineLabel: text.fromZeroLabel(change.amount),
      };
    case 'up':
    case 'down': {
      const up = change.kind === 'up';
      return {
        line: text.change(up ? '↑' : '↓', change.pct, change.amount),
        lineTone: up ? 'success' : 'danger',
        lineLabel: text.changeLabel(up, change.pct, change.amount),
      };
    }
  }
}
