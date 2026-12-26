// Mis ventas (D1). Órdenes pagadas de los cursos del instructor, con totales por mes y la lista por rango de
// fechas. Sin datos del comprador ni del pago. Los montos salen de la base, ninguno vive en el código. Cada mes dice lo
// cobrado, su IVA, el porcentaje de regalía y lo que le toca al instructor, con la misma cuenta que ve el administrador. Si el servidor todavía no trae
// esa cuenta, la tabla muestra lo cobrado como antes y lo avisa. Abajo, en Pagos, lo que le tocó de cada mes que el
// administrador ya cerró, lo que se le pagó y lo pendiente. Sin meses cerrados o sin esa función en el servidor no sale
import { useState, type SyntheticEvent } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  INSTRUCTOR_PAGE_SIZE,
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type MonthEarnings,
  type MonthTotal,
  type MyPayouts,
} from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { dayLabel, monthLabel } from '../admin/commissionMonths';
import { formatDateTime } from '../admin/format';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { Loaded, Panel } from './InstructorShared';
import { PageButtons } from './StudentsScreen';
import { text, useInstructorLoad } from './instructorState';

const copy = text.sales;
const steps = royaltyTaxesText.steps;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Los meses con lo que le toca al instructor, o solo con lo cobrado si el servidor todavía no hace la cuenta */
type Months =
  | { kind: 'earnings'; rows: MonthEarnings[]; royaltyPct: number | null }
  | { kind: 'gross'; rows: MonthTotal[] };

async function loadMonths(api: InstructorApi): Promise<InstructorResult<Months>> {
  const earned = await api.earningsByMonth(12);
  if (earned.ok) {
    // El porcentaje de hoy va aparte, para que lo vea también quien todavía no tiene ventas
    const royalty = await api.royaltyNow();
    if (!royalty.ok) return royalty;
    return {
      ok: true,
      value: { kind: 'earnings', rows: earned.value, royaltyPct: royalty.value.pct },
    };
  }
  if (earned.hint !== SERVER_UPDATE_NEEDED) return earned;
  const gross = await api.salesByMonth(12);
  return gross.ok ? { ok: true, value: { kind: 'gross', rows: gross.value } } : gross;
}

/** Medianoche de ese día en la zona del curso, como la entiende la base. Solo pasa un día bien escrito */
const edge = (day: string): string | null => (DAY.test(day) ? day : null);

export function SalesScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const [page, setPage] = useState(0);
  const months = useInstructorLoad(() => loadMonths(api), 'months');
  // La nota de qué no cuenta va con la tabla que la necesita. Con lo que te toca, las devoluciones ya salen en su columna
  const earnings =
    months.state.status === 'ready' && months.state.value.kind === 'earnings'
      ? months.state.value
      : null;
  const rows = useInstructorLoad(
    () => api.listSales({ from: applied.from, to: applied.to, page }),
    `sales-${applied.from ?? ''}-${applied.to ?? ''}-${String(page)}`,
  );

  const apply = (event: SyntheticEvent) => {
    event.preventDefault();
    setApplied({ from: edge(from), to: edge(to) });
    setPage(0);
  };
  const clear = () => {
    setFrom('');
    setTo('');
    setApplied({ from: null, to: null });
    setPage(0);
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.monthsTitle} description={copy.description}>
        <Loaded state={months.state} reload={months.reload} label={copy.monthsTitle}>
          {(value) =>
            value.rows.length === 0 ? (
              <p className="text-sm text-fg-muted">{copy.monthsEmpty}</p>
            ) : value.kind === 'earnings' ? (
              <EarningsTable rows={value.rows} />
            ) : (
              <>
                <p role="status" className="rounded-lg bg-muted p-3 text-sm">
                  {copy.earningsUpdateNeeded}
                </p>
                <table aria-label={copy.monthsTitle} className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-fg-muted">
                      <th scope="col" className="py-2 pr-3">
                        {copy.colMonth}
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        {copy.colOrders}
                      </th>
                      <th scope="col" className="py-2">
                        {copy.colTotal}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {value.rows.map((row) => (
                      <tr key={row.month} className="border-t border-line">
                        <th scope="row" className="py-2 pr-3 font-semibold">
                          {monthLabel(row.month)}
                        </th>
                        <td className="py-2 pr-3">{row.orders}</td>
                        <td className="py-2">{formatMxn(row.totalMxn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )
          }
        </Loaded>
        <p className="text-sm text-fg-muted">
          {earnings ? royaltyTaxesText.instructor.note : copy.note}
        </p>
        {earnings ? (
          <>
            <p className="text-sm font-semibold">
              {royaltyTaxesText.instructor.royaltyNow(earnings.royaltyPct)}
            </p>
            <TaxLine rows={earnings.rows} />
            <p className="text-sm text-fg-muted">{royaltyTaxesText.instructor.withholding}</p>
          </>
        ) : null}
      </Panel>
      <Panel title={copy.listTitle}>
        <form className="flex flex-wrap items-end gap-3" onSubmit={apply}>
          <TextField
            type="date"
            label={copy.fromLabel}
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
            }}
          />
          <TextField
            type="date"
            label={copy.toLabel}
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
            }}
          />
          <Button type="submit" variant="secondary">
            {copy.filter}
          </Button>
          <Button type="button" variant="ghost" onClick={clear}>
            {copy.clear}
          </Button>
        </form>
        <Loaded state={rows.state} reload={rows.reload} label={copy.listTitle}>
          {(list) =>
            list.length === 0 && page === 0 ? (
              <p className="text-sm text-fg-muted">{copy.listEmpty}</p>
            ) : (
              <>
                <table aria-label={copy.listLabel} className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-fg-muted">
                      <th scope="col" className="py-2 pr-3">
                        {copy.colDate}
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        {copy.colWhat}
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        {copy.colSubject}
                      </th>
                      <th scope="col" className="py-2">
                        {copy.colAmount}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((row, index) => (
                      <tr key={`${row.paidAt}-${String(index)}`} className="border-t border-line">
                        <td className="py-2 pr-3">{formatDateTime(row.paidAt)}</td>
                        <td className="py-2 pr-3">
                          {copy.kinds[row.kind] ?? row.kind}
                          {row.title ? ` · ${row.title}` : ''}
                        </td>
                        <td className="py-2 pr-3">{row.subjectTitle}</td>
                        <td className="py-2">{formatMxn(row.amountMxn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <PageButtons
                  page={page}
                  full={list.length === INSTRUCTOR_PAGE_SIZE}
                  onPage={setPage}
                />
              </>
            )
          }
        </Loaded>
        {earnings ? <p className="text-sm text-fg-muted">{copy.note}</p> : null}
      </Panel>
      <PayoutsPanel api={api} />
    </div>
  );
}

const paid = royaltyTaxesText.payouts;

/** Lo que se le pagó. Se queda fuera mientras el servidor no tenga el libro de pagos o no haya ningún mes cerrado */
function PayoutsPanel({ api }: { api: InstructorApi }) {
  const payouts = useInstructorLoad(() => api.myPayouts(), 'payouts');
  if (payouts.state.status === 'failed' && payouts.state.failure.hint === SERVER_UPDATE_NEEDED) {
    return null;
  }
  if (payouts.state.status === 'ready' && !hasLedger(payouts.state.value)) return null;
  return (
    <Panel title={paid.title} description={paid.description}>
      <Loaded state={payouts.state} reload={payouts.reload} label={paid.title}>
        {(value) => <PayoutsBody value={value} />}
      </Loaded>
    </Panel>
  );
}

const hasLedger = (value: MyPayouts): boolean =>
  value.closedThrough !== null || value.months.length > 0 || value.payouts.length > 0;

function PayoutsBody({ value }: { value: MyPayouts }) {
  return (
    <>
      <p className="text-sm font-semibold">{paid.pending(formatMxn(value.pendingMxn))}</p>
      <p className="text-sm text-fg-muted">
        {paid.totals(formatMxn(value.owedMxn), formatMxn(value.paidMxn))}
      </p>
      {value.months.length > 0 ? (
        <div className="overflow-x-auto">
          <table aria-label={paid.monthsLabel} className="w-full text-left text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th scope="col" className="py-2 pr-3">
                  {paid.colMonth}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {paid.colOwed}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {paid.colAdjustments}
                </th>
                <th scope="col" className="py-2">
                  {paid.colPaid}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.months.map((row) => (
                <tr key={row.month} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 font-semibold">
                    {monthLabel(row.month)}
                  </th>
                  <td className="py-2 pr-3">{formatMxn(row.owedMxn)}</td>
                  <td className="py-2 pr-3">{formatMxn(row.adjustmentsMxn)}</td>
                  <td className="py-2">{formatMxn(row.paidMxn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {value.months.some((row) => row.adjustmentsMxn !== 0) ? (
        <p className="text-sm text-fg-muted">{paid.adjustmentsNote}</p>
      ) : null}
      {value.payouts.length === 0 ? (
        <p className="text-sm text-fg-muted">{paid.noPayouts}</p>
      ) : (
        <div className="overflow-x-auto">
          <table aria-label={paid.payoutsLabel} className="w-full text-left text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th scope="col" className="py-2 pr-3">
                  {paid.colPaidOn}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {paid.colMonth}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {paid.colAmount}
                </th>
                <th scope="col" className="py-2">
                  {paid.colReference}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.payouts.map((row, index) => (
                <tr key={`${row.paidOn}-${String(index)}`} className="border-t border-line">
                  <td className="py-2 pr-3">{dayLabel(row.paidOn)}</td>
                  <td className="py-2 pr-3">{monthLabel(row.month)}</td>
                  <td className="py-2 pr-3 font-semibold">{formatMxn(row.amountMxn)}</td>
                  <td className="py-2 break-all">
                    {row.reference}
                    {row.voids ? (
                      <span className="block text-xs text-fg-muted">{paid.voids}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const EARNINGS_COLUMNS = [
  steps.orders,
  steps.gross,
  steps.iva,
  steps.netOfIva,
  steps.refunded,
  steps.commission,
  steps.royaltyBase,
  royaltyTaxesText.instructor.royaltyPct,
  steps.royalty,
  royaltyTaxesText.instructor.balance,
] as const;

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
        <p className="text-sm font-semibold">
          {royaltyTaxesText.instructor.applied([...rates.values()])}
        </p>
      ) : null}
      {rows.some((row) => row.ivaPct === null) ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {royaltyTaxesText.instructor.notConfigured}
        </p>
      ) : null}
    </>
  );
}

/** Sin tasa de IVA el monto saldría más alto de lo que es, así que se dice pendiente */
const owed = (row: MonthEarnings, amount: number): string =>
  row.ivaPct === null ? royaltyTaxesText.instructor.pending : formatMxn(amount);

/**
 * El mes y lo que le toca se quedan fijos a los lados. En un teléfono se leen sin deslizar, y las columnas de en medio
 * pasan por debajo
 */
const FIXED_MONTH = 'sticky left-0 z-10 bg-surface';
const FIXED_BALANCE = 'sticky right-0 z-10 border-l border-line bg-surface pl-3';

/** Por mes, lo cobrado, lo que se descuenta y lo que le toca al instructor. Todos los montos vienen calculados */
function EarningsTable({ rows }: { rows: readonly MonthEarnings[] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={copy.monthsLabel} className="w-full text-left text-sm">
        <thead>
          <tr className="text-fg-muted">
            <th scope="col" className={cn('py-2 pr-3', FIXED_MONTH)}>
              {copy.colMonth}
            </th>
            {EARNINGS_COLUMNS.map((label) => (
              <th
                key={label}
                scope="col"
                className={cn(
                  'py-2 pr-3 last:pr-0',
                  label === royaltyTaxesText.instructor.balance && FIXED_BALANCE,
                )}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month} className="border-t border-line">
              <th scope="row" className={cn('py-2 pr-3 font-semibold', FIXED_MONTH)}>
                {monthLabel(row.month)}
              </th>
              <td className="py-2 pr-3">{row.orders}</td>
              <td className="py-2 pr-3">{formatMxn(row.grossMxn)}</td>
              <td className="py-2 pr-3">{owed(row, row.ivaMxn)}</td>
              <td className="py-2 pr-3">{owed(row, row.netOfIvaMxn)}</td>
              <td className="py-2 pr-3">{owed(row, row.refundedMxn)}</td>
              <td className="py-2 pr-3">{owed(row, row.commissionMxn)}</td>
              <td className="py-2 pr-3">{owed(row, row.royaltyBaseMxn)}</td>
              <td className="py-2 pr-3">
                {royaltyTaxesText.instructor.royaltyPcts(row.royaltyPcts)}
              </td>
              <td className="py-2 pr-3">{owed(row, row.royaltyMxn)}</td>
              <td className={cn('py-2 font-bold', FIXED_BALANCE)}>{owed(row, row.balanceMxn)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
