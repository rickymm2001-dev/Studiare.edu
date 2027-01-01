// La tabla de un curso. Curso completo, unidades y clases con su muestra, su estatus, si está en venta, sus meses, la suma y su
// precio. Las unidades se abren y se cierran. Las cifras se cambian ahí mismo y se guardan juntas, y lo que se usa poco va en
// el menú del renglón. En el teléfono cada renglón son dos líneas, siempre iguales. Arriba el nombre, el estatus y el menú.
// Abajo la muestra, los meses y el precio, que va a la derecha. En venta y la suma se van al menú
import { Check, ChevronRight, ExternalLink, Eye, EyeOff, Sigma, Store } from 'lucide-react';
import { useEffect, useId, useRef, type ComponentProps } from 'react';
import { Link } from 'react-router';
import { fromAdmin } from '@/features/instructor/courseOrigin';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';
import { Menu, MenuCheckItem, MenuItem } from '@/ui/components/menu';
import { Switch } from '@/ui/components/switch';
import { text } from '../courseAdminState';
import { afterMenu } from './afterMenu';
import { MoreButton } from './MoreButton';
import {
  hiddenBy,
  moneyText,
  restingMoney,
  sampleState,
  sumDetail,
  type CourseSheet,
  type PriceRow,
} from './pricesModel';
import { rowName, sumHint, sumNote } from './priceText';
import { useRestingBox } from './useRestingBox';

const copy = text.prices;
const cols = copy.columns;

export interface PriceTableProps {
  sheet: CourseSheet;
  prices: Readonly<Record<string, string>>;
  months: Readonly<Record<string, string>>;
  /** Los renglones con un cambio sin guardar */
  changed: ReadonlySet<string>;
  /** Los renglones con algo que no se puede leer */
  invalid: ReadonlySet<string>;
  /** Las unidades cerradas, con sus clases guardadas */
  folded: ReadonlySet<string>;
  busy: boolean;
  onFold: (key: string) => void;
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

const th = 'px-1.5 py-2 text-center font-semibold whitespace-nowrap';

export function PriceTable(props: PriceTableProps) {
  const { sheet, folded, invalid } = props;
  // Una unidad con algo por corregir no se queda cerrada, porque el aviso no se vería
  const closed = (unit: string) =>
    folded.has(unit) && !sheet.rows.some((row) => row.blockKey === unit && invalid.has(row.key));
  return (
    <table className="block w-full text-left text-sm sm:table">
      <caption className="sr-only">{copy.tableCaption(sheet.title)}</caption>
      <thead className="sr-only bg-muted text-fg-muted sm:not-sr-only sm:sticky sm:top-0 sm:z-10 sm:table-header-group">
        <tr>
          <th scope="col" className={cn(th, 'w-full pl-3 text-left')}>
            {cols.name}
          </th>
          <th scope="col" className={th}>
            {cols.sample}
          </th>
          <th scope="col" className={cn(th, 'text-left')}>
            {cols.status}
          </th>
          <th scope="col" className={th}>
            {cols.onSale}
          </th>
          <th scope="col" className={th}>
            {cols.months}
          </th>
          <th scope="col" className={th}>
            {cols.sum}
          </th>
          <th scope="col" className={cn(th, 'text-right')}>
            {cols.price}
          </th>
          <th scope="col" className={cn(th, 'pr-2')}>
            <span className="sr-only">{cols.more}</span>
          </th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-line sm:table-row-group">
        {sheet.rows
          .filter((row) => row.blockKey === null || !closed(row.blockKey))
          .map((row) => (
            <Row
              key={row.key}
              row={row}
              open={row.kind === 'block' ? !closed(row.key) : null}
              {...props}
            />
          ))}
      </tbody>
    </table>
  );
}

/** La casilla de un precio. En reposo se lee con miles y centavos, y al entrar queda el número limpio para cambiarlo */
function PriceInput({
  value,
  ...props
}: Omit<ComponentProps<'input'>, 'value'> & { value: string }) {
  const { ref, editing, onFocus, onBlur } = useRestingBox();
  return (
    <input
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      {...props}
      value={editing ? value : restingMoney(value)}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  );
}

const cell =
  'rounded-sm border border-line-strong bg-surface px-1.5 text-right text-base text-fg tabular-nums placeholder:text-warning hover:border-indicator focus-visible:border-indicator focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 min-h-touch sm:min-h-7 sm:text-sm';

/** Lo que hay en una unidad cerrada, para saber si vale la pena abrirla. Dice también lo que se guardaría sin estar a la vista */
function unitSummary(sheet: CourseSheet, unit: string, changed: ReadonlySet<string>): string {
  const lessons = sheet.rows.filter((row) => row.blockKey === unit);
  const pending = lessons.filter((row) => row.status === 'pending').length;
  const missing = lessons.filter(
    (row) => row.status === 'published' && !row.free && row.currentMxn === null,
  ).length;
  const unsaved = lessons.filter((row) => changed.has(row.key)).length;
  return [
    copy.units.lessons(lessons.length),
    pending > 0 ? copy.status.pending(pending) : null,
    missing > 0 ? copy.status.missing(missing) : null,
    unsaved > 0 ? copy.units.unsaved(unsaved) : null,
  ]
    .filter(Boolean)
    .join(' • ');
}

function Row({
  row,
  open,
  sheet,
  prices,
  months,
  changed,
  invalid,
  busy,
  onFold,
  onPrice,
  onMonths,
  onSample,
  onApprove,
  onShow,
  onStopSelling,
  onVisible,
}: PriceTableProps & { row: PriceRow; open: boolean | null }) {
  const saleId = useId();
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
  const content =
    row.kind === 'lesson'
      ? panelsLaneText.instructor.lessonPath(sheet.subjectId, row.targetId)
      : panelsLaneText.instructor.subjectPath(sheet.subjectId);
  const td = 'block px-0 py-0 sm:table-cell sm:px-1.5 sm:py-1 sm:align-middle';
  return (
    <tr
      className={cn(
        // El renglón vacío de after parte las dos líneas del teléfono en el mismo lugar siempre
        "flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 after:order-2 after:basis-full after:content-[''] sm:table-row sm:after:hidden",
        row.kind === 'subject' && 'bg-panel',
        row.status === 'pending' && 'bg-warning-soft/60',
        hidden !== null && 'bg-warning-soft',
        touched && 'bg-primary-soft',
      )}
    >
      <th
        scope="row"
        className={cn(
          'min-w-0 flex-1 basis-0 text-left font-normal text-fg sm:py-1 sm:pr-1.5 sm:pl-3',
          row.kind === 'lesson' ? 'sm:pl-11' : 'font-semibold',
        )}
      >
        <span className="flex min-w-0 items-center gap-1">
          {open === null ? null : (
            <button
              type="button"
              aria-expanded={open}
              aria-label={copy.units.toggle(name)}
              onClick={() => {
                onFold(row.key);
              }}
              className="grid size-touch shrink-0 cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg max-sm:-ml-3 sm:size-7"
            >
              <ChevronRight
                aria-hidden
                className={cn('size-4 transition-transform', open && 'rotate-90')}
              />
            </button>
          )}
          <span className="min-w-0">
            <Link
              to={content}
              // Volver desde el curso regresa a Cursos y precios, aunque el admin también dé clases
              state={fromAdmin}
              aria-label={copy.openContentFor(name)}
              className="inline-flex min-h-touch items-center wrap-anywhere hover:text-primary-ink hover:underline sm:min-h-6"
            >
              {name}
            </Link>
            {/* En el teléfono el nombre mide lo que un dedo, así que lo de abajo sube para quedar pegado a él */}
            {note ? (
              <span className="block text-xs font-normal text-fg-muted max-sm:-mt-2.5">{note}</span>
            ) : null}
            {open === false ? (
              <span
                className={cn('block text-xs font-normal text-fg-muted', !note && 'max-sm:-mt-2.5')}
              >
                {unitSummary(sheet, row.key, changed)}
              </span>
            ) : null}
          </span>
        </span>
      </th>
      {/* En el teléfono el estatus y el menú van junto al nombre y lo demás baja a la segunda línea */}
      <td className={cn(td, 'order-3 text-center sm:order-none')}>
        <label className="inline-flex min-h-touch items-center gap-1.5 sm:min-h-6">
          <SampleBox
            checked={sample}
            disabled={busy || (row.kind !== 'lesson' && !hasLessons(sheet, row))}
            label={copy.sampleFor(name)}
            onChange={(on) => {
              onSample(row, on);
            }}
          />
          <span aria-hidden className="text-xs text-fg-muted sm:hidden">
            {cols.sample}
          </span>
        </label>
      </td>
      <td className={cn(td, 'order-1 whitespace-nowrap sm:order-none')}>
        <Status row={row} name={name} hidden={hidden} busy={busy} onApprove={onApprove} />
      </td>
      {/* En el teléfono va en el menú. El estatus ya dice si está fuera de la tienda */}
      <td className={cn(td, 'text-center max-sm:hidden')}>
        {sellable(row) && hidden === null ? (
          <span className="inline-flex items-center align-middle">
            <span id={saleId} className="sr-only">
              {copy.onSaleFor(name)}
            </span>
            <Switch
              labelledBy={saleId}
              checked={row.product?.visible === true}
              disabled={busy}
              onChange={(on) => {
                if (on) onShow(row);
                else onStopSelling(row);
              }}
            />
          </span>
        ) : null}
      </td>
      <td className={cn(td, 'order-4 text-center sm:order-none')}>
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
          <span aria-hidden className="text-xs text-fg-muted sm:hidden">
            {cols.monthsShort}
          </span>
        </span>
      </td>
      <td className={cn(td, 'text-center max-sm:hidden')}>
        {row.kind === 'lesson' ? null : (
          <button
            type="button"
            disabled={busy || sum === null}
            aria-label={copy.useSumFor(name)}
            title={detail ? sumHint(detail) : undefined}
            onClick={() => {
              if (sum !== null) onPrice(row.key, moneyText(sum));
            }}
            className="mx-auto grid size-7 cursor-pointer place-items-center rounded-full text-fg hover:bg-primary-soft disabled:cursor-default disabled:opacity-40"
          >
            <Sigma aria-hidden className="size-4" />
          </button>
        )}
      </td>
      <td className={cn(td, 'order-5 ml-auto text-right sm:order-none sm:ml-0')}>
        <PriceInput
          aria-label={copy.priceFor(name)}
          data-price-key={row.key}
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
            'w-22',
            row.free && 'placeholder:text-fg-muted',
            touched && 'font-bold',
            wrong && 'border-danger',
          )}
        />
      </td>
      <td className={cn(td, 'order-2 sm:order-none sm:pr-2')}>
        <RowMenu
          row={row}
          name={name}
          content={content}
          hidden={hidden}
          busy={busy}
          onSale={sellable(row) && hidden === null ? row.product?.visible === true : null}
          onSaleChange={(on) => {
            if (on) onShow(row);
            else onStopSelling(row);
          }}
          onSum={
            sum === null
              ? undefined
              : () => {
                  onPrice(row.key, moneyText(sum));
                }
          }
          onApprove={onApprove}
          onVisible={onVisible}
        />
      </td>
    </tr>
  );
}

/** Ya tiene con qué venderse. Publicado, con precio vigente y con su producto, a la vista o no en la tienda */
const sellable = (row: PriceRow) =>
  row.status === 'published' && row.product !== null && row.currentMxn !== null;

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
      className="size-5 accent-primary-ink sm:size-4"
    />
  );
}

/**
 * Lo que se usa poco de un renglón. Ver su contenido, aprobarlo, y ocultarlo o mostrarlo. El curso completo tiene su
 * interruptor arriba, y una clase de una unidad oculta se muestra desde su unidad. Lo que todavía no se aprueba nadie lo
 * ve, así que no se oculta. En el teléfono trae además En venta y la suma, que ahí no tienen columna
 */
function RowMenu({
  row,
  name,
  content,
  hidden,
  busy,
  onSale,
  onSaleChange,
  onSum,
  onApprove,
  onVisible,
}: {
  row: PriceRow;
  name: string;
  content: string;
  hidden: 'self' | 'unit' | null;
  busy: boolean;
  /** Si hoy se vende. null si todavía no hay con qué */
  onSale: boolean | null;
  onSaleChange: (on: boolean) => void;
  /** Ponerle la suma de sus clases. Sin nada que sumar no sale */
  onSum: (() => void) | undefined;
  onApprove: (row: PriceRow) => void;
  onVisible: (row: PriceRow, visible: boolean) => void;
}) {
  const canHide =
    row.kind !== 'subject' &&
    hidden !== 'unit' &&
    (row.status === 'published' || row.status === 'hidden');
  const show = hidden !== null;
  const Icon = show ? Eye : EyeOff;
  return (
    <Menu trigger={<MoreButton label={copy.rowMenu(name)} busy={busy} className="sm:size-7" />}>
      {row.status === 'pending' ? (
        <MenuItem
          onSelect={() => {
            onApprove(row);
          }}
        >
          <Check aria-hidden />
          {copy.approve}
        </MenuItem>
      ) : null}
      {onSale === null ? null : (
        <MenuCheckItem
          className="sm:hidden"
          checked={onSale}
          onCheckedChange={(on) => {
            afterMenu(() => {
              onSaleChange(on);
            });
          }}
        >
          <Store aria-hidden />
          {cols.onSale}
        </MenuCheckItem>
      )}
      {onSum ? (
        <MenuItem className="sm:hidden" aria-label={copy.useSumFor(name)} onSelect={onSum}>
          <Sigma aria-hidden />
          {copy.sum.menu}
        </MenuItem>
      ) : null}
      {canHide ? (
        <MenuItem
          aria-label={show ? copy.hiding.showFor(name) : copy.hiding.hideFor(name)}
          onSelect={() => {
            onVisible(row, show);
          }}
        >
          <Icon aria-hidden />
          {show ? copy.hiding.show : copy.hiding.hide}
        </MenuItem>
      ) : null}
      <MenuItem asChild>
        <Link to={content} state={fromAdmin}>
          <ExternalLink aria-hidden />
          {copy.openContent}
        </Link>
      </MenuItem>
    </Menu>
  );
}

const pill =
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap';

/** El estatus con su punto. Lo normal va sin fondo para que solo resalte lo que pide algo */
function Status({
  row,
  name,
  hidden,
  busy,
  onApprove,
}: {
  row: PriceRow;
  name: string;
  hidden: 'self' | 'unit' | null;
  busy: boolean;
  onApprove: (row: PriceRow) => void;
}) {
  if (hidden !== null) {
    return (
      <span className={cn(pill, 'bg-surface text-warning')}>
        <EyeOff aria-hidden className="size-3.5 shrink-0" />
        {hidden === 'unit' ? copy.hiding.withUnit : copy.hiding.badge}
      </span>
    );
  }
  if (row.status === 'pending') {
    return (
      <button
        type="button"
        // Apagado perdería el foco, y si la base no la aprueba hay que volver a encontrarlo
        aria-disabled={busy ? true : undefined}
        aria-label={copy.approveFor(name)}
        title={copy.approveHint}
        onClick={() => {
          if (!busy) onApprove(row);
        }}
        className={cn(
          pill,
          'min-h-touch cursor-pointer border border-warning bg-surface text-warning hover:bg-warning-soft aria-disabled:cursor-default aria-disabled:opacity-60 sm:min-h-6',
        )}
      >
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />
        {copy.statusNames.pending}
      </button>
    );
  }
  // Con precio y escondido de la tienda no se puede comprar. Su interruptor lo regresa
  const offStore = sellable(row) && row.product?.visible === false;
  const published = row.status === 'published' && !offStore;
  return (
    <span className={cn(pill, 'px-0', published ? 'text-fg' : 'text-fg-muted')}>
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full',
          published ? 'bg-success' : offStore ? 'bg-warning' : 'bg-line-strong',
        )}
      />
      {offStore ? copy.statusNames.offStore : copy.statusNames[row.status]}
    </span>
  );
}
