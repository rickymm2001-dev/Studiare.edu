// Mis ventas (D1). Arriba las cifras del último mes y lo pendiente, y abajo tres pestañas. Por mes, con lo que le toca al
// instructor y la misma cuenta que ve el administrador. Compras, las órdenes pagadas de sus cursos por rango de fechas.
// Pagos, lo que le tocó de cada mes cerrado y lo que se le pagó. Los montos salen de la base, ninguno vive en el código.
// Sin meses cerrados o sin esa función en el servidor, Pagos no sale
import { use, useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type MyPayouts,
} from '@/data/instructor/instructorApi';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Tabs, type TabOption } from '@/ui/components/tabs';
import { Loaded } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';
import { Figures, MonthTab, type Months } from './sales/MonthTab';
import { PayoutsTab } from './sales/PayoutsTab';
import { PurchasesTab, type SalesRange } from './sales/PurchasesTab';

const copy = text.sales;

type SalesTab = 'months' | 'purchases' | 'payouts';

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
  // Dentro del panel sin marco propio, el recuadro ya está puesto y las tarjetas de adentro van sin él
  const place = use(PanelPlaceContext);
  const framed = place === null || place.section.bare === true;
  const [tab, setTab] = useState<SalesTab>('months');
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
  if (ledger || payoutsFailed) {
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

  return (
    <div className="flex flex-col gap-3">
      {earnings && earnings.rows.length > 0 ? (
        <Figures rows={earnings.rows} pending={ledger?.pendingMxn ?? null} framed={framed} />
      ) : null}
      <Tabs
        label={copy.tabsLabel}
        tabs={tabs}
        value={tab}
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
