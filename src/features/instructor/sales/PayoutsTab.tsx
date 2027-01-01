// La pestaña Pagos de Ventas. Lo que le tocó de cada mes que el administrador ya cerró, lo que se le pagó y lo pendiente.
// Las cuentas son las del libro del administrador, aquí solo se muestran
import type { MyPayouts } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Card } from '@/ui/components/card';
import { ProgressBar } from '@/ui/components/progress-bar';
import { dayLabel, monthLabel } from '../../admin/commissionMonths';
import { text } from '../instructorState';

const copy = text.sales;
const paid = royaltyTaxesText.payouts;

export function PayoutsTab({ value, framed }: { value: MyPayouts; framed: boolean }) {
  // La barra solo cuando lo pagado cabe en lo que tocó. Con anulaciones o ajustes los números ya lo dicen solos
  const fits = value.owedMxn > 0 && value.paidMxn >= 0 && value.paidMxn <= value.owedMxn;
  const pct = fits ? Math.round((value.paidMxn / value.owedMxn) * 100) : null;
  return (
    <div className="flex flex-col gap-3">
      <Card
        framed={framed}
        aria-labelledby="pagos-titulo"
        className="flex max-w-3xl flex-col gap-2"
      >
        <h2 id="pagos-titulo" className="m-0 text-base font-bold text-fg">
          {paid.title}
        </h2>
        <p className="m-0 text-sm text-fg-muted">{paid.description}</p>
        <p className="m-0 text-sm font-semibold">{paid.pending(formatMxn(value.pendingMxn))}</p>
        <p className="m-0 text-sm text-fg-muted">
          {paid.totals(formatMxn(value.owedMxn), formatMxn(value.paidMxn))}
        </p>
        {pct === null ? null : (
          <ProgressBar
            className="h-2"
            value={value.paidMxn}
            max={value.owedMxn}
            label={copy.paidBar(pct)}
          />
        )}
      </Card>
      {value.months.length > 0 ? (
        <Card framed={framed} className="overflow-x-auto p-0">
          <table aria-label={paid.monthsLabel} className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr className="text-fg-muted">
                <th scope="col" className="px-3 py-2">
                  {paid.colMonth}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colOwed}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colAdjustments}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colPaid}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.months.map((row) => (
                <tr key={row.month} className="border-t border-line">
                  <th scope="row" className="px-3 py-2 font-semibold">
                    {monthLabel(row.month)}
                  </th>
                  <td className="px-3 py-2">{formatMxn(row.owedMxn)}</td>
                  <td className="px-3 py-2">{formatMxn(row.adjustmentsMxn)}</td>
                  <td className="px-3 py-2">{formatMxn(row.paidMxn)}</td>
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
        <p className="text-sm text-fg-muted">{paid.noPayouts}</p>
      ) : (
        <Card framed={framed} className="overflow-x-auto p-0">
          <table aria-label={paid.payoutsLabel} className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr className="text-fg-muted">
                <th scope="col" className="px-3 py-2">
                  {paid.colPaidOn}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colMonth}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colAmount}
                </th>
                <th scope="col" className="px-3 py-2">
                  {paid.colReference}
                </th>
              </tr>
            </thead>
            <tbody>
              {value.payouts.map((row, index) => (
                <tr key={`${row.paidOn}-${String(index)}`} className="border-t border-line">
                  <td className="px-3 py-2">{dayLabel(row.paidOn)}</td>
                  <td className="px-3 py-2">{monthLabel(row.month)}</td>
                  <td className="px-3 py-2 font-semibold">{formatMxn(row.amountMxn)}</td>
                  <td className="px-3 py-2 break-all">
                    {row.reference}
                    {row.voids ? (
                      <span className="block text-xs text-fg-muted">{paid.voids}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
