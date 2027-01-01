// Bitácora, un panel de Administración. Lo que han hecho los administradores y los instructores, de lo más reciente a lo
// más antiguo, con filtro por tipo y por fechas y por páginas. Junta los cambios de precios, cupones, regalía, comisiones,
// funciones, reglas, accesos y roles. Solo se lee, nada de aquí se edita ni se borra. Si el servidor todavía no tiene la
// función (la migración sin aplicar), lo dice y no rompe el tablero
import { Tags } from 'lucide-react';
import { useMemo, useState } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type { Page } from '@/data/admin/courses/courseAdminApi';
import { ACTION_LOG_PAGE_SIZE } from '@/data/admin/log/actionLogApi';
import { actionLogApi } from '@/data/admin/log/api';
import {
  ACTION_GROUPS,
  NO_LOG_FILTERS,
  type ActionGroup,
  type ActionLogApi,
  type ActionLogEntry,
  type ActionLogFilters,
} from '@/data/admin/log/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { SelectField, TextField } from '@/ui/components/field';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import { showDate, todayInMerida } from '../courseAdminDates';
import { FailureNotice, Pager } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import { PhoneRow } from '../sales/RowParts';
import { useLeavingDrawer } from '../sales/useLeavingDrawer';
import {
  actionLabel,
  actionSummary,
  actorName,
  actorRole,
  priceProductOf,
  targetLabel,
} from './actionLogView';
import { PriceHistory } from './PriceHistory';

const copy = adminSettingsText.log;
const ALL = 'all';

const priceHistoryFromBase: CourseAdminApi['listPriceHistory'] = (productId) =>
  courseAdminApi.listPriceHistory(productId);

const isGroup = (value: string): value is ActionGroup =>
  (ACTION_GROUPS as readonly string[]).includes(value);

// Los renglones no traen id. Dentro de una página, la posición con su momento y su acción los distingue
const keyOf = (entry: ActionLogEntry, index: number): string =>
  `${String(index)}-${entry.at}-${entry.action}`;

type Row = ActionLogEntry & { key: string };

/** El rol solo cuando no es de la administración, que es casi todo lo que sale aquí */
const roleOf = (entry: ActionLogEntry): string | null =>
  entry.actorRole === 'admin' || entry.actorRole === 'owner' ? null : actorRole(entry);

const whoOf = (entry: ActionLogEntry): string =>
  [actorName(entry), roleOf(entry)].filter(Boolean).join(', ');

const targetOf = (entry: ActionLogEntry): string[] =>
  [targetLabel(entry), entry.targetAlias].filter(
    (line) => line !== null && line !== '',
  ) as string[];

function PricesButton({
  entry,
  onOpen,
}: {
  entry: Row;
  onOpen: (entry: Row, from: HTMLElement) => void;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      className="pointer-coarse:min-h-touch"
      aria-haspopup="dialog"
      aria-label={copy.priceHistoryFor(targetLabel(entry) ?? copy.noTarget)}
      onClick={(event) => {
        onOpen(entry, event.currentTarget);
      }}
    >
      {copy.priceHistory}
    </Button>
  );
}

export function ActionLogPanel({
  api = actionLogApi,
  loadPrices = priceHistoryFromBase,
}: {
  api?: ActionLogApi;
  loadPrices?: CourseAdminApi['listPriceHistory'];
}) {
  const [draft, setDraft] = useState<ActionLogFilters>(NO_LOG_FILTERS);
  const [applied, setApplied] = useState<ActionLogFilters>(NO_LOG_FILTERS);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  // El servidor todavía no tiene la función de la bitácora (la migración sin aplicar)
  const [unavailable, setUnavailable] = useState(false);
  const { value: shown, open: showPrices, close, onCloseAutoFocus } = useLeavingDrawer<Row>();
  const appliedKey = JSON.stringify(applied);
  const log = useCourseAdminLoad<Page<ActionLogEntry>>(
    async () => {
      const found = await api.list(applied, {
        limit: ACTION_LOG_PAGE_SIZE,
        offset: page * ACTION_LOG_PAGE_SIZE,
      });
      if (found.ok) return found;
      if (found.reason !== 'unavailable') return found;
      setUnavailable(true);
      return { ok: true, value: { rows: [], total: 0 } };
    },
    `${appliedKey}-${String(page)}`,
  );

  const apply = (next: ActionLogFilters) => {
    if (next.from !== '' && next.to !== '' && next.from > next.to) {
      setDatesError(copy.datesError);
      return;
    }
    setDatesError(null);
    // Filtrar otra vez lo mismo vuelve a leer, por si alguien hizo algo mientras tanto
    if (JSON.stringify(next) === appliedKey && page === 0) log.reload();
    setApplied(next);
    setPage(0);
  };

  const rows = log.state.status === 'ready' ? log.state.value.rows : [];
  const total = log.state.status === 'ready' ? log.state.value.total : 0;
  const filtered = appliedKey !== JSON.stringify(NO_LOG_FILTERS);

  const wide = useMediaQuery(TABLE_QUERY);
  // Solo los cambios de precio y de producto traen algo que abrir
  const opens = rows.some((entry) => priceProductOf(entry) !== null);
  const columns = useMemo<readonly DataColumn<Row>[]>(() => {
    const action = (entry: Row) => <PricesButton entry={entry} onOpen={showPrices} />;
    if (!wide) {
      return [
        {
          id: 'what',
          header: copy.colWhat,
          title: true,
          cell: (entry) => (
            <PhoneRow
              title={
                <>
                  {actionLabel(entry)}
                  <span className="block text-sm font-normal text-fg-muted">
                    {[...targetOf(entry), actionSummary(entry)].filter(Boolean).join('. ')}
                  </span>
                </>
              }
              meta={`${whoOf(entry)} · ${showDate(entry.at)}`}
              status={priceProductOf(entry) === null ? null : action(entry)}
            />
          ),
        },
      ];
    }
    return [
      {
        id: 'what',
        header: copy.colWhat,
        className: 'align-middle',
        title: true,
        cell: (entry) => {
          const summary = actionSummary(entry);
          return (
            <>
              {actionLabel(entry)}
              {summary ? (
                <span className="block text-xs font-normal text-fg-muted">{summary}</span>
              ) : null}
            </>
          );
        },
      },
      {
        id: 'when',
        header: copy.colWhen,
        className: 'align-middle whitespace-nowrap',
        cell: (entry) => showDate(entry.at),
      },
      {
        id: 'who',
        header: copy.colWho,
        className: 'align-middle',
        cell: (entry) => (
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">{actorName(entry)}</span>
            {roleOf(entry) ? <span className="text-fg-muted">{roleOf(entry)}</span> : null}
          </span>
        ),
      },
      {
        id: 'target',
        header: copy.colTarget,
        className: 'align-middle',
        cell: (entry) => {
          const target = targetOf(entry);
          if (target.length === 0) return <span className="text-fg-muted">{copy.noTarget}</span>;
          return target.map((line) => (
            <span key={line} className="block break-words">
              {line}
            </span>
          ));
        },
      },
      ...(opens
        ? [
            {
              id: 'actions',
              header: <span className="sr-only">{copy.colActions}</span>,
              actions: true,
              align: 'right' as const,
              className: 'align-middle',
              cell: (entry: Row) => (priceProductOf(entry) === null ? null : action(entry)),
            },
          ]
        : []),
    ];
  }, [showPrices, wide, opens]);

  if (unavailable) {
    return (
      <p role="status" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
        {copy.unavailable}
      </p>
    );
  }

  return (
    <div className="@container flex flex-col gap-4">
      <DataTable
        caption={copy.caption}
        rows={rows.map((entry, index) => ({ ...entry, key: keyOf(entry, index) }))}
        rowKey={(entry) => entry.key}
        columns={columns}
        selected={shown?.key ?? null}
        toolbar={
          <form
            aria-label={copy.filters}
            noValidate
            className="grid w-full grid-cols-2 gap-3 @3xl:grid-cols-[16rem_11rem_11rem_auto] @3xl:items-start"
            onSubmit={(event) => {
              event.preventDefault();
              apply(draft);
            }}
          >
            <SelectField
              label={copy.group}
              className="col-span-2 @3xl:col-span-1"
              value={draft.group ?? ALL}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setDraft({ ...draft, group: isGroup(value) ? value : null });
              }}
              options={[
                { value: ALL, label: copy.allGroups },
                ...ACTION_GROUPS.map((group) => ({ value: group, label: copy.groups[group] })),
              ]}
            />
            <TextField
              label={copy.from}
              type="date"
              max={todayInMerida()}
              value={draft.from}
              onChange={(event) => {
                setDraft({ ...draft, from: event.currentTarget.value });
              }}
            />
            <TextField
              label={copy.to}
              type="date"
              max={todayInMerida()}
              value={draft.to}
              error={datesError}
              onChange={(event) => {
                setDraft({ ...draft, to: event.currentTarget.value });
              }}
            />
            {/* A la altura de los campos, que llevan su etiqueta arriba */}
            <div className="flex flex-wrap items-center gap-2 col-span-2 @3xl:col-span-1 @3xl:mt-7 @3xl:min-h-12">
              <Button type="submit" variant="secondary">
                {copy.apply}
              </Button>
              {filtered ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDraft(NO_LOG_FILTERS);
                    apply(NO_LOG_FILTERS);
                  }}
                >
                  {copy.clear}
                </Button>
              ) : null}
            </div>
          </form>
        }
        footer={
          rows.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="m-0 text-sm text-fg-muted">
                {copy.total(total)}
              </p>
              <Pager page={page} total={total} pageSize={ACTION_LOG_PAGE_SIZE} onPage={setPage} />
            </div>
          ) : undefined
        }
        empty={
          log.state.status === 'loading' ? (
            <LoadingState />
          ) : log.state.status === 'failed' ? (
            <FailureNotice failure={log.state.failure} onRetry={log.reload} />
          ) : filtered ? (
            copy.empty
          ) : (
            copy.emptyAll
          )
        }
      />
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      <SideDrawer
        open={shown !== null}
        onClose={close}
        onCloseAutoFocus={onCloseAutoFocus}
        icon={Tags}
        title={adminSettingsText.prices.title(shown ? (targetLabel(shown) ?? copy.noTarget) : '')}
        closeLabel={copy.closePriceHistory}
      >
        {shown ? <Prices entry={shown} load={loadPrices} /> : null}
      </SideDrawer>
    </div>
  );
}

function Prices({ entry, load }: { entry: Row; load: CourseAdminApi['listPriceHistory'] }) {
  const productId = priceProductOf(entry);
  return productId === null ? null : (
    <PriceHistory productId={productId} label={targetLabel(entry) ?? copy.noTarget} load={load} />
  );
}
