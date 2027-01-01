// Las cuatro cifras de Resumen en una sola superficie. Los alumnos y las ventas se leen por separado, así que si una falla
// la otra sigue. El mes que corre va a la mitad y por eso no se dice si sube o baja, se dice en cuánto cerró el anterior
import { Coins, Receipt, Users, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { Skeleton } from '@/ui/components/skeleton';
import { StatCell, StatPanel } from '@/ui/components/stat-panel';
import type { HomeSales, HomeStudents } from './homeData';
import type { Reading } from './useReading';

const text = panelHomeText.instructor.figures;
const card = panelFrameText.card;

const monthFormat = new Intl.DateTimeFormat('es-MX', { month: 'long', timeZone: 'UTC' });
/** El nombre de un mes AAAA-MM */
const monthName = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));

interface Cell {
  label: string;
  value: ReactNode;
  caption: ReactNode;
}

export function Figures({
  students,
  sales,
}: {
  students: Reading<HomeStudents>;
  sales: Reading<HomeSales>;
}) {
  const month = sales.state.status === 'ready' ? monthName(sales.state.value.month) : null;
  const ordersLabel = text.orders(month ?? text.thisMonth);
  return (
    <StatPanel label={text.label} quad>
      <FigureCell
        icon={<Users />}
        name={text.students}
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
        reading={sales}
        cell={({ orders, grossMxn, last }) => ({
          label: ordersLabel,
          value: orders.toLocaleString('es-MX'),
          caption: last
            ? text.closed(monthName(last.month), last.orders.toLocaleString('es-MX'))
            : orders === 0 && grossMxn === 0
              ? text.noSales
              : null,
        })}
      />
      <FigureCell
        icon={<Wallet />}
        name={text.gross}
        reading={sales}
        quiet
        cell={({ grossMxn, last }) => ({
          label: text.gross,
          value: formatMxn(grossMxn),
          caption: last ? text.closed(monthName(last.month), formatMxn(last.grossMxn)) : null,
        })}
      />
      <FigureCell
        icon={<Coins />}
        name={text.balance(month ?? text.thisMonth)}
        reading={sales}
        quiet
        cell={(value) => balanceCell(value, text.balance(monthName(value.month)))}
      />
    </StatPanel>
  );
}

function balanceCell({ share, last }: HomeSales, label: string): Cell {
  if (share === 'pending') return { label, value: text.pendingValue, caption: text.pending };
  if (share === 'missing') return { label, value: text.noData, caption: text.onlyGross };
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
  cell,
}: {
  icon: ReactNode;
  /** El nombre de la cifra mientras no se lee */
  name: string;
  reading: Reading<T>;
  /** Otra celda con la misma lectura ya ofrece Reintentar y avisa de la falla */
  quiet?: boolean;
  cell: (value: T) => Cell;
}) {
  if (state.status === 'ready') {
    const { label, value, caption } = cell(state.value);
    return <StatCell icon={icon} label={label} value={value} caption={caption} phoneIcon={false} />;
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
