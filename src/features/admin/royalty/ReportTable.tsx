// La tabla de las regalías del mes. Cuatro montos a la vista y, al abrir un renglón, cómo se reparte su base sin IVA y el
// resto de la cuenta. Los montos vienen de la base, aquí no se calcula ninguno
import { formatMxn } from '@/data/admin/courses/money';
import type { RoyaltyReport, RoyaltySteps } from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { cn } from '@/ui/cn';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { RowToggle } from '../payments/RowToggle';
import { useOpenRows } from '../payments/useOpenRows';
import { MONEY_STEPS, reportLines, type ReportLine } from './royaltyReportView';

const text = royaltyTaxesText.report;
const names = royaltyTaxesText.steps;

/** Los pasos que se ven sin abrir nada. Los demás van en el detalle */
const SHOWN: readonly (keyof RoyaltySteps)[] = [
  'grossMxn',
  'refundedMxn',
  'royaltyMxn',
  'balanceMxn',
];

/** Las partes en que se divide la base sin IVA, con el color de su tramo */
const PARTS = [
  { id: 'balanceMxn', name: names.balance, tone: 'bg-tone-3' },
  { id: 'royaltyMxn', name: names.royalty, tone: 'bg-tone-1' },
  { id: 'commissionMxn', name: names.commission, tone: 'bg-series-2' },
  { id: 'refundedMxn', name: names.refunded, tone: 'bg-tone-6' },
  { id: 'unassignedMxn', name: names.unassigned, tone: 'bg-line-strong' },
] as const satisfies readonly { id: keyof RoyaltySteps; name: string; tone: string }[];

/** El renglón que sirve para pagar va más marcado que los demás */
const isTotal = (line: ReportLine) => line.id === 'instructors' || line.id === 'total';

export function ReportTable({ report }: { report: RoyaltyReport }) {
  const rows = useOpenRows();
  const columns: ResultColumn<ReportLine>[] = [
    {
      id: 'instructor',
      header: text.instructor,
      title: true,
      className: 'align-middle',
      cell: (line) => {
        const open = rows.isOpen(line.id);
        const toggle = () => {
          rows.toggle(line.id);
        };
        // Un total no es una persona que se abre. Su cuenta queda en un enlace
        if (isTotal(line))
          return (
            <span className="flex flex-wrap items-center gap-x-3">
              <span className="font-bold text-heading">{line.name}</span>
              <button
                type="button"
                aria-expanded={open}
                aria-label={text.breakdownOf(line.name)}
                onClick={toggle}
                className="min-h-touch cursor-pointer text-sm font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2 sm:min-h-8"
              >
                {open ? text.hideBreakdown : text.breakdown}
              </button>
            </span>
          );
        return (
          <span className="flex flex-wrap items-center gap-x-3">
            <RowToggle open={open} onToggle={toggle}>
              {line.name}
            </RowToggle>
            {line.courses.length > 0 ? (
              <span className="text-sm font-normal text-fg-muted">
                {text.courseCount(line.courses.length)}
              </span>
            ) : null}
          </span>
        );
      },
    },
    ...MONEY_STEPS.filter((step) => SHOWN.includes(step.id)).map((step) => ({
      id: step.id,
      header: step.name,
      align: 'right' as const,
      className: 'align-middle whitespace-nowrap tabular-nums',
      cell: (line: ReportLine) => (
        <span className={cn((isTotal(line) || step.id === 'balanceMxn') && 'font-bold')}>
          {formatMxn(line.steps[step.id])}
        </span>
      ),
    })),
  ];
  return (
    <ResultTable
      flat
      rowClassName={(line) => (isTotal(line) ? 'border-line-strong' : undefined)}
      caption={text.title}
      rows={reportLines(report)}
      rowKey={(line) => line.id}
      columns={columns}
      detail={(line) => (rows.isOpen(line.id) ? <LineDetail line={line} /> : null)}
    />
  );
}

function LineDetail({ line }: { line: ReportLine }) {
  const parts = PARTS.filter((part) => line.steps[part.id] !== 0);
  // Con un monto en contra, por una devolución de otro mes, los tramos no suman la base y la barra engañaría
  const drawable = parts.length > 0 && parts.every((part) => line.steps[part.id] > 0);
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-muted p-4">
      {line.courses.length > 0 ? (
        <p className="m-0 text-sm text-fg-muted">{line.courses.join(', ')}</p>
      ) : null}
      {drawable ? (
        <div className="flex flex-col gap-2">
          <div
            role="img"
            aria-label={text.split(line.name)}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {parts.map((part) => (
              <span
                key={part.id}
                className={cn('min-w-0.5', part.tone)}
                style={{ flex: `${String(line.steps[part.id])} 1 0%` }}
              />
            ))}
          </div>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-fg-muted">
            {parts.map((part) => (
              <li key={part.id} className="flex items-center gap-1.5">
                <span aria-hidden className={cn('size-2 rounded-full', part.tone)} />
                {part.name}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-3 text-sm">
        {MONEY_STEPS.filter((step) => !SHOWN.includes(step.id)).map((step) => (
          <div key={step.id} className="flex flex-col">
            <dt className="text-xs text-fg-muted">{step.name}</dt>
            <dd className="m-0 font-semibold tabular-nums">{formatMxn(line.steps[step.id])}</dd>
          </div>
        ))}
        <div className="flex flex-col">
          <dt className="text-xs text-fg-muted">{names.orders}</dt>
          <dd className="m-0 font-semibold tabular-nums">{line.steps.orders}</dd>
        </div>
      </dl>
    </div>
  );
}
