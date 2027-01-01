// La pestaña Por mes de Ventas. A la izquierda cada mes con lo que le toca al instructor, y a la derecha de dónde sale
// el del mes elegido. Todos los montos vienen calculados del servidor, aquí no se hace ninguna cuenta. Si el servidor
// todavía no trae esa cuenta, la tabla muestra lo cobrado y lo avisa
import { useState } from 'react';
import type { MonthEarnings, MonthTotal } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { cn } from '@/ui/cn';
import { Card } from '@/ui/components/card';
import { monthLabel } from '../../admin/commissionMonths';
import { text } from '../instructorState';

const copy = text.sales;
const steps = royaltyTaxesText.steps;
const mine = royaltyTaxesText.instructor;

/** Los meses con lo que le toca al instructor, o solo con lo cobrado si el servidor todavía no hace la cuenta */
export type Months =
  | { kind: 'earnings'; rows: MonthEarnings[]; royaltyPct: number | null }
  | { kind: 'gross'; rows: MonthTotal[] };

const HEAD = 'bg-muted text-sm text-fg-muted';
const CELL = 'h-11 px-3 py-1.5';
const NUMBER = 'text-right tabular-nums whitespace-nowrap';

export function MonthTab({ value, framed }: { value: Months; framed: boolean }) {
  if (value.rows.length === 0) {
    return <p className="m-0 text-sm text-fg-muted">{copy.monthsEmpty}</p>;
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
                  {monthLabel(row.month)}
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

/** Sin tasa de IVA el monto saldría más alto de lo que es, así que se dice pendiente */
const owed = (row: MonthEarnings, amount: number): string =>
  row.ivaPct === null ? mine.pending : formatMxn(amount);

function Earnings({ rows, framed }: { rows: readonly MonthEarnings[]; framed: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = rows.find((row) => row.month === picked) ?? rows[0];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card framed={framed} className="overflow-hidden p-0">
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
                      setPicked(row.month);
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
                        {monthLabel(row.month)}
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
        {shown ? <MonthDetail row={shown} framed={framed} /> : null}
      </div>
      <div className="flex max-w-3xl flex-col gap-1 px-1 text-sm text-fg-muted">
        <p className="m-0">{copy.pickMonth}</p>
        <p className="m-0">{mine.note}</p>
        <TaxLine rows={rows} />
        <p className="m-0">{mine.withholding}</p>
      </div>
    </div>
  );
}

/** Las cifras del mes más reciente con ventas, y lo que falta por pagarle cuando hay meses cerrados */
export function Figures({
  rows,
  pending,
  framed,
}: {
  rows: readonly MonthEarnings[];
  pending: number | null;
  framed: boolean;
}) {
  const latest = rows.reduce((a, b) => (b.month > a.month ? b : a));
  const figures = [
    {
      label: copy.figureBalance(monthLabel(latest.month)),
      value: owed(latest, latest.balanceMxn),
      tone: 'border-transparent bg-primary-soft text-heading',
    },
    { label: copy.figureGross, value: formatMxn(latest.grossMxn) },
    { label: copy.figureOrders, value: latest.orders.toLocaleString('es-MX') },
    ...(pending === null ? [] : [{ label: copy.figurePending, value: formatMxn(pending) }]),
  ];
  return (
    <dl
      aria-label={copy.figuresLabel}
      className="m-0 grid grid-cols-2 gap-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
    >
      {figures.map((figure) => (
        <div
          key={figure.label}
          className={cn(
            'flex min-w-0 flex-col rounded-lg border px-4 py-2.5',
            figure.tone ?? (framed ? 'border-line bg-surface' : 'border-transparent bg-muted'),
          )}
        >
          <dt className="text-sm text-fg-muted">{figure.label}</dt>
          <dd className="m-0 text-xl font-extrabold tracking-tight break-words tabular-nums">
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Los pasos de la cuenta de un mes, en el orden en que se restan */
function MonthDetail({ row, framed }: { row: MonthEarnings; framed: boolean }) {
  const name = monthLabel(row.month);
  const lines: readonly { label: string; value: string; strong?: boolean }[] = [
    { label: steps.gross, value: formatMxn(row.grossMxn) },
    { label: steps.iva, value: owed(row, row.ivaMxn) },
    { label: steps.netOfIva, value: owed(row, row.netOfIvaMxn), strong: true },
    { label: steps.refunded, value: owed(row, row.refundedMxn) },
    { label: steps.commission, value: owed(row, row.commissionMxn) },
    { label: steps.royaltyBase, value: owed(row, row.royaltyBaseMxn), strong: true },
    { label: mine.royaltyPct, value: mine.royaltyPcts(row.royaltyPcts) },
    { label: steps.royalty, value: owed(row, row.royaltyMxn) },
  ];
  return (
    <Card framed={framed} aria-label={copy.detailLabel(name)} className="flex flex-col gap-2">
      <h2 className="m-0 text-base font-bold text-fg first-letter:uppercase">{name}</h2>
      <dl className="m-0 flex flex-col text-sm">
        {lines.map((line) => (
          <div
            key={line.label}
            className={cn(
              'flex items-baseline justify-between gap-3 py-1',
              line.strong ? 'border-t border-line font-semibold text-fg' : 'text-fg-muted',
            )}
          >
            <dt>{line.label}</dt>
            <dd className="m-0 text-right text-fg tabular-nums">{line.value}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-3 rounded-md bg-primary-soft px-3 py-2 font-bold text-heading">
          <dt>{mine.balance}</dt>
          <dd className="m-0 text-right text-lg tabular-nums">{owed(row, row.balanceMxn)}</dd>
        </div>
      </dl>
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
  return (
    <>
      {rates.size > 0 ? (
        <p className="m-0 font-semibold text-fg">
          {royaltyTaxesText.instructor.applied([...rates.values()])}
        </p>
      ) : null}
      {rows.some((row) => row.ivaPct === null) ? (
        <p role="status" className="m-0 rounded-lg bg-muted p-3">
          {royaltyTaxesText.instructor.notConfigured}
        </p>
      ) : null}
    </>
  );
}
