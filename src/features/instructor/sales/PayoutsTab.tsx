// La pestaña Pagos de Ventas. Lo que le tocó de cada mes que el administrador ya cerró, lo que se le pagó y lo pendiente.
// Las cuentas son las del libro del administrador, aquí solo se muestran. En el teléfono cada transferencia va en dos
// columnas, con su mes y su referencia debajo de la fecha
import type { MyPayouts } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { cn } from '@/ui/cn';
import { Card } from '@/ui/components/card';
import { ProgressBar } from '@/ui/components/progress-bar';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { dayLabel, monthLabel } from '../../admin/commissionMonths';
import { text } from '../instructorState';
import { MonthName } from './MonthTab';

const copy = text.sales;
const paid = royaltyTaxesText.payouts;
const MONEY = 'px-3 py-2 first:pl-4 last:pr-4 text-right whitespace-nowrap tabular-nums';
const TITLE = 'm-0 px-4 py-3 text-lg font-bold text-fg';

export function PayoutsTab({ value, framed }: { value: MyPayouts; framed: boolean }) {
  // La barra solo cuando lo pagado cabe en lo que tocó. Con anulaciones o ajustes los números ya lo dicen solos
  const fits = value.owedMxn > 0 && value.paidMxn >= 0 && value.paidMxn <= value.owedMxn;
  const pct = fits ? Math.round((value.paidMxn / value.owedMxn) * 100) : null;
  const wide = useMediaQuery(TABLE_QUERY);
  return (
    <div className="flex flex-col gap-3">
      <Card
        framed={framed}
        aria-labelledby="pagos-titulo"
        className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3"
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="pagos-titulo" className="m-0 text-lg font-bold text-fg">
            {paid.title}
          </h2>
          <p className="m-0 text-sm font-semibold">{paid.pending(formatMxn(value.pendingMxn))}</p>
          <p className="m-0 text-sm text-fg-muted">
            {paid.totals(formatMxn(value.owedMxn), formatMxn(value.paidMxn))}
          </p>
        </div>
        {pct === null ? null : (
          <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
            <ProgressBar
              className="h-2"
              value={value.paidMxn}
              max={value.owedMxn}
              label={copy.paidBar(pct)}
            />
            <span aria-hidden className="shrink-0 text-sm font-semibold tabular-nums">
              {copy.paidShort(pct)}
            </span>
          </div>
        )}
      </Card>
      {value.months.length > 0 ? (
        <Card framed={framed} className="overflow-x-auto p-0">
          <h3 className={TITLE}>{copy.closedTitle}</h3>
          <table aria-label={paid.monthsLabel} className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr className="text-fg-muted">
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4">
                  {copy.colMonth}
                </th>
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4 text-right">
                  {paid.colOwed}
                </th>
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4 text-right">
                  {paid.colAdjustments}
                </th>
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4 text-right">
                  {paid.colPaid}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.months.map((row) => (
                <tr key={row.month} className="border-t border-line">
                  <th scope="row" className="px-3 py-2 first:pl-4 last:pr-4 font-semibold">
                    <MonthName month={row.month} />
                  </th>
                  <td className={MONEY}>{formatMxn(row.owedMxn)}</td>
                  <td className={MONEY}>{formatMxn(row.adjustmentsMxn)}</td>
                  <td className={MONEY}>{formatMxn(row.paidMxn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
      {value.months.some((row) => row.adjustmentsMxn !== 0) ? (
        <p className="m-0 px-1 text-sm text-fg-muted">{paid.adjustmentsNote}</p>
      ) : null}
      {value.payouts.length === 0 ? (
        <p className="m-0 px-1 text-sm text-fg-muted">{paid.noPayouts}</p>
      ) : (
        <Card framed={framed} className="overflow-x-auto p-0">
          <h3 className={TITLE}>{copy.transfersTitle}</h3>
          <table aria-label={paid.payoutsLabel} className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr className="text-fg-muted">
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4">
                  {paid.colPaidOn}
                </th>
                {wide ? (
                  <>
                    <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4">
                      {copy.colMonth}
                    </th>
                    <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4">
                      {paid.colReference}
                    </th>
                  </>
                ) : null}
                <th scope="col" className="px-3 py-2 first:pl-4 last:pr-4 text-right">
                  {paid.colAmount}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.payouts.map((row, index) => (
                <tr key={`${row.paidOn}-${String(index)}`} className="border-t border-line">
                  {wide ? (
                    <>
                      <td className="px-3 py-2 first:pl-4 last:pr-4 whitespace-nowrap">
                        {dayLabel(row.paidOn)}
                      </td>
                      <td className="px-3 py-2 first:pl-4 last:pr-4">
                        <MonthName month={row.month} />
                      </td>
                      <td className="px-3 py-2 first:pl-4 last:pr-4 break-words">
                        {row.reference}
                        {row.voids ? (
                          <span className="block text-fg-muted">{paid.voids}</span>
                        ) : null}
                      </td>
                    </>
                  ) : (
                    <td className="px-3 py-2 first:pl-4 last:pr-4">
                      <span className="block font-semibold">{dayLabel(row.paidOn)}</span>
                      <span className="block text-fg-muted">
                        {copy.payoutOf(monthLabel(row.month))}
                      </span>
                      <span className="block break-words text-fg-muted">
                        {copy.reference(row.reference)}
                      </span>
                      {row.voids ? <span className="block text-fg-muted">{paid.voids}</span> : null}
                    </td>
                  )}
                  <td className={cn(MONEY, 'align-top font-semibold')}>
                    {formatMxn(row.amountMxn)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="m-0 px-1 text-sm text-fg-muted">{paid.description}</p>
    </div>
  );
}
