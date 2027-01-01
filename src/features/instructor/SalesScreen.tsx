// Mis ventas (D1). Arriba las cifras del último mes y lo pendiente, y abajo tres pestañas. Por mes, con lo que le toca al
// instructor y la misma cuenta que ve el administrador. Compras, las órdenes pagadas de sus cursos por rango de fechas.
// Pagos, lo que le tocó de cada mes cerrado y lo que se le pagó. Los montos salen de la base, ninguno vive en el código.
// Sin meses cerrados o sin esa función en el servidor, Pagos no sale. La pestaña abierta va en la dirección (?tab=) como
// las demás del panel, así recargar o volver atrás no la pierde
import { use, useState } from 'react';
import { useInRouterContext, useSearchParams } from 'react-router';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type MyPayouts,
} from '@/data/instructor/instructorApi';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Tabs, type TabOption } from '@/ui/components/tabs';
import { Loaded } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';
import { Figures, MonthTab, type Months } from './sales/MonthTab';
import { PayoutsTab } from './sales/PayoutsTab';
import { PurchasesTab, type SalesRange } from './sales/PurchasesTab';

const copy = text.sales;

type SalesTab = 'months' | 'purchases' | 'payouts';

/** Lo que va en ?tab= por cada pestaña. La primera no lleva nada */
const IN_ADDRESS: Record<SalesTab, string | null> = {
  months: null,
  purchases: 'compras',
  payouts: 'pagos',
};

interface OpenTab {
  tab: SalesTab;
  setTab: (tab: SalesTab) => void;
}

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

const hasLedger = (value: MyPayouts): boolean =>
  value.closedThrough !== null || value.months.length > 0 || value.payouts.length > 0;

export function SalesScreen({ api = instructorApi }: { api?: InstructorApi }) {
  // Suelta, sin router, la pestaña vive en memoria
  return useInRouterContext() ? <FromAddress api={api} /> : <InMemory api={api} />;
}

function FromAddress({ api }: { api: InstructorApi }) {
  const [params, setParams] = useSearchParams();
  const wanted = params.get(TAB_PARAM);
  const tab =
    (Object.keys(IN_ADDRESS) as SalesTab[]).find((id) => IN_ADDRESS[id] === wanted) ?? 'months';
  const setTab = (next: SalesTab) => {
    const value = IN_ADDRESS[next];
    setParams((before) => {
      const after = new URLSearchParams(before);
      if (value === null) after.delete(TAB_PARAM);
      else after.set(TAB_PARAM, value);
      return after;
    });
  };
  return <Sales api={api} tab={tab} setTab={setTab} />;
}

function InMemory({ api }: { api: InstructorApi }) {
  const [tab, setTab] = useState<SalesTab>('months');
  return <Sales api={api} tab={tab} setTab={setTab} />;
}

function Sales({ api, tab, setTab }: { api: InstructorApi } & OpenTab) {
  // Dentro del panel sin marco propio, el recuadro ya está puesto y las tarjetas de adentro van sin él
  const place = use(PanelPlaceContext);
  const framed = place === null || place.section.bare === true;
  const [applied, setApplied] = useState<SalesRange>({ from: null, to: null });
  const [page, setPage] = useState(0);
  const months = useInstructorLoad(() => loadMonths(api), 'months');
  const rows = useInstructorLoad(
    () => api.listSales({ from: applied.from, to: applied.to, page }),
    `sales-${applied.from ?? ''}-${applied.to ?? ''}-${String(page)}`,
  );
  const payouts = useInstructorLoad(() => api.myPayouts(), 'payouts');

  const ledger =
    payouts.state.status === 'ready' && hasLedger(payouts.state.value) ? payouts.state.value : null;
  // Una falla que no sea que el servidor no trae el libro sí se dice, con su reintento
  const payoutsFailed =
    payouts.state.status === 'failed' && payouts.state.failure.hint !== SERVER_UPDATE_NEEDED;
  const earnings =
    months.state.status === 'ready' && months.state.value.kind === 'earnings'
      ? months.state.value
      : null;

  const tabs: TabOption<SalesTab>[] = [
    {
      id: 'months',
      label: copy.tabMonths,
      panel: (
        <Loaded state={months.state} reload={months.reload} label={copy.monthsTitle}>
          {(value) => <MonthTab value={value} framed={framed} />}
        </Loaded>
      ),
    },
    {
      id: 'purchases',
      label: copy.tabPurchases,
      panel: (
        <PurchasesTab
          state={rows.state}
          reload={rows.reload}
          applied={applied}
          onApply={(range) => {
            setApplied(range);
            setPage(0);
          }}
          page={page}
          onPage={setPage}
          framed={framed}
        />
      ),
    },
  ];
  // Mientras se reintenta, la pestaña elegida se queda puesta con su carga
  const payoutsRetrying = tab === 'payouts' && payouts.state.status === 'loading';
  if (ledger || payoutsFailed || payoutsRetrying) {
    tabs.push({
      id: 'payouts',
      label: copy.tabPayouts,
      panel: (
        <Loaded
          state={payouts.state}
          reload={payouts.reload}
          label={royaltyTaxesText.payouts.title}
        >
          {(value) => <PayoutsTab value={value} framed={framed} />}
        </Loaded>
      ),
    });
  }

  // Si al final no hay libro, la pestaña pedida no existe y se abre la primera
  const open = tabs.some((item) => item.id === tab) ? tab : 'months';

  return (
    <div className="flex flex-col gap-3">
      {earnings && earnings.rows.length > 0 ? (
        <Figures rows={earnings.rows} pending={ledger?.pendingMxn ?? null} framed={framed} />
      ) : null}
      <Tabs
        label={copy.tabsLabel}
        tabs={tabs}
        value={open}
        onChange={setTab}
        aside={
          earnings ? (
            <p className="m-0 text-sm text-fg-muted">
              {royaltyTaxesText.instructor.royaltyNow(earnings.royaltyPct)}
            </p>
          ) : null
        }
      />
    </div>
  );
}
