// Bitácora, un panel de Administración. Lo que han hecho los administradores y los instructores, de lo más reciente a lo
// más antiguo, con filtro por tipo y por fechas y por páginas. Junta los cambios de precios, cupones, regalía, comisiones,
// funciones, reglas, accesos y roles. Solo se lee, nada de aquí se edita ni se borra. Si el servidor todavía no tiene la
// función (la migración sin aplicar), lo dice y no rompe el tablero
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
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { showDate, todayInMerida } from '../courseAdminDates';
import { FailureNotice, Pager } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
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
  const [openKey, setOpenKey] = useState<string | null>(null);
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
    setOpenKey(null);
    // Filtrar otra vez lo mismo vuelve a leer, por si alguien hizo algo mientras tanto
    if (JSON.stringify(next) === appliedKey && page === 0) log.reload();
    setApplied(next);
    setPage(0);
  };

  const rows = log.state.status === 'ready' ? log.state.value.rows : [];
  const total = log.state.status === 'ready' ? log.state.value.total : 0;
  const filtered = appliedKey !== JSON.stringify(NO_LOG_FILTERS);

  const columns = useMemo<readonly ResultColumn<ActionLogEntry & { key: string }>[]>(
    () => [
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
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{actorName(entry)}</span>
            {actorRole(entry) ? <Badge>{actorRole(entry)}</Badge> : null}
          </span>
        ),
      },
      {
        id: 'target',
        header: copy.colTarget,
        className: 'align-middle',
        cell: (entry) => {
          const label = targetLabel(entry);
          if (label === null && entry.targetAlias === null) {
            return <span className="text-fg-muted">{copy.noTarget}</span>;
          }
          return (
            <>
              {label ? <span className="block break-words">{label}</span> : null}
              {entry.targetAlias ? (
                <span className="block break-words">{entry.targetAlias}</span>
              ) : null}
            </>
          );
        },
      },
      {
        id: 'actions',
        header: copy.colActions,
        actions: true,
        align: 'right',
        className: 'align-middle',
        cell: (entry) => {
          if (priceProductOf(entry) === null) return null;
          const open = entry.key === openKey;
          return (
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={open}
              aria-label={
                open
                  ? copy.hidePriceHistory
                  : copy.priceHistoryFor(targetLabel(entry) ?? copy.noTarget)
              }
              onClick={() => {
                setOpenKey(open ? null : entry.key);
              }}
            >
              {open ? copy.hidePriceHistory : copy.priceHistory}
            </Button>
          );
        },
      },
    ],
    [openKey],
  );

  if (unavailable) {
    return (
      <p role="status" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
        {copy.unavailable}
      </p>
    );
  }

  return (
    <div className="@container flex flex-col gap-4">
      <form
        aria-label={copy.filters}
        noValidate
        className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-[16rem_11rem_11rem_auto] @3xl:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <SelectField
          label={copy.group}
          className="@md:col-span-2 @3xl:col-span-1"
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
        <div className="flex flex-wrap items-center gap-2 @md:col-span-2 @3xl:col-span-1 @3xl:mt-7 @3xl:min-h-12">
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
      {log.state.status === 'loading' ? <LoadingState /> : null}
      {log.state.status === 'failed' ? (
        <FailureNotice failure={log.state.failure} onRetry={log.reload} />
      ) : null}
      {log.state.status === 'ready' && rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{filtered ? copy.empty : copy.emptyAll}</p>
      ) : null}
      {rows.length > 0 ? (
        <>
          <ResultTable
            caption={copy.caption}
            rows={rows.map((entry, index) => ({ ...entry, key: keyOf(entry, index) }))}
            rowKey={(entry) => entry.key}
            columns={columns}
            detail={(entry) => {
              const productId = priceProductOf(entry);
              return entry.key === openKey && productId !== null ? (
                <PriceHistory
                  productId={productId}
                  label={targetLabel(entry) ?? copy.noTarget}
                  load={loadPrices}
                />
              ) : null;
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="m-0 text-sm text-fg-muted">
              {copy.total(total)}
            </p>
            <Pager
              page={page}
              total={total}
              pageSize={ACTION_LOG_PAGE_SIZE}
              onPage={(next) => {
                setOpenKey(null);
                setPage(next);
              }}
            />
          </div>
        </>
      ) : null}
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
    </div>
  );
}
