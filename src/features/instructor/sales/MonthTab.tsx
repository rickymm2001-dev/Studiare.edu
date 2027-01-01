// La pestaña Por mes de Ventas. A la izquierda cada mes con lo que le toca al instructor, y a la derecha de dónde sale
// el del mes elegido. Todos los montos vienen calculados del servidor, aquí no se hace ninguna cuenta. Si el servidor
// todavía no trae esa cuenta, la tabla muestra lo cobrado y lo avisa. Arriba de la tabla va la tendencia de lo que le
// toca, con los mismos montos. Cómo se calcula va plegado junto a la cuenta
import { HandCoins, Receipt, ShoppingBag, Wallet } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import type { MonthEarnings, MonthTotal } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { cn } from '@/ui/cn';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { StatCell, StatPanel } from '@/ui/components/stat-panel';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../../admin/commissionMonths';
import { text } from '../instructorState';

const copy = text.sales;
const steps = royaltyTaxesText.steps;
const mine = royaltyTaxesText.instructor;

/** Los meses con lo que le toca al instructor, o solo con lo cobrado si el servidor todavía no hace la cuenta */
export type Months =
  | { kind: 'earnings'; rows: MonthEarnings[]; royaltyPct: number | null }
  | { kind: 'gross'; rows: MonthTotal[] };

// Las gráficas bajan aparte, hasta que hay algo que dibujar
const SeriesLines = lazy(async () => ({
  default: (await import('@/ui/charts/series-lines')).SeriesLines,
}));

const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });
const monthDate = (month: string) => new Date(`${month.slice(0, 10)}T12:00:00Z`);

/**
 * Un punto por mes, del más antiguo al más reciente. Un mes sin ventas o con el IVA pendiente queda como hueco. Con menos
 * de dos montos no hay tendencia, y con alguno negativo no se dibuja, porque el eje empieza en cero y lo escondería
 */
function balancePoints(rows: readonly MonthEarnings[]) {
  const known = rows.filter((row) => row.ivaPct !== null);
  if (known.length < 2 || known.some((row) => row.balanceMxn < 0)) return null;
  const byMonth = new Map(rows.map((row) => [row.month.slice(0, 7), row]));
  const months = [...byMonth.keys()].sort();
  const points = [];
  const last = months.at(-1) ?? '';
  for (const day = monthDate(`${months[0] ?? ''}-01`); ; day.setUTCMonth(day.getUTCMonth() + 1)) {
    const key = day.toISOString().slice(0, 7);
    const row = byMonth.get(key);
    points.push({
      label: shortMonth.format(day),
      fullLabel: monthLabel(`${key}-01`),
      values: [row && row.ivaPct !== null ? row.balanceMxn : null],
    });
    if (key >= last) return points;
  }
}

const HEAD = 'bg-muted text-sm text-fg-muted';
const CELL = 'h-11 px-3 py-1.5 first:pl-4 last:pr-4';
const NUMBER = 'text-right tabular-nums whitespace-nowrap';

export function MonthTab({ value, framed }: { value: Months; framed: boolean }) {
  if (value.rows.length === 0) {
    const empty = <p className="m-0 text-sm text-fg-muted">{copy.monthsEmpty}</p>;
    if (value.kind !== 'earnings') return empty;
    // Quien todavía no vende también lee cómo se calcula lo que le tocará
    return (
      <div className="flex max-w-3xl flex-col gap-2">
        {empty}
        <p className="m-0 text-sm text-fg-muted">{mine.note}</p>
        <p className="m-0 text-sm text-fg-muted">{mine.withholding}</p>
      </div>
    );
  }
  return value.kind === 'earnings' ? (
    <Earnings rows={value.rows} framed={framed} />
  ) : (
    <div className="flex max-w-3xl flex-col gap-3">
      <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
        {copy.earningsUpdateNeeded}
      </p>
      <Card framed={framed} className="overflow-hidden p-0">
        <table aria-label={copy.monthsTitle} className="w-full text-left text-sm">
          <thead className={HEAD}>
            <tr>
              <th scope="col" className={CELL}>
                {copy.colMonth}
              </th>
              <th scope="col" className={cn(CELL, 'text-right')}>
                {copy.colOrders}
              </th>
              <th scope="col" className={cn(CELL, 'text-right')}>
                {copy.colTotal}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {value.rows.map((row) => (
              <tr key={row.month}>
                <th scope="row" className={cn(CELL, 'font-semibold')}>
                  <MonthName month={row.month} />
                </th>
                <td className={cn(CELL, NUMBER)}>{row.orders}</td>
                <td className={cn(CELL, NUMBER)}>{formatMxn(row.totalMxn)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="m-0 px-1 text-sm text-fg-muted">{copy.note}</p>
    </div>
  );
}

/** El mes al inicio de un renglón, con mayúscula. El texto sigue siendo el mismo para quien lo busca o lo escucha */
export function MonthName({ month }: { month: string }) {
  return <span className="inline-block first-letter:uppercase">{monthLabel(month)}</span>;
}

/** Sin tasa de IVA el monto saldría más alto de lo que es, así que se dice pendiente */
const owed = (row: MonthEarnings, amount: number): string =>
  row.ivaPct === null ? mine.pending : formatMxn(amount);

function Earnings({ rows, framed }: { rows: readonly MonthEarnings[]; framed: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = rows.find((row) => row.month === picked) ?? rows[0];
  const points = balancePoints(rows);
  const detail = useRef<HTMLDivElement>(null);
  const pick = (month: string) => {
    setPicked(month);
    // Por debajo de xl la cuenta queda bajo la tabla, así que se lleva a la vista
    if (typeof window.matchMedia !== 'function') return;
    if (window.matchMedia('(min-width: 80rem)').matches) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    detail.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'nearest' });
  };
  const chosen = picked === null ? undefined : shown;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card framed={framed} className="overflow-hidden p-0">
          <div className="flex flex-col gap-2 px-4 pt-4 pb-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="m-0 text-lg font-bold text-fg">{copy.chartTitle}</h2>
              <p className="m-0 text-sm text-fg-muted">{copy.pickMonth}</p>
            </div>
            {points ? (
              <Suspense fallback={<LoadingState />}>
                <SeriesLines
                  points={points}
                  names={[mine.balance]}
                  caption={copy.chartTitle}
                  value={formatMxn}
                  tick={(amount) => `$${amount.toLocaleString('es-MX')}`}
                  empty={copy.monthsEmpty}
                />
              </Suspense>
            ) : null}
          </div>
          <table aria-label={copy.monthsLabel} className="w-full text-left text-sm">
            <thead className={HEAD}>
              <tr>
                <th scope="col" className={CELL}>
                  {copy.colMonth}
                </th>
                <th scope="col" className={cn(CELL, 'text-right')}>
                  {steps.orders}
                </th>
                {/* En el teléfono lo cobrado se lee en el detalle, para que no haya que deslizar */}
                <th scope="col" className={cn(CELL, 'hidden text-right sm:table-cell')}>
                  {steps.gross}
                </th>
                <th scope="col" className={cn(CELL, 'text-right')}>
                  {mine.balance}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => {
                const current = row.month === shown?.month;
                return (
                  <tr
                    key={row.month}
                    onClick={() => {
                      pick(row.month);
                    }}
                    className={cn(
                      'cursor-pointer transition-colors duration-(--enarm-t-fast)',
                      current ? 'bg-primary-soft' : 'hover:bg-muted',
                    )}
                  >
                    <th scope="row" className={CELL}>
                      <button
                        type="button"
                        aria-pressed={current}
                        className="min-h-9 cursor-pointer text-left font-semibold text-fg underline-offset-4 hover:underline aria-pressed:text-heading aria-pressed:underline pointer-coarse:min-h-touch"
                      >
                        <MonthName month={row.month} />
                      </button>
                    </th>
                    <td className={cn(CELL, NUMBER)}>{row.orders}</td>
                    <td className={cn(CELL, NUMBER, 'hidden sm:table-cell')}>
                      {formatMxn(row.grossMxn)}
                    </td>
                    <td className={cn(CELL, NUMBER, 'font-bold')}>{owed(row, row.balanceMxn)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <div ref={detail} className="min-w-0">
          {shown ? <MonthDetail row={shown} rows={rows} framed={framed} /> : null}
        </div>
      </div>
      {/* Al elegir otro mes el lector de pantalla se entera de que cambió la cuenta */}
      <p aria-live="polite" className="sr-only">
        {chosen ? copy.picked(monthLabel(chosen.month), owed(chosen, chosen.balanceMxn)) : ''}
      </p>
    </div>
  );
}

/** Las cifras del mes más reciente con ventas, y lo que falta por pagarle cuando hay meses cerrados */
export function Figures({
  rows,
  pending,
}: {
  rows: readonly MonthEarnings[];
  pending: number | null;
}) {
  const latest = rows.reduce((a, b) => (b.month > a.month ? b : a));
  const figures = [
    {
      label: copy.figureBalance(monthLabel(latest.month)),
      value: owed(latest, latest.balanceMxn),
      icon: <Wallet />,
    },
    { label: copy.figureGross, value: formatMxn(latest.grossMxn), icon: <Receipt /> },
    {
      label: copy.figureOrders,
      value: latest.orders.toLocaleString('es-MX'),
      icon: <ShoppingBag />,
    },
    ...(pending === null
      ? []
      : [{ label: copy.figurePending, value: formatMxn(pending), icon: <HandCoins /> }]),
  ];
  return (
    <StatPanel label={copy.figuresLabel} quad={figures.length === 4} className="overflow-hidden">
      {figures.map((figure, index) => (
        <StatCell key={figure.label} {...figure} highlight={index === 0} phoneIcon={false} />
      ))}
    </StatPanel>
  );
}

const PART_COLOR = {
  balance: 'bg-series-1',
  royalty: 'bg-series-2',
  commission: 'bg-series-3',
  refunded: 'bg-line-strong',
  iva: 'bg-fg-muted',
} as const;

type Part = keyof typeof PART_COLOR;

/**
 * Las partes de lo cobrado, tal como llegan del servidor. Solo hay barra si ninguna es negativa y juntas dan lo cobrado,
 * para no dibujar un reparto que no cuadre
 */
function grossParts(row: MonthEarnings): [Part, number][] | null {
  const parts: [Part, number][] = [
    ['balance', row.balanceMxn],
    ['royalty', row.royaltyMxn],
    ['commission', row.commissionMxn],
    ['refunded', row.refundedMxn],
    ['iva', row.ivaMxn],
  ];
  if (row.ivaPct === null || row.grossMxn <= 0 || parts.some(([, amount]) => amount < 0)) {
    return null;
  }
  const total = parts.reduce((sum, [, amount]) => sum + amount, 0);
  return Math.abs(total - row.grossMxn) < 0.05 ? parts : null;
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden className={cn('size-2.5 shrink-0 rounded-sm', color)} />;
}

/** Los pasos de la cuenta de un mes, en el orden en que se restan */
function MonthDetail({
  row,
  rows,
  framed,
}: {
  row: MonthEarnings;
  /** Todos los meses, para decir qué tasas de IVA se usaron */
  rows: readonly MonthEarnings[];
  framed: boolean;
}) {
  const name = monthLabel(row.month);
  const parts = grossParts(row);
  const mark = (part: Part) => (parts ? PART_COLOR[part] : undefined);
  const lines: readonly { label: string; value: string; strong?: boolean; color?: string }[] = [
    { label: steps.gross, value: formatMxn(row.grossMxn) },
    { label: steps.iva, value: owed(row, row.ivaMxn), color: mark('iva') },
    { label: steps.netOfIva, value: owed(row, row.netOfIvaMxn), strong: true },
    { label: steps.refunded, value: owed(row, row.refundedMxn), color: mark('refunded') },
    { label: steps.commission, value: owed(row, row.commissionMxn), color: mark('commission') },
    { label: steps.royaltyBase, value: owed(row, row.royaltyBaseMxn), strong: true },
    { label: mine.royaltyPct, value: mine.royaltyPcts(row.royaltyPcts) },
    { label: steps.royalty, value: owed(row, row.royaltyMxn), color: mark('royalty') },
  ];
  return (
    <Card framed={framed} aria-label={copy.detailLabel(name)} className="flex flex-col gap-2">
      <h2 className="m-0 text-lg font-bold text-fg first-letter:uppercase">{name}</h2>
      {/* Cómo se reparte lo cobrado. Los cuadritos de la lista son su leyenda y los montos están ahí */}
      {parts ? (
        <div aria-hidden className="flex h-3 gap-px overflow-hidden rounded-full">
          {parts.map(([part, amount]) =>
            amount > 0 ? (
              <span key={part} className={PART_COLOR[part]} style={{ flexGrow: amount }} />
            ) : null,
          )}
        </div>
      ) : null}
      <dl className="m-0 flex flex-col text-sm">
        {lines.map((line) => (
          <div
            key={line.label}
            className={cn(
              'flex items-baseline justify-between gap-3 py-1',
              line.strong ? 'border-t border-line font-semibold text-fg' : 'text-fg-muted',
            )}
          >
            <dt className="flex items-center gap-2">
              {line.color ? <Swatch color={line.color} /> : null}
              {line.label}
            </dt>
            <dd className="m-0 text-right text-fg tabular-nums">{line.value}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-3 rounded-md bg-primary-soft px-3 py-2 font-bold text-heading">
          <dt className="flex items-center gap-2">
            {parts ? <Swatch color={PART_COLOR.balance} /> : null}
            {mine.balance}
          </dt>
          <dd className="m-0 text-right text-lg tabular-nums">{owed(row, row.balanceMxn)}</dd>
        </div>
      </dl>
      {rows.some((one) => one.ivaPct === null) ? (
        <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm text-fg-muted">
          {mine.notConfigured}
        </p>
      ) : null}
      <Disclosure
        title={copy.howTitle}
        className="rounded-none border-0 text-sm [&>summary]:px-0 [&>summary]:hover:bg-transparent"
        bodyClassName="gap-2 border-t-0 p-0 text-fg-muted"
      >
        <p className="m-0">{mine.note}</p>
        <TaxLine rows={rows} />
        <p className="m-0">{mine.withholding}</p>
      </Disclosure>
    </Card>
  );
}

/** Qué tasa de IVA lleva la cuenta y desde cuándo. Si los meses de la tabla usan varias, van todas, de la más antigua */
function TaxLine({ rows }: { rows: readonly MonthEarnings[] }) {
  const rates = new Map<string, { iva: number; month: string | null }>();
  for (const row of [...rows].reverse()) {
    if (row.ivaPct === null) continue;
    rates.set(`${String(row.ivaPct)}-${row.ivaSince ?? ''}`, {
      iva: row.ivaPct,
      month: row.ivaSince === null ? null : monthLabel(row.ivaSince),
    });
  }
  return rates.size > 0 ? (
    <p className="m-0 font-semibold text-fg">{mine.applied([...rates.values()])}</p>
  ) : null;
}
