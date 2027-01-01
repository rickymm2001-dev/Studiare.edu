// La otra mitad de Inicio. Cuánta gente y cuántas compras hay, lo que entró y lo más vendido. Nada se repite de la gráfica
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatMxn } from '@/data/admin/courses/money';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelDataText } from '@/i18n/lanes/panelData';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Donut } from '@/ui/charts/donut';
import { cn } from '@/ui/cn';
import { CalibratingNote, LoadingState } from '@/ui/states/states';
import type { Attention } from '../attention';
import { HomeBlock, ReadingFailed } from './HomeBlock';
import {
  ORDERS_MAX,
  TOP_MIN_ORDERS,
  type Glance,
  type NewStudents,
  type PendingOrders,
  type TopSellers,
} from './homeData';
import { hasFailed, type Reading } from './homeReading';

const text = adminBoardText.home;
const copy = panelHomeText.admin;
const { paths } = panelsNav;

/** Una cifra con su nombre. Toda la ficha abre el apartado de donde sale */
function Tile({
  label,
  value,
  note,
  to,
  waiting = false,
}: {
  label: string;
  /** null mientras llega y undefined si no se pudo saber */
  value: string | null | undefined;
  note?: string | undefined;
  to: string;
  /** Hay algo que espera a alguien. Es lo único que lleva color */
  waiting?: boolean;
}) {
  return (
    <li className="flex min-w-0">
      <Link
        to={to}
        className={cn(
          'group flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-lg border px-4 py-3',
          waiting ? 'border-transparent bg-warning-soft' : 'border-line bg-surface',
        )}
      >
        <span className="text-sm text-fg group-hover:underline">{label}</span>{' '}
        {/* La nota va junto a la cifra, para que las cuatro fichas midan lo mismo sin dejar huecos */}
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span
            className={cn(
              'font-bold text-heading tabular-nums',
              value ? 'text-3xl' : 'text-base font-semibold',
            )}
          >
            {value === null ? text.figures.loading : (value ?? text.figures.unread)}
          </span>{' '}
          {note ? <span className="text-sm text-fg-muted">{note}</span> : null}
        </span>
      </Link>
    </li>
  );
}

function shownOf<T>(result: HomeResult<T> | null, show: (value: T) => string) {
  if (result === null) return null;
  return result.ok ? show(result.value) : undefined;
}

/** Las cuentas cargadas del sitio anterior no son nuevas. Sin el dato, se dice que pueden ir dentro */
function migratedNote(result: HomeResult<NewStudents> | null): string | undefined {
  if (!result?.ok) return undefined;
  const { migrated } = result.value;
  if (!migrated) return text.figures.mayIncludeMigrated;
  return migrated.month > 0 ? text.figures.migrated(migrated.month) : undefined;
}

export function FigureTiles({
  attention,
  students,
  top,
  pending,
}: {
  attention: Attention | null;
  students: Reading<NewStudents>;
  top: Reading<TopSellers>;
  pending: Reading<PendingOrders>;
}) {
  const due = pending.result?.ok === true ? pending.result.value : null;
  const broken = [students, pending].filter((reading) => hasFailed(reading.result));
  return (
    <section aria-label={text.figures.title} className="flex min-w-0 flex-col gap-2">
      <ul className="m-0 grid list-none auto-rows-fr grid-cols-2 gap-3 p-0">
        <Tile
          label={panelDataText.home.withAccess}
          value={attention === null ? null : attention.activeStudents?.toLocaleString('es-MX')}
          to={paths.adminPeople}
        />
        <Tile
          label={text.figures.newAccounts}
          value={shownOf(students.result, (value) =>
            text.figures.atLeast(value.month, value.monthMore),
          )}
          note={migratedNote(students.result)}
          to={paths.adminPeople}
        />
        <Tile
          label={text.figures.paid}
          value={shownOf(top.result, (value) => text.figures.atLeast(value.orders, value.capped))}
          to={paths.adminOrders}
        />
        <Tile
          label={text.figures.pending}
          value={shownOf(pending.result, (value) => value.total.toLocaleString('es-MX'))}
          note={
            due && due.total > 0 && due.amountMxn !== null
              ? text.figures.dueAmount(formatMxn(due.amountMxn))
              : undefined
          }
          to={paths.adminOrders}
          waiting={due !== null && due.total > 0}
        />
      </ul>
      {broken.length > 0 ? (
        <ReadingFailed
          title={text.figures.title}
          onRetry={() => {
            for (const reading of broken) reading.retry();
          }}
        />
      ) : null}
    </section>
  );
}

/** Lo de hoy y lo de la semana. Lo del último mes ya lo da la gráfica. En el teléfono va en un renglón, más apretado */
export function IncomeStrip({
  glance,
  className,
}: {
  glance: Reading<Glance>;
  className?: string;
}) {
  const value = glance.result?.ok === true ? glance.result.value : null;
  return (
    <HomeBlock
      title={text.income.title}
      period={text.income.basis}
      tint
      className={cn('gap-1 py-3 @2xl:gap-3 @2xl:py-5', className)}
    >
      {value ? (
        <dl className="m-0 grid grid-cols-2 gap-x-4">
          {(
            [
              [copy.glance.today, value.todayMxn],
              [copy.glance.week, value.weekMxn],
            ] as const
          ).map(([label, amount]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-fg">{label}</dt>
              <dd className="m-0 text-2xl font-bold break-words text-heading tabular-nums">
                {formatMxn(amount)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <Waiting reading={glance} title={text.income.title} />
      )}
    </HomeBlock>
  );
}

/** Mientras llega, si falló o si el servidor todavía no tiene la función */
function Waiting({ reading, title }: { reading: Reading<unknown>; title: string }): ReactNode {
  if (reading.result === null) return <LoadingState label={panelFrameText.card.loading(title)} />;
  if (hasFailed(reading.result)) return <ReadingFailed title={title} onRetry={reading.retry} />;
  return <p className="m-0 text-sm text-fg-muted">{panelFrameText.card.missing}</p>;
}

const SERIES = [
  { stroke: 'stroke-series-1', dot: 'bg-series-1' },
  { stroke: 'stroke-series-2', dot: 'bg-series-2' },
  { stroke: 'stroke-series-3', dot: 'bg-series-3' },
] as const;
const OTHERS = { stroke: 'stroke-line-strong', dot: 'bg-line-strong' };

export function TopSellersCard({ top }: { top: Reading<TopSellers> }) {
  const value = top.result?.ok === true ? top.result.value : null;
  return (
    <HomeBlock title={text.top.title} period={text.top.period}>
      {value === null ? (
        <Waiting reading={top} title={text.top.title} />
      ) : value.orders === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.top.empty}</p>
      ) : value.orders < TOP_MIN_ORDERS ? (
        <CalibratingNote current={value.orders} target={TOP_MIN_ORDERS} unit={copy.top.unit} />
      ) : (
        <TopDonut top={value} />
      )}
    </HomeBlock>
  );
}

/** Los tres que más se vendieron con su parte del total, y lo demás junto */
function TopDonut({ top }: { top: TopSellers }) {
  const named = top.rows.slice(0, SERIES.length).map((row, index) => ({
    key: row.key,
    name: row.title ?? copy.top.other,
    orders: row.orders,
    ...(SERIES[index] ?? OTHERS),
  }));
  const rest = top.orders - named.reduce((sum, row) => sum + row.orders, 0);
  const rows =
    rest > 0 ? [...named, { key: 'resto', name: text.top.rest, orders: rest, ...OTHERS }] : named;
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
        {/* En dos columnas angostas la lista ya dice lo mismo y la dona alargaría la página */}
        <Donut
          className="@2xl:@max-4xl:hidden"
          size={156}
          percents={false}
          label={text.top.title}
          segments={rows.map((row) => ({ value: row.orders, strokeClass: row.stroke }))}
        >
          <span className="text-2xl font-bold text-heading tabular-nums">
            {text.figures.atLeast(top.orders, false)}
          </span>
          <span className="text-sm text-fg-muted">{text.top.orders}</span>
        </Donut>
        <ul
          aria-label={text.top.title}
          className="m-0 min-w-0 flex-[1_1_12rem] list-none divide-y divide-line p-0 text-base"
        >
          {rows.map((row) => (
            <li key={row.key} className="flex items-baseline gap-2 py-1.5">
              <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', row.dot)} />
              <span className="min-w-0 flex-1 break-words text-fg">{row.name}</span>{' '}
              <span className="shrink-0 font-semibold text-fg tabular-nums">
                {copy.top.share(row.orders, Math.round((row.orders / top.orders) * 100))}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {top.capped ? (
        <p className="m-0 text-sm text-fg-muted">{copy.top.capped(ORDERS_MAX)}</p>
      ) : null}
    </>
  );
}
