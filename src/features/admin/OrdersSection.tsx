// Las compras, una pestaña de Ventas. Un buscador por correo del alumno, fechas, estado, forma de pago e identificador
// de la pasarela, con el detalle de cada compra en un cajón y el resultado para bajar en CSV, y aparte el historial de
// avisos de pago. La lista solo se lee. Lo que pide una decisión sale en la pestaña Por resolver. A la vista quedan el
// correo y los periodos de siempre, y lo demás se abre con Más filtros.
// Si el servidor todavía no tiene el buscador (la migración sin aplicar) sale la lista de antes, con su filtro por estado.
// Una pendiente que no tiene ficha (tarjeta, o Mercado Pago antes de sacar la ficha) dice «Sin terminar» y no «Por
// cobrar», porque el alumno abrió la página de pago y no terminó
import { Receipt, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { hasPaymentSlip } from '@/data/catalog/myCourses';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE, type AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { ORDER_STATUSES, type OrderStatus } from '@/data/admin/courses/schemas';
import { orderSearchApi } from '@/data/admin/orders/api';
import {
  NO_ORDER_FILTERS,
  ORDER_METHODS,
  type OrderMethod,
  type OrderSearchApi,
  type OrderSearchFilters,
} from '@/data/admin/orders/types';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { SelectField, TextField } from '@/ui/components/field';
import { FilterChip, FilterMenuChip } from '@/ui/components/filter-chip';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { OrderDetailPanel, type RefundOrder } from './OrderDetail';
import { failureText, text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { showDate, todayInMerida } from './courseAdminDates';
import { downloadTextFile } from './downloadTextFile';
import { buildOrdersCsv, collectOrders } from './ordersCsv';
import { middle } from './sales/columns';
import { useLeavingDrawer } from './sales/useLeavingDrawer';

const copy = text.orders;
const search = copy.search;

const STATUS_VARIANT: Record<OrderStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  pending: 'warning',
  paid: 'success',
  expired: 'neutral',
  failed: 'danger',
  canceled: 'neutral',
  refunded: 'neutral',
  disputed: 'danger',
};

/**
 * Una pendiente que nadie va a pagar tal como está. Con tarjeta siempre, porque se cobra en el momento. Con Mercado
 * Pago solo cuando el servidor manda el vencimiento y este dice que no hay ficha. Sin ese dato no se supone nada y la
 * compra sigue como pendiente
 */
function isUnfinished(order: AdminOrder, now: Date): boolean {
  if (order.status !== 'pending') return false;
  if (order.method === 'card') return true;
  if (order.method !== 'mercadopago' || order.expiresAt === undefined) return false;
  return !hasPaymentSlip(
    { method: order.method, createdAt: order.createdAt, expiresAt: order.expiresAt },
    now,
  );
}

const methodText = (method: string | null): string =>
  method ? ((copy.methods as Record<string, string>)[method] ?? method) : copy.noMethod;

/** Una compra pagada en la que los créditos cubrieron todo no pasó por ninguna pasarela */
const orderMethod = (order: Pick<AdminOrder, 'method' | 'chargedMxn' | 'creditsAppliedMxn'>) =>
  order.chargedMxn === 0 && order.creditsAppliedMxn > 0
    ? copy.creditsMethod
    : methodText(order.method);

// El estado de la orden de un incidente, en palabras y en minúsculas para que lea «Orden pagada»
const orderStatusText = (status: string | null): string | null =>
  status ? ((copy.statuses as Record<string, string>)[status] ?? status).toLowerCase() : null;

// El tipo va aparte como insignia, para que no salga «Bloque Bloque de prueba A»
const kindText = (order: AdminOrder): string =>
  (copy.kinds as Record<string, string>)[order.kind] ?? order.kind;

const COLUMNS = middle<AdminOrder>([
  {
    id: 'product',
    header: copy.colProduct,
    title: true,
    cell: (order) => (
      <span className="flex flex-wrap items-center gap-2">
        <span>{order.title ?? ''}</span>
        <Badge>{kindText(order)}</Badge>
      </span>
    ),
  },
  {
    id: 'date',
    header: copy.colDate,
    className: 'whitespace-nowrap',
    cell: (order) => showDate(order.createdAt),
  },
  {
    id: 'student',
    header: copy.colStudent,
    cell: (order) => (
      <>
        <span className="font-semibold">{order.alias ?? '—'}</span>
        <br />
        <span className="text-fg-muted">{order.email}</span>
      </>
    ),
  },
  {
    id: 'amount',
    header: copy.colAmount,
    align: 'right',
    className: 'pr-6 tabular-nums',
    cell: (order) => (
      <>
        <span className="font-semibold">
          {order.status === 'pending'
            ? isUnfinished(order, new Date())
              ? copy.notCharged(formatMxn(order.listPriceMxn))
              : copy.toCharge(formatMxn(order.listPriceMxn))
            : formatMxn(order.chargedMxn)}
        </span>
        {order.creditsAppliedMxn > 0 ? (
          <span className="block text-xs text-fg-muted">
            {copy.listPrice(formatMxn(order.listPriceMxn))}.{' '}
            {copy.credits(formatMxn(order.creditsAppliedMxn))}
          </span>
        ) : null}
      </>
    ),
  },
  { id: 'method', header: copy.colMethod, cell: (order) => orderMethod(order) },
  {
    id: 'status',
    header: copy.colStatus,
    cell: (order) => (
      <span className="flex flex-wrap gap-1">
        {isUnfinished(order, new Date()) ? (
          <Badge>{copy.unfinished}</Badge>
        ) : (
          <Badge variant={STATUS_VARIANT[order.status]}>{copy.statuses[order.status]}</Badge>
        )}
        {order.incidentCount > 0 ? (
          <Badge variant="warning">{copy.incidents(order.incidentCount)}</Badge>
        ) : null}
      </span>
    ),
  },
]);

/** Los renglones con su botón de detalle, que se abre en un cajón */
function OrderRows({
  caption,
  rows,
  loadDetail,
  refundOrder,
}: {
  caption: string;
  rows: readonly AdminOrder[];
  loadDetail: OrderSearchApi['detail'];
  refundOrder?: RefundOrder | undefined;
}) {
  const { value: open, open: show, close, onCloseAutoFocus } = useLeavingDrawer<AdminOrder>();
  const columns = useMemo<readonly ResultColumn<AdminOrder>[]>(
    () => [
      ...COLUMNS,
      {
        id: 'actions',
        header: search.colActions,
        actions: true,
        className: 'align-middle',
        cell: (order) => (
          <Button
            variant="tint"
            size="sm"
            className="pointer-coarse:min-h-touch"
            aria-haspopup="dialog"
            aria-label={copy.detail.openFor(order.title ?? '—', order.alias ?? order.email ?? '—')}
            onClick={(event) => {
              show(order, event.currentTarget);
            }}
          >
            {copy.detail.open}
          </Button>
        ),
      },
    ],
    [show],
  );
  return (
    <>
      <ResultTable caption={caption} rows={rows} rowKey={(order) => order.id} columns={columns} />
      <SideDrawer
        open={open !== null}
        onClose={close}
        onCloseAutoFocus={onCloseAutoFocus}
        icon={Receipt}
        title={copy.detail.title}
        hint={open?.title ?? null}
        closeLabel={copy.detail.close}
      >
        {open ? (
          <OrderDetailPanel order={open} load={loadDetail} refundOrder={refundOrder} />
        ) : null}
      </SideDrawer>
    </>
  );
}

/** La compra de un aviso, sola, con la salida para ver todas */
function OneOrder({
  orderId,
  load,
  loadDetail,
  refundOrder,
  onShowAll,
}: {
  orderId: string;
  load: SalesInsightsApi['order'];
  loadDetail: OrderSearchApi['detail'];
  refundOrder?: RefundOrder | undefined;
  onShowAll: () => void;
}) {
  const order = useCourseAdminLoad(() => load(orderId), orderId);
  const box = useRef<HTMLDivElement>(null);
  // Se llega desde un aviso, y la lista de compras queda abajo en el panel
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <Panel title={copy.oneTitle}>
        {order.state.status === 'loading' ? <LoadingState /> : null}
        {order.state.status === 'failed' ? (
          <FailureNotice failure={order.state.failure} onRetry={order.reload} />
        ) : null}
        {order.state.status === 'ready' && order.state.value === null ? (
          <p className="text-sm text-fg-muted">{copy.oneMissing}</p>
        ) : null}
        {order.state.status === 'ready' && order.state.value !== null ? (
          <OrderRows
            caption={copy.oneTitle}
            rows={[order.state.value]}
            loadDetail={loadDetail}
            refundOrder={refundOrder}
          />
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          className="self-start pointer-coarse:min-h-touch"
          onClick={onShowAll}
        >
          {copy.showAll}
        </Button>
      </Panel>
    </div>
  );
}

const orderFromBase: SalesInsightsApi['order'] = (id) => salesInsightsApi.order(id);

export function OrdersSection({
  api = courseAdminApi,
  orderId,
  loadOrder = orderFromBase,
  searchApi = orderSearchApi,
  refundOrder,
}: {
  api?: CourseAdminApi;
  /** La compra a la que lleva un aviso. Sin ella sale el buscador */
  orderId?: string | undefined;
  loadOrder?: SalesInsightsApi['order'];
  searchApi?: OrderSearchApi;
  /** Devolver una compra desde su detalle. Sin esto no se ofrece */
  refundOrder?: RefundOrder | undefined;
}) {
  const [showAll, setShowAll] = useState(orderId === undefined);
  return showAll || orderId === undefined ? (
    <AllOrders api={api} searchApi={searchApi} refundOrder={refundOrder} />
  ) : (
    <OneOrder
      orderId={orderId}
      load={loadOrder}
      loadDetail={searchApi.detail}
      refundOrder={refundOrder}
      onShowAll={() => {
        setShowAll(true);
      }}
    />
  );
}

interface FilterErrors {
  email: string | null;
  dates: string | null;
  reference: string | null;
}

const NO_ERRORS: FilterErrors = { email: null, dates: null, reference: null };

/** Lo que la base rechazaría, dicho junto a su campo antes de mandar nada */
function checkFilters(filters: OrderSearchFilters): FilterErrors {
  const email = filters.email.trim();
  const reference = filters.reference.trim();
  return {
    email: email !== '' && email.length < 3 ? search.emailShort : null,
    dates:
      filters.from !== '' && filters.to !== '' && filters.from > filters.to
        ? search.datesOrder
        : null,
    reference: reference !== '' && reference.length < 4 ? search.referenceShort : null,
  };
}

const hasFilters = (filters: OrderSearchFilters): boolean =>
  JSON.stringify(filters) !== JSON.stringify(NO_ORDER_FILTERS);

interface LoadedOrders {
  rows: AdminOrder[];
  total: number;
}

type Period = keyof typeof search.periods;
const PERIODS: readonly Period[] = ['today', 'week', 'month'];
const DAY_MS = 86_400_000;

/** Desde qué día cuenta un periodo que termina hoy, con los días de Mérida */
function periodStart(period: Period, now: Date = new Date()): string {
  const today = todayInMerida(now);
  if (period === 'today') return today;
  if (period === 'month') return `${today.slice(0, 7)}-01`;
  return todayInMerida(new Date(now.getTime() - 6 * DAY_MS));
}

/** Cuántos de los filtros que se abren con Más filtros están puestos */
const foldedCount = (filters: OrderSearchFilters, period: Period | null): number =>
  [
    period === null && (filters.from !== '' || filters.to !== ''),
    filters.status !== null,
    filters.method !== null,
    filters.reference !== '',
  ].filter(Boolean).length;

function AllOrders({
  api,
  searchApi,
  refundOrder,
}: {
  api: CourseAdminApi;
  searchApi: OrderSearchApi;
  refundOrder?: RefundOrder | undefined;
}) {
  const [draft, setDraft] = useState<OrderSearchFilters>(NO_ORDER_FILTERS);
  const [applied, setApplied] = useState<OrderSearchFilters>(NO_ORDER_FILTERS);
  const [errors, setErrors] = useState<FilterErrors>(NO_ERRORS);
  const [page, setPage] = useState(0);
  // El servidor todavía no tiene el buscador (la migración sin aplicar). Sale la lista de antes, con su filtro por estado
  const [legacy, setLegacy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { note, setNote } = useActionNote();
  const [more, setMore] = useState(false);
  const moreId = useId();
  const emailField = useRef<HTMLInputElement>(null);
  const appliedKey = JSON.stringify(applied);
  const loadKey = `${appliedKey}-${String(page)}`;
  // De qué búsqueda es lo que está en la pantalla. Mientras llega otra, lo de antes se ve atenuado y no se exporta,
  // para que el archivo y el conteo no hablen de búsquedas distintas
  const [shownKey, setShownKey] = useState<string | null>(null);
  const latestKey = useRef(loadKey);
  useEffect(() => {
    latestKey.current = loadKey;
  });
  const orders = useCourseAdminLoad<LoadedOrders>(async () => {
    const key = loadKey;
    const settle = <T,>(result: T): T => {
      if (latestKey.current === key) setShownKey(key);
      return result;
    };
    if (!legacy) {
      const found = await searchApi.search(applied, {
        limit: COURSE_ADMIN_PAGE_SIZE,
        offset: page * COURSE_ADMIN_PAGE_SIZE,
      });
      if (found.ok) return settle(found);
      if (found.reason !== 'unavailable') return settle(found);
      setLegacy(true);
    }
    return settle(await api.listOrders({ status: applied.status, page }));
  }, loadKey);
  const searching = shownKey !== loadKey;

  const apply = (next: OrderSearchFilters) => {
    const found = checkFilters(next);
    setErrors(found);
    if (found.dates !== null || found.reference !== null) setMore(true);
    if (found.email !== null || found.dates !== null || found.reference !== null) return;
    const clean = { ...next, email: next.email.trim(), reference: next.reference.trim() };
    setNote(null);
    // Buscar otra vez lo mismo vuelve a leer, por si entró un pago mientras tanto
    if (JSON.stringify(clean) === appliedKey && page === 0) orders.reload();
    setApplied(clean);
    setPage(0);
  };

  const change = (patch: Partial<OrderSearchFilters>, now = false) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (now) apply(next);
  };

  const download = async () => {
    setExporting(true);
    setNote(null);
    const all = await collectOrders(searchApi.search, applied);
    setExporting(false);
    if (!all.ok) {
      setNote({
        kind: 'error',
        text: all.reason === 'unavailable' ? copy.exportCsv.failed : failureText(all),
      });
      return;
    }
    downloadTextFile(
      copy.exportCsv.filename(todayInMerida()),
      buildOrdersCsv(all.value.rows),
      'text/csv',
    );
    const count = all.value.rows.length;
    setNote({
      kind: 'ok',
      text:
        count < all.value.total
          ? copy.exportCsv.capped(count, all.value.total)
          : copy.exportCsv.done(count),
    });
  };

  const statusField = (
    <SelectField
      label={legacy ? copy.filterLabel : search.statusLabel}
      value={draft.status ?? ''}
      options={[
        { value: '', label: legacy ? copy.filterAll : search.statusAll },
        ...ORDER_STATUSES.map((value) => ({ value, label: copy.statuses[value] })),
      ]}
      onChange={(event) => {
        const value = event.target.value;
        change({ status: value === '' ? null : (value as OrderStatus) }, true);
      }}
    />
  );
  const period =
    PERIODS.find((value) => draft.to === '' && draft.from === periodStart(value)) ?? null;
  const folded = foldedCount(draft, period);
  const ready = orders.state.status === 'ready' ? orders.state.value : null;
  const filtered = hasFilters(draft) || hasFilters(applied);
  const tally =
    ready !== null && ready.rows.length > 0 ? (
      <div className="flex min-h-touch grow items-center justify-between gap-3 sm:justify-end">
        <p role="status" aria-busy={searching} className="text-sm text-fg-muted tabular-nums">
          {searching ? search.searching : search.found(ready.total)}
        </p>
        {legacy ? null : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="pointer-coarse:min-h-touch"
            disabled={exporting || searching}
            onClick={() => {
              void download();
            }}
          >
            {exporting ? copy.exportCsv.busy : copy.exportCsv.button}
          </Button>
        )}
      </div>
    ) : null;

  return (
    <Panel title={copy.title}>
      {legacy ? (
        <>
          <p
            role="status"
            className="rounded-md bg-warning-soft p-3 text-sm font-medium text-warning"
          >
            {search.legacy}
          </p>
          <div className="max-w-xs">{statusField}</div>
        </>
      ) : (
        <form
          aria-label={search.formLabel}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
            <TextField
              className="min-w-0 grow sm:w-60 sm:grow-0"
              label={search.emailLabel}
              ref={emailField}
              error={errors.email}
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={draft.email}
              onChange={(event) => {
                change({ email: event.target.value });
              }}
            />
            <Button type="submit" variant="tint" size="icon" aria-label={search.submit}>
              <Search aria-hidden />
            </Button>
            <div role="group" aria-label={search.periodLabel} className="flex flex-wrap gap-2">
              {PERIODS.map((value) => (
                <FilterChip
                  key={value}
                  className="min-h-touch"
                  pressed={period === value}
                  onPressedChange={(pressed) => {
                    change({ from: pressed ? periodStart(value) : '', to: '' }, true);
                  }}
                >
                  {search.periods[value]}
                </FilterChip>
              ))}
            </div>
            <FilterMenuChip
              className="min-h-touch"
              active={folded > 0}
              expanded={more}
              aria-controls={moreId}
              {...(folded > 0 ? { count: folded } : {})}
              onClick={() => {
                setMore((value) => !value);
              }}
            >
              {search.more}
            </FilterMenuChip>
            {filtered ? (
              <Button
                type="button"
                variant="ghost"
                className="px-3"
                onClick={() => {
                  setDraft(NO_ORDER_FILTERS);
                  apply(NO_ORDER_FILTERS);
                  // El botón se va con los filtros, así que el foco pasa al campo
                  emailField.current?.focus();
                }}
              >
                {search.clear}
              </Button>
            ) : null}
            {tally}
          </div>
          <div
            id={moreId}
            hidden={!more}
            className={more ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-6' : undefined}
          >
            <TextField
              label={search.fromLabel}
              error={errors.dates}
              type="date"
              value={draft.from}
              onChange={(event) => {
                change({ from: event.target.value });
              }}
            />
            <TextField
              label={search.toLabel}
              type="date"
              value={draft.to}
              onChange={(event) => {
                change({ to: event.target.value });
              }}
            />
            {statusField}
            <SelectField
              label={search.methodLabel}
              value={draft.method ?? ''}
              options={[
                { value: '', label: search.methodAll },
                ...ORDER_METHODS.map((value) => ({ value, label: copy.methods[value] })),
              ]}
              onChange={(event) => {
                const value = event.target.value;
                change({ method: value === '' ? null : (value as OrderMethod) }, true);
              }}
            />
            <TextField
              className="sm:col-span-2"
              label={search.referenceLabel}
              hint={search.referenceHint}
              error={errors.reference}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={255}
              value={draft.reference}
              onChange={(event) => {
                change({ reference: event.target.value });
              }}
            />
          </div>
        </form>
      )}
      {orders.state.status === 'loading' ? <LoadingState /> : null}
      {orders.state.status === 'failed' ? (
        <FailureNotice failure={orders.state.failure} onRetry={orders.reload} />
      ) : null}
      {ready !== null && ready.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {!hasFilters(applied) ? copy.emptyAll : legacy ? copy.empty : search.empty}
        </p>
      ) : null}
      {ready !== null && ready.rows.length > 0 ? (
        <>
          {legacy ? tally : null}
          <ActionNote note={note} />
          <OrderRows
            caption={copy.title}
            rows={ready.rows}
            loadDetail={searchApi.detail}
            refundOrder={refundOrder}
          />
          <Pager
            page={page}
            total={ready.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </Panel>
  );
}

/** Lo que alguna vez no cuadró con una compra. Solo sale si hay algo, o si no se pudo saber */
export function PaymentLog({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const [page, setPage] = useState(0);
  const incidents = useCourseAdminLoad(() => api.listIncidents(page), String(page));
  const [total, setTotal] = useState(0);
  if (incidents.state.status === 'ready' && incidents.state.value.total !== total) {
    setTotal(incidents.state.value.total);
  }
  if (incidents.state.status === 'failed') {
    return <FailureNotice failure={incidents.state.failure} onRetry={incidents.reload} />;
  }
  if (total === 0) return null;
  return (
    <Disclosure title={copy.incidentsTitle} summary={copy.incidents(total)}>
      {incidents.state.status === 'loading' ? (
        <LoadingState />
      ) : (
        <ul
          aria-label={copy.incidentsTitle}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {incidents.state.value.rows.map((incident) => (
            <li
              key={incident.id}
              className="flex flex-col gap-0.5 py-2.5 text-sm first:pt-0 last:pb-0"
            >
              <span className="font-semibold">
                {copy.incidentKinds[incident.kind] ?? incident.kind}
              </span>
              <span className="text-fg-muted">
                {showDate(incident.createdAt)}. {incident.alias ?? '—'}.{' '}
                {copy.incidentOrder(orderStatusText(incident.orderStatus))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} pageSize={COURSE_ADMIN_PAGE_SIZE} onPage={setPage} />
    </Disclosure>
  );
}
