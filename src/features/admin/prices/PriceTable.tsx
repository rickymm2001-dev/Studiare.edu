// La tabla de un curso. Curso completo, unidades y clases con su muestra, su estatus, sus meses, la suma y su precio. Las
// cifras se cambian ahí mismo y se guardan juntas. En el teléfono cada renglón se parte en dos líneas
import { Eye, EyeOff, Sigma } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { fromAdmin } from '@/features/instructor/courseOrigin';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';
import { text } from '../courseAdminState';
import { statusTone, tableStyle } from '../tableStyles';
import {
  hiddenBy,
  moneyText,
  sampleState,
  sumDetail,
  type CourseSheet,
  type PriceRow,
} from './pricesModel';
import { rowName, sumHint, sumNote } from './priceText';

const copy = text.prices;
const cols = copy.columns;

const INDENT = { subject: '', block: 'sm:pl-8', lesson: 'sm:pl-14' } as const;

export interface PriceTableProps {
  sheet: CourseSheet;
  prices: Readonly<Record<string, string>>;
  months: Readonly<Record<string, string>>;
  /** Los renglones con un cambio sin guardar */
  changed: ReadonlySet<string>;
  /** Los renglones con algo que no se puede leer */
  invalid: ReadonlySet<string>;
  busy: boolean;
  onPrice: (key: string, value: string) => void;
  onMonths: (key: string, value: string) => void;
  onSample: (row: PriceRow, on: boolean) => void;
  onApprove: (row: PriceRow) => void;
  onShow: (row: PriceRow) => void;
  /** Sacar de la venta algo que hoy se puede comprar. Pide confirmación en la hoja */
  onStopSelling: (row: PriceRow) => void;
  /** Ocultar o mostrar una clase o una unidad */
  onVisible: (row: PriceRow, visible: boolean) => void;
}

export function PriceTable(props: PriceTableProps) {
  const { sheet } = props;
  return (
    <table className={cn(tableStyle.table, 'block sm:table')}>
      <caption className="sr-only">{copy.tableCaption(sheet.title)}</caption>
      <thead className={cn(tableStyle.head, 'sr-only sm:not-sr-only sm:table-header-group')}>
        <tr>
          <th scope="col" className={cn(tableStyle.th, 'w-full')}>
            {cols.name}
          </th>
          <th scope="col" className={cn(tableStyle.th, 'text-center')}>
            {cols.sample}
          </th>
          <th scope="col" className={cn(tableStyle.th, 'text-center')}>
            {cols.status}
          </th>
          <th scope="col" className={cn(tableStyle.th, 'text-center leading-tight')}>
            {cols.months}
            <span className="block font-normal">{cols.monthsUnit}</span>
          </th>
          <th scope="col" className={cn(tableStyle.th, 'text-center')}>
            {cols.sum}
          </th>
          <th scope="col" className={cn(tableStyle.th, 'text-center')}>
            {cols.price}
          </th>
        </tr>
      </thead>
      <tbody className={cn(tableStyle.body, 'block sm:table-row-group')}>
        {sheet.rows.map((row) => (
          <Row key={row.key} row={row} {...props} />
        ))}
      </tbody>
    </table>
  );
}

const cell =
  'border border-transparent border-b-line-strong bg-transparent px-1 text-right text-base text-fg tabular-nums placeholder:text-warning hover:border-line-strong focus-visible:border-indicator focus-visible:bg-surface focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 min-h-touch sm:min-h-6 sm:text-sm';

function Row({
  row,
  sheet,
  prices,
  months,
  changed,
  invalid,
  busy,
  onPrice,
  onMonths,
  onSample,
  onApprove,
  onShow,
  onStopSelling,
  onVisible,
}: PriceTableProps & { row: PriceRow }) {
  const name = rowName(row);
  const sample = sampleState(sheet, row);
  const detail = sumDetail(sheet, row, prices);
  const sum = detail?.amountMxn ?? null;
  const note = detail ? sumNote(detail) : null;
  const hidden = row.kind === 'subject' ? null : hiddenBy(sheet, row);
  const wrong = invalid.has(row.key);
  const touched = changed.has(row.key);
  // Una clase de muestra no se cobra aunque conserve un precio. Al quitarle la muestra lo recupera
  const gratis = row.free && !touched && !wrong;
  const td = 'block px-0 py-0 sm:table-cell sm:px-2 sm:py-0.5 sm:align-middle';
  return (
    <tr
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1 px-1 py-2 sm:table-row',
        row.status === 'pending' && 'bg-danger-soft/50',
        hidden !== null && 'bg-warning-soft',
        touched && 'bg-primary-soft',
      )}
    >
      <th
        scope="row"
        className={cn(
          'min-w-0 flex-1 basis-40 text-left font-normal text-fg sm:px-2 sm:py-1',
          INDENT[row.kind],
          row.kind !== 'lesson' && 'font-semibold sm:font-normal',
        )}
      >
        <Link
          to={
            row.kind === 'lesson'
              ? panelsLaneText.instructor.lessonPath(sheet.subjectId, row.targetId)
              : panelsLaneText.instructor.subjectPath(sheet.subjectId)
          }
          // Volver desde el curso regresa a Cursos y precios, aunque el admin también dé clases
          state={fromAdmin}
          aria-label={copy.openContentFor(name)}
          className="inline-flex min-h-touch items-center break-words hover:text-primary-ink hover:underline sm:min-h-6"
        >
          {name}
        </Link>
        {note ? <span className="block text-xs font-normal text-fg-muted">{note}</span> : null}
      </th>
      {/* En el teléfono el estatus va junto al nombre y lo demás baja a la segunda línea */}
      <td className={cn(td, 'order-2 basis-auto text-center sm:order-none')}>
        <label className="inline-flex min-h-touch items-center gap-2 sm:min-h-6">
          <SampleBox
            checked={sample}
            disabled={busy || (row.kind !== 'lesson' && !hasLessons(sheet, row))}
            label={copy.sampleFor(name)}
            onChange={(on) => {
              onSample(row, on);
            }}
          />
          <span aria-hidden className="text-sm text-fg-muted sm:hidden">
            {cols.sampleShort}
          </span>
        </label>
      </td>
      <td className={cn(td, 'order-1 text-center whitespace-nowrap sm:order-none')}>
        <span className="inline-flex items-center gap-3 sm:flex sm:justify-between">
          {hidden === null ? (
            <Status row={row} name={name} busy={busy} onApprove={onApprove} onShow={onShow} />
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-surface">
              <EyeOff aria-hidden className="size-3.5 shrink-0" />
              {hidden === 'unit' ? copy.hiding.withUnit : copy.hiding.badge}
            </span>
          )}
          <HideButton row={row} name={name} hidden={hidden} busy={busy} onVisible={onVisible} />
          {hidden === null && onSale(row) ? (
            <button
              type="button"
              disabled={busy}
              aria-label={copy.selling.stopFor(name)}
              onClick={() => {
                onStopSelling(row);
              }}
              className="inline-flex min-h-touch cursor-pointer items-center rounded-full border border-line-strong px-2.5 text-xs font-semibold text-fg-muted hover:bg-muted hover:text-fg disabled:opacity-60 sm:min-h-6"
            >
              {copy.selling.stop}
            </button>
          ) : null}
        </span>
      </td>
      <td className={cn(td, 'order-3 text-center sm:order-none')}>
        <span className="inline-flex items-center gap-1">
          <input
            aria-label={copy.monthsFor(name)}
            inputMode="numeric"
            autoComplete="off"
            disabled={busy}
            value={months[row.key] ?? ''}
            aria-invalid={wrong ? true : undefined}
            onChange={(event) => {
              onMonths(row.key, event.target.value);
            }}
            className={cn(cell, 'w-10 text-center', wrong && 'border-danger')}
          />
          <span aria-hidden className="text-sm text-fg-muted sm:hidden">
            {cols.monthsShort}
          </span>
        </span>
      </td>
      <td className={cn(td, 'order-4 text-center sm:order-none')}>
        {row.kind === 'lesson' ? null : (
          <button
            type="button"
            disabled={busy || sum === null}
            aria-label={copy.useSumFor(name)}
            title={detail ? sumHint(detail) : undefined}
            onClick={() => {
              if (sum !== null) onPrice(row.key, moneyText(sum));
            }}
            className="flex h-touch items-center justify-center gap-1 rounded-full px-2 text-sm text-fg hover:bg-primary-soft disabled:opacity-40 sm:mx-auto sm:size-6 sm:px-0"
          >
            <Sigma aria-hidden className="size-4 sm:size-3.5" />
            <span aria-hidden className="sm:hidden">
              {cols.sum}
            </span>
          </button>
        )}
      </td>
      <td className={cn(td, 'order-5 ml-auto text-right whitespace-nowrap sm:order-none')}>
        <input
          aria-label={copy.priceFor(name)}
          data-price-key={row.key}
          inputMode="decimal"
          autoComplete="off"
          disabled={busy}
          placeholder={row.free ? copy.samplePrice : copy.noPrice}
          value={gratis ? '' : (prices[row.key] ?? '')}
          readOnly={gratis}
          title={gratis ? copy.sampleNoPrice : undefined}
          aria-invalid={wrong ? true : undefined}
          onChange={(event) => {
            onPrice(row.key, event.target.value);
          }}
          className={cn(
            cell,
            'w-20',
            row.free && 'placeholder:text-fg-muted',
            touched && 'font-bold',
            wrong && 'border-danger',
          )}
        />
        <span aria-hidden className="pl-3">
          {copy.currency}
        </span>
      </td>
    </tr>
  );
}

/** Hoy se puede comprar. Publicado, con precio vigente y con su producto a la vista en la tienda */
const onSale = (row: PriceRow) =>
  row.status === 'published' && row.product?.visible === true && row.currentMxn !== null;

const hasLessons = (sheet: CourseSheet, row: PriceRow) =>
  sheet.rows.some(
    (item) => item.kind === 'lesson' && (row.kind === 'subject' || item.blockKey === row.key),
  );

/** Muestra de una clase, o de todas las de una unidad. Con algunas sí y otras no, la casilla sale a medias */
function SampleBox({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean | 'mixed';
  disabled: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = checked === 'mixed';
  }, [checked]);
  return (
    <input
      ref={box}
      type="checkbox"
      aria-label={label}
      disabled={disabled}
      checked={checked === true}
      onChange={(event) => {
        onChange(event.target.checked);
      }}
      className="size-5 accent-primary-ink sm:size-3.5"
    />
  );
}

/**
 * Ocultar o mostrar, de un clic. El curso completo tiene su interruptor arriba, y una clase de una unidad oculta se
 * muestra desde su unidad. Lo que todavía no se aprueba nadie lo ve, así que no se oculta
 */
function HideButton({
  row,
  name,
  hidden,
  busy,
  onVisible,
}: {
  row: PriceRow;
  name: string;
  hidden: 'self' | 'unit' | null;
  busy: boolean;
  onVisible: (row: PriceRow, visible: boolean) => void;
}) {
  if (row.kind === 'subject' || hidden === 'unit') return null;
  if (row.status !== 'published' && row.status !== 'hidden') return null;
  const show = hidden !== null;
  const Icon = show ? Eye : EyeOff;
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={show ? copy.hiding.showFor(name) : copy.hiding.hideFor(name)}
      onClick={() => {
        onVisible(row, show);
      }}
      className={cn(
        'inline-flex min-h-touch cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-semibold disabled:opacity-60 sm:min-h-6',
        show
          ? 'border-warning bg-surface text-fg hover:bg-muted'
          : 'border-line-strong text-fg-muted hover:bg-muted hover:text-fg',
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {show ? copy.hiding.show : copy.hiding.hide}
    </button>
  );
}

function Status({
  row,
  name,
  busy,
  onApprove,
  onShow,
}: {
  row: PriceRow;
  name: string;
  busy: boolean;
  onApprove: (row: PriceRow) => void;
  onShow: (row: PriceRow) => void;
}) {
  const action =
    'min-h-touch underline-offset-2 hover:underline disabled:opacity-60 sm:min-h-6 cursor-pointer';
  if (row.status === 'pending') {
    return (
      <button
        type="button"
        disabled={busy}
        aria-label={copy.approveFor(name)}
        title={copy.approveHint}
        onClick={() => {
          onApprove(row);
        }}
        className={cn(action, 'underline decoration-dotted', statusTone.bad)}
      >
        {copy.statusNames.pending}
      </button>
    );
  }
  // Con precio y escondido de la tienda no se puede comprar. Un clic lo regresa
  if (row.status === 'published' && row.product?.visible === false && row.currentMxn !== null) {
    return (
      <button
        type="button"
        disabled={busy}
        aria-label={copy.showFor(name)}
        title={copy.showHint}
        onClick={() => {
          onShow(row);
        }}
        className={cn(action, 'underline decoration-dotted', statusTone.warn)}
      >
        {copy.statusNames.offStore}
      </button>
    );
  }
  return (
    <span className={row.status === 'published' ? 'text-fg' : 'text-fg-muted'}>
      {copy.statusNames[row.status]}
    </span>
  );
}
