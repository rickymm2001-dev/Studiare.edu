// Ventas por instructor, del mismo periodo que la gráfica, con lo que se queda la plataforma y lo que cobra cada quien
import { useId, useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { InstructorSales, RoyaltyAmount, SalesRange } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { WIDE_TABLE_QUERY } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import { percentText } from './salesView';

const text = adminBoardText.byInstructor;

/** Las seis columnas piden 35 rem con ventas chicas. Lo demás es para que también quepan las de seis cifras */
const MIN_REM = 40;

const nameOf = (row: InstructorSales) =>
  row.instructorId === null ? text.noInstructor : (row.name ?? text.noName);

const COLUMNS: readonly DataColumn<InstructorSales>[] = [
  { id: 'instructor', header: text.columns.instructor, title: true, cell: nameOf },
  {
    id: 'students',
    header: text.columns.students,
    align: 'right',
    className: 'tabular-nums',
    cell: (row) => row.students,
  },
  {
    id: 'promoter',
    header: text.columns.promoter,
    align: 'right',
    className: 'tabular-nums',
    cell: (row) => percentText(row.promoterPct),
  },
  {
    id: 'refunds',
    header: text.columns.refunds,
    align: 'right',
    className: 'tabular-nums',
    cell: (row) => percentText(row.refundPct),
  },
  {
    id: 'royalty',
    header: text.columns.royalty,
    align: 'right',
    className: 'tabular-nums',
    cell: (row) => formatMxn(row.royaltyMxn),
  },
  {
    id: 'balance',
    header: text.columns.balance,
    align: 'right',
    className: 'tabular-nums',
    cell: (row) => (
      <span className={cn('font-semibold', row.balanceMxn < 0 ? 'text-danger' : 'text-fg')}>
        {formatMxn(row.balanceMxn)}
      </span>
    ),
  },
];

/** Lo leído con su periodo, para no ponerle a lo anterior el nombre de lo que viene en camino */
async function tagged<T>(range: SalesRange, reading: Promise<CourseAdminResult<T>>) {
  const found = await reading;
  return found.ok ? { ok: true as const, value: { range, data: found.value } } : found;
}

export function InstructorSalesCard({
  range,
  load,
  loadSplit,
}: {
  range: SalesRange;
  load: (range: SalesRange) => Promise<CourseAdminResult<InstructorSales[]>>;
  /** Lo que le toca a cada parte de la regalía en el periodo */
  loadSplit: (range: SalesRange) => Promise<CourseAdminResult<RoyaltyAmount[]>>;
}) {
  const [explained, setExplained] = useState(false);
  const noteId = useId();
  const { state, reload } = useCourseAdminLoad(() => tagged(range, load(range)), range);
  const split = useCourseAdminLoad(() => tagged(range, loadSplit(range)), range).state;
  const shown = state.status === 'ready' ? state.value : null;
  // La regalía y la tabla llegan por su lado. Solo van juntas si son del mismo periodo
  const parts =
    split.status === 'ready' && split.value.range === shown?.range ? split.value.data : null;
  const rows = shown?.data ?? [];
  return (
    <section
      aria-labelledby="tablero-instructores"
      aria-busy={state.status === 'loading' || (shown !== null && shown.range !== range)}
    >
      <DataTable
        caption={text.title}
        rows={rows}
        rowKey={(row) => row.instructorId ?? 'ninguno'}
        columns={COLUMNS}
        // Seis columnas. Más angosto que esto y con la letra grande, Balance quedaba fuera de la vista
        from={WIDE_TABLE_QUERY}
        // Con el menú abierto y la letra más grande la ventana alcanza y este lugar no
        minRem={MIN_REM}
        toolbar={
          <>
            <h2 id="tablero-instructores" className="m-0 text-xl font-bold text-fg">
              {text.title}
            </h2>
            <span className="text-sm text-fg-muted">
              {text.period(adminBoardText.sales.rangeNames[shown?.range ?? range])}
            </span>
            <Button
              variant="link"
              size="sm"
              className="px-0 pointer-coarse:min-h-touch sm:ml-auto"
              aria-expanded={explained}
              aria-controls={noteId}
              onClick={() => {
                setExplained((value) => !value);
              }}
            >
              {text.how}
            </Button>
            <p
              id={noteId}
              hidden={!explained}
              className="m-0 w-full max-w-reading text-sm leading-relaxed text-fg-muted"
            >
              {text.note}
            </p>
          </>
        }
        empty={
          state.status === 'loading' ? (
            <LoadingState label={text.loading} />
          ) : state.status === 'failed' ? (
            <div className="flex justify-center">
              <FailureNotice failure={state.failure} onRetry={reload} />
            </div>
          ) : (
            text.empty
          )
        }
        {...(rows.length > 0 && parts
          ? {
              footer: (
                <span>
                  {parts.length > 0
                    ? text.split(parts.map((part) => `${part.label} ${formatMxn(part.amountMxn)}`))
                    : text.noRoyalty}
                </span>
              ),
            }
          : {})}
      />
    </section>
  );
}
