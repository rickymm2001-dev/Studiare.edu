// Las cuatro cifras de Resumen en una sola superficie. Los alumnos y las ventas se leen por separado, así que si una falla
// la otra sigue. El mes que corre va a la mitad y por eso no se dice si sube o baja, se dice en cuánto cerró el anterior. En
// los primeros días del mes se voltean, con el que cerró en grande y el que corre abajo. Cada cifra lleva a su apartado
import { Coins, Receipt, Users, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import { sectionPath } from '@/features/shared/panels/panelSections';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Skeleton } from '@/ui/components/skeleton';
import { StatCell, StatPanel } from '@/ui/components/stat-panel';
import type { HomeSales, HomeStudents } from './homeData';
import type { Reading } from './useReading';

const text = panelHomeText.instructor.figures;
const card = panelFrameText.card;
const studentsPath = sectionPath(panelsNav.paths.instructor, panelsNav.instructorPanels.students);
const salesPath = sectionPath(panelsNav.paths.instructor, panelsNav.instructorPanels.sales);

const monthFormat = new Intl.DateTimeFormat('es-MX', { month: 'long', timeZone: 'UTC' });
/** El nombre de un mes AAAA-MM */
const monthName = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));

interface Cell {
  label: string;
  value: ReactNode;
  caption: ReactNode;
}

type ClosedMonth = NonNullable<HomeSales['last']>;
/** El mes que cerró, si es el que va en grande. Uno sin una sola compra no desplaza al que corre */
const leading = ({ justStarted, last }: HomeSales): ClosedMonth | null =>
  justStarted && last !== null && last.orders > 0 ? last : null;

export function Figures({
  students,
  sales,
}: {
  students: Reading<HomeStudents>;
  sales: Reading<HomeSales>;
}) {
  const ready = sales.state.status === 'ready' ? sales.state.value : null;
  const month = ready === null ? text.thisMonth : monthName((leading(ready) ?? ready).month);
  const ordersLabel = text.orders(month);
  return (
    <StatPanel label={text.label} quad className="overflow-hidden">
      <FigureCell
        icon={<Users />}
        name={text.students}
        to={studentsPath}
        reading={students}
        cell={({ total, more, ending }) => ({
          label: text.students,
          value: more ? text.studentsMore(total) : total.toLocaleString('es-MX'),
          caption:
            total === 0 ? text.noStudents : ending > 0 ? text.ending(ending) : text.noneEnding,
        })}
      />
      <FigureCell
        icon={<Receipt />}
        name={ordersLabel}
        to={salesPath}
        reading={sales}
        cell={(value) => ({
          label: ordersLabel,
          ...pair(
            value,
            ({ orders }) => orders.toLocaleString('es-MX'),
            value.orders === 0 && value.grossMxn === 0 ? text.noSales : null,
          ),
        })}
      />
      <FigureCell
        icon={<Wallet />}
        name={text.gross}
        to={salesPath}
        reading={sales}
        quiet
        cell={(value) => ({
          label: text.gross,
          ...pair(value, ({ grossMxn }) => formatMxn(grossMxn)),
        })}
      />
      <FigureCell
        icon={<Coins />}
        name={text.balance(month)}
        to={salesPath}
        reading={sales}
        quiet
        cell={(value) => balanceCell(value, text.balance(month))}
      />
    </StatPanel>
  );
}

/** La cifra grande y su línea de abajo, entre el mes que corre y el que cerró */
function pair(
  sales: HomeSales,
  show: (month: { orders: number; grossMxn: number }) => string,
  empty: string | null = null,
): Pick<Cell, 'value' | 'caption'> {
  const first = leading(sales);
  if (first)
    return { value: show(first), caption: text.running(monthName(sales.month), show(sales)) };
  const { last } = sales;
  return {
    value: show(sales),
    caption: last ? text.closed(monthName(last.month), show(last)) : empty,
  };
}

function balanceCell(sales: HomeSales, label: string): Cell {
  const { share, last, month } = sales;
  const first = leading(sales);
  if (share === 'missing') return { label, value: text.noData, caption: text.onlyGross };
  if (first) {
    if (first.balanceMxn === null)
      return { label, value: text.pendingValue, caption: text.pending };
    return {
      label,
      value: formatMxn(first.balanceMxn),
      caption:
        share === 'pending' ? null : text.running(monthName(month), formatMxn(share.balanceMxn)),
    };
  }
  if (share === 'pending') return { label, value: text.pendingValue, caption: text.pending };
  return {
    label,
    value: formatMxn(share.balanceMxn),
    caption:
      last && last.balanceMxn !== null
        ? text.closed(monthName(last.month), formatMxn(last.balanceMxn))
        : null,
  };
}

function FigureCell<T>({
  icon,
  name,
  reading: { state, retry },
  quiet = false,
  to,
  cell,
}: {
  icon: ReactNode;
  /** El nombre de la cifra mientras no se lee */
  name: string;
  reading: Reading<T>;
  /** Otra celda con la misma lectura ya ofrece Reintentar y avisa de la falla */
  quiet?: boolean;
  /** El apartado donde se ve el detalle */
  to: string;
  cell: (value: T) => Cell;
}) {
  if (state.status === 'ready') {
    const { label, value, caption } = cell(state.value);
    return (
      <StatCell
        icon={icon}
        label={label}
        value={value}
        caption={caption}
        phoneIcon={false}
        to={to}
      />
    );
  }
  return (
    <StatCell
      icon={icon}
      label={name}
      phoneIcon={false}
      value={
        state.status === 'loading' ? (
          <span role={quiet ? undefined : 'status'} className="flex h-7 items-center">
            <Skeleton className="w-20" />
            {quiet ? null : <span className="sr-only">{card.loading(name)}</span>}
          </span>
        ) : (
          <span className="text-fg-muted">{text.noData}</span>
        )
      }
      caption={
        state.status === 'missing' ? (
          card.missing
        ) : state.status === 'failed' && !quiet ? (
          <span role="alert" className="text-danger">
            {card.failed}
          </span>
        ) : null
      }
    >
      {state.status === 'failed' && !quiet ? (
        <button
          type="button"
          onClick={retry}
          aria-label={card.retryFor(name)}
          className="inline-flex min-h-touch items-center text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {card.retry}
        </button>
      ) : null}
    </StatCell>
  );
}
