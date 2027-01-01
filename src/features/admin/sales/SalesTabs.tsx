// Ventas de Administración en una sola barra de cinco pestañas. Por resolver, Compras, Devoluciones, Facturas y Pagos, que
// es lo que se le paga a instructores y promotores. Pagos sigue en ?tab=pagos, con su título y su bandera en panelMap.ts.
// Las otras cuatro eran una sola pestaña y ahora van en ?ver=, para que los enlaces guardados sigan abriendo Ventas. Cada
// una baja al abrirse y se queda puesta. Un enlace a una compra, que la lleva en el estado de la navegación, abre Compras
import { lazy, Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PanelPlaceContext, type PanelPlaceValue } from '@/features/shared/panels/panelPlace';
import { lineKeyOf, SECTION_CARD } from '@/features/shared/panels/panelSections';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { Tabs } from '@/ui/components/tabs';
import { LoadingState } from '@/ui/states/states';
import { text as adminText } from '../courseAdminState';
import { usePanelTarget } from '../panelTarget';
import { courseRefundsApi, groupRefunds, type CourseRefundsApi } from './refundsApi';
import { useRefundQueue, type QueueState } from './useRefundQueue';
import { useRefundRule, type ReadSettings } from './useRefundRule';
import { usePendingInvoices } from './useInvoiceDesk';

const PendingBoard = lazy(async () => ({ default: (await import('./PendingBoard')).PendingBoard }));
const SalesPanel = lazy(async () => ({ default: (await import('../SalesPanel')).SalesPanel }));
const RefundsSection = lazy(async () => ({
  default: (await import('../RefundsSection')).RefundsSection,
}));
const InvoicesView = lazy(async () => ({ default: (await import('./InvoicesView')).InvoicesView }));
const PaymentsTab = lazy(async () => ({
  default: (await import('../payments/PaymentsTab')).PaymentsTab,
}));

const ids = panelsNav.adminTabs.sales;
const copy = adminText.salesDesk;
const VIEW_PARAM = 'ver';
/** El lado de Pagos (payments/PaymentsTab.tsx), que fuera de ahí no dice nada */
const PAYMENTS_SIDE = 'de';
const VIEWS = ['resolver', 'compras', 'devoluciones', 'facturas'] as const;
type View = (typeof VIEWS)[number];
const PAYMENTS = 'pagos';
type Tab = View | typeof PAYMENTS;

// En el teléfono las cinco no caben de lado y las últimas quedaban cortadas o fuera de la vista. Ahí van en renglones, todas
// a la vista, y la elegida lleva su propio fondo en lugar de la marca que se desliza
const PHONE_GRID = cn(
  'max-sm:grid max-sm:self-stretch max-sm:rounded-lg max-sm:grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]',
  'max-sm:[&>span]:hidden max-sm:[&>button]:justify-center max-sm:[&>button]:rounded-md max-sm:[&>button]:px-1',
  'max-sm:[&>[data-state=active]]:bg-surface max-sm:[&>[data-state=active]]:shadow-card dark:max-sm:[&>[data-state=active]]:bg-primary-soft-hover',
);

function tabOf(search: string, toOrder: boolean): Tab {
  const params = new URLSearchParams(search);
  if (params.get(TAB_PARAM) === ids.payments) return PAYMENTS;
  const wanted = params.get(VIEW_PARAM);
  return VIEWS.find((view) => view === wanted) ?? (toOrder ? 'compras' : 'resolver');
}

function searchFor(tab: Tab, search: string): string {
  const params = new URLSearchParams(search);
  params.delete(TAB_PARAM);
  params.delete(VIEW_PARAM);
  if (tab === PAYMENTS) params.set(TAB_PARAM, ids.payments);
  else {
    params.delete(PAYMENTS_SIDE);
    if (tab !== 'resolver') params.set(VIEW_PARAM, tab);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** Cuántas cosas esperan a alguien. undefined mientras no se sabe */
function toSolve(state: QueueState): number | undefined {
  if (state.status !== 'ready') return undefined;
  const { pending, approved, transfers } = groupRefunds(state.rows);
  return pending.length + approved.length + transfers.length + state.incidents.length;
}

interface SalesSources {
  /** Las pruebas ponen las suyas */
  refunds?: CourseRefundsApi;
  readSettings?: ReadSettings;
}

export function SalesTabs(sources: SalesSources) {
  const place = use(PanelPlaceContext);
  return place ? <PlaceTabs place={place} {...sources} /> : null;
}

function PlaceTabs({
  place,
  refunds = courseRefundsApi,
  readSettings,
}: SalesSources & { place: PanelPlaceValue }) {
  const { section, visit, hidden, keepVisited, lines } = place;
  const { search } = useLocation();
  const navigate = useNavigate();
  const recount = useRecount();
  const { target, key } = usePanelTarget();
  const orderId = target?.orderId;
  const asked = tabOf(search, orderId !== undefined);
  const [shown, setShown] = useState<Tab>(asked);
  // Escondido se queda en la que estaba, porque la dirección es de otro apartado
  const tab = hidden ? shown : asked;
  if (tab !== shown) setShown(tab);
  // Regresar a la pestaña, o al apartado con ella abierta, cuenta como otra visita
  const [seen, setSeen] = useState('');
  const [visits, setVisits] = useState<Readonly<Partial<Record<Tab, number>>>>({});
  const opening = `${String(visit)} ${tab}`;
  if (!hidden && opening !== seen) {
    setSeen(opening);
    setVisits((before) => ({ ...before, [tab]: (before[tab] ?? 0) + 1 }));
  }
  // La compra que se pidió se queda puesta al pasar a otra pestaña, y Compras solo cambia cuando está a la vista
  const wanted = { id: orderId, key: orderId === undefined ? 'todas' : key };
  const [order, setOrder] = useState(wanted);
  if (!hidden && tab === 'compras' && order.key !== wanted.key) setOrder(wanted);

  const [changes, setChanges] = useState(0);
  const changed = () => {
    setChanges((value) => value + 1);
    recount();
  };
  const queue = useRefundQueue(refunds, recount);
  const rule = useRefundRule(readSettings);
  const invoices = usePendingInvoices(changes);

  // Al volver a las que salen de la misma lista se lee otra vez, sin quitar lo que se ve
  const { refresh } = queue;
  const reading = tab === 'resolver' || tab === 'devoluciones';
  const readAt = useRef(opening);
  useEffect(() => {
    if (hidden || readAt.current === opening) return;
    readAt.current = opening;
    if (reading) refresh();
  }, [hidden, reading, opening, refresh]);

  const go = (next: Tab) => {
    void navigate({ search: searchFor(next, search) });
  };
  const seeToSolve = () => {
    go('resolver');
  };
  const payments = section.tabs?.find((item) => item.id === ids.payments);
  const line = payments ? lines[lineKeyOf(payments)] : null;
  // Lo que dice son comisiones, así que sale solo del lado de los promotores
  const promoters = new URLSearchParams(search).get(PAYMENTS_SIDE) !== null;
  const said = tab === PAYMENTS && promoters ? (line?.status ?? payments?.hint) : null;
  const pending = toSolve(queue.state);

  return (
    <Tabs<Tab>
      label={panelFrameText.tabs(section.title)}
      listClassName={PHONE_GRID}
      manual
      keepVisited={keepVisited}
      value={tab}
      onChange={go}
      aside={
        said ? (
          <p
            className={cn(
              'm-0 text-sm',
              line?.alert ? 'font-semibold text-warning' : 'text-fg-muted',
            )}
          >
            {said}
          </p>
        ) : null
      }
      tabs={[
        {
          id: 'resolver',
          label: copy.tabs.toSolve,
          ...(pending ? { count: pending } : {}),
          panel: (
            <TabBody id="resolver" title={copy.tabs.toSolve} visit={visits.resolver ?? 0} bare>
              <PendingBoard
                queue={queue}
                rule={rule}
                onSeeOrders={() => {
                  go('compras');
                }}
              />
            </TabBody>
          ),
        },
        {
          id: 'compras',
          label: adminText.orders.title,
          panel: (
            <TabBody id="compras" title={adminText.orders.title} visit={visits.compras ?? 0} bare>
              <SalesPanel
                orderId={order.id}
                orderKey={order.key}
                refundOrder={{
                  openException: refunds.openException,
                  onDone: queue.changed,
                  onSeeToSolve: seeToSolve,
                }}
              />
            </TabBody>
          ),
        },
        {
          id: 'devoluciones',
          label: copy.tabs.refunds,
          panel: (
            <TabBody
              id="devoluciones"
              title={copy.tabs.refunds}
              visit={visits.devoluciones ?? 0}
              bare
            >
              <RefundsSection queue={queue} onSolve={seeToSolve} />
            </TabBody>
          ),
        },
        {
          id: 'facturas',
          label: copy.tabs.invoices,
          ...(invoices ? { count: invoices } : {}),
          panel: (
            <TabBody id="facturas" title={copy.tabs.invoices} visit={visits.facturas ?? 0} bare>
              <InvoicesView onChanged={changed} />
            </TabBody>
          ),
        },
        ...(payments
          ? [
              {
                id: PAYMENTS as Tab,
                label: payments.label,
                panel: (
                  <TabBody id={payments.id} title={payments.title} visit={visits.pagos ?? 0}>
                    <PaymentsTab />
                  </TabBody>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

function TabBody({
  id,
  title,
  visit,
  bare = false,
  children,
}: {
  id: string;
  title: string;
  visit: number;
  /** Pone sus propios recuadros */
  bare?: boolean;
  children: ReactNode;
}) {
  const nesting = useMemo(() => ({ title, visit, page: true }), [title, visit]);
  return (
    <div data-panel-tab={id} className={bare ? 'flex flex-col gap-5' : SECTION_CARD}>
      <CardNestingContext value={nesting}>
        <Suspense fallback={<LoadingState />}>{children}</Suspense>
      </CardNestingContext>
    </div>
  );
}
