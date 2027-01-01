// La cola Por aprobar de Cursos. Una tabla con lo que espera en todos los cursos y, a un lado, el detalle de lo elegido con
// su precio y sus botones. En el teléfono el detalle sale en un cajón. Aprobar sigue la misma regla que en la hoja del
// curso, una clase sin precio que no es de muestra se queda pendiente y se dice cuál
import { ClipboardCheck, ExternalLink } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { ApprovalApi } from '@/data/admin/approval/types';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { DeletionRequestDetail } from '@/features/courseDeletion/AdminDeletions';
import { fromAdmin } from '@/features/instructor/courseOrigin';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { SideDrawer } from '@/ui/components/side-drawer';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { failureOf, failureText, text } from '../courseAdminState';
import { approvalNote } from '../prices/priceText';
import {
  filterQueue,
  type ContentItem,
  type QueueFilter,
  type QueueItem,
} from './approvalQueueModel';

const copy = text.approvals;

interface Note {
  kind: 'ok' | 'error';
  text: string;
}

/** Desde aquí caben la tabla y el detalle juntos. En una tableta la tabla necesita todo el ancho */
const SPLIT_QUERY = '(min-width: 75rem)';

const kindOf = (item: QueueItem) => {
  if (item.type === 'deletion') return copy.kinds.deletion;
  const kind = copy.kinds[item.kind];
  return item.kind === 'subject' ? kind : copy.inside(kind, item.course);
};

const TONES = {
  ready: 'success',
  noPrice: 'warning',
  sample: 'neutral',
  waiting: 'neutral',
  deletion: 'danger',
} as const;

function StateBadge({ item }: { item: QueueItem }) {
  const state = item.type === 'deletion' ? 'deletion' : item.state;
  return <Badge variant={TONES[state]}>{copy.states[state]}</Badge>;
}

export function ApprovalQueue({
  items,
  approval,
  deletion,
  withDeletions,
  onNote,
  onApproved,
  onDeletionDone,
  onPrice,
}: {
  items: readonly QueueItem[];
  approval: ApprovalApi;
  deletion: CourseDeletionApi;
  /** Con eliminar cursos apagado no sale su filtro */
  withDeletions: boolean;
  onNote: (note: Note | null) => void;
  onApproved: () => void;
  onDeletionDone: (message: string) => void;
  /** Ir a ponerle precio en la hoja de su curso */
  onPrice: (item: ContentItem) => void;
}) {
  const wide = useMediaQuery(SPLIT_QUERY);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const shown = filterQueue(items, filter, query);
  // En computadora siempre hay un detalle a la vista. En el teléfono solo al tocar un renglón
  const current = shown.find((item) => item.key === selected) ?? (wide ? (shown[0] ?? null) : null);

  const approve = async (item: ContentItem) => {
    setBusy(true);
    onNote(null);
    const result = await approval.approve(item.kind, item.row.targetId);
    setBusy(false);
    if (!result.ok) {
      onNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    onNote(approvalNote(item.title, result.value));
    setSelected(null);
    onApproved();
    // El renglón se va con su botón. Sin esto quien usa teclado volvería al inicio de la página
    box.current?.focus();
  };

  const columns: DataColumn<QueueItem>[] = [
    {
      id: 'content',
      header: copy.columns.content,
      title: true,
      cell: (item) => (
        <span className="flex min-w-0 flex-col text-left">
          <span className="wrap-anywhere">{item.title}</span>{' '}
          <span className="text-sm font-normal text-fg-muted">{kindOf(item)}</span>
        </span>
      ),
    },
    {
      id: 'instructor',
      header: copy.columns.instructor,
      cell: (item) => item.instructor ?? copy.noInstructor,
    },
    { id: 'state', header: copy.columns.state, cell: (item) => <StateBadge item={item} /> },
    {
      id: 'actions',
      header: copy.columns.actions,
      actions: true,
      align: 'right',
      cell: (item) => {
        if (item.type === 'deletion') {
          return (
            <Button
              variant="secondary"
              size="sm"
              className="max-sm:min-h-touch"
              aria-label={copy.reviewFor(item.title)}
              onClick={() => {
                setSelected(item.key);
              }}
            >
              {copy.review}
            </Button>
          );
        }
        return item.state === 'noPrice' ? (
          <Button
            variant="secondary"
            size="sm"
            className="max-sm:min-h-touch"
            aria-label={copy.goToPriceFor(item.title)}
            onClick={() => {
              onPrice(item);
            }}
          >
            {copy.goToPrice}
          </Button>
        ) : (
          <Button
            variant="tint"
            size="sm"
            className="max-sm:min-h-touch"
            disabled={busy}
            aria-label={copy.approveFor(item.title)}
            onClick={() => void approve(item)}
          >
            {text.prices.approve}
          </Button>
        );
      },
    },
  ];

  const counts: Record<QueueFilter, number> = {
    all: items.length,
    content: items.filter((item) => item.type === 'content').length,
    deletions: items.filter((item) => item.type === 'deletion').length,
  };
  const filters: QueueFilter[] = ['all', 'content', 'deletions'];

  const detail = current ? (
    current.type === 'deletion' ? (
      <DeletionRequestDetail
        key={current.key}
        api={deletion}
        request={current.request}
        onDone={(message) => {
          setSelected(null);
          onDeletionDone(message);
        }}
      />
    ) : (
      <ContentDetail
        item={current}
        busy={busy}
        onApprove={() => void approve(current)}
        onPrice={() => {
          onPrice(current);
        }}
      />
    )
  ) : null;

  return (
    <div
      ref={box}
      role="region"
      tabIndex={-1}
      aria-label={copy.caption}
      className="flex min-w-0 flex-col gap-3 outline-none"
    >
      <div className="grid items-start gap-4 min-[75rem]:grid-cols-[minmax(0,1fr)_17rem]">
        <DataTable
          caption={copy.caption}
          rows={shown}
          rowKey={(item) => item.key}
          columns={columns}
          selected={current?.key ?? null}
          onOpen={(item) => {
            setSelected(item.key);
          }}
          empty={items.length === 0 ? copy.empty : copy.noMatch}
          footer={shown.length > 0 ? copy.count(shown.length) : null}
          toolbar={
            <>
              {withDeletions ? (
                <SegmentedControl
                  label={copy.filtersLabel}
                  value={filter}
                  onChange={setFilter}
                  options={filters.map((id) => ({
                    value: id,
                    label: (
                      <>
                        {copy.filters[id]} <span className="tabular-nums">{counts[id]}</span>
                      </>
                    ),
                  }))}
                />
              ) : null}
              <TextField
                type="search"
                className="min-w-0 flex-1 basis-48 [&_input]:min-h-10 [&_input]:text-sm max-sm:[&_input]:min-h-touch"
                label={copy.searchLabel}
                labelHidden
                placeholder={copy.searchPlaceholder}
                autoComplete="off"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </>
          }
        />
        {wide && current ? (
          <section
            aria-label={current.title}
            className="flex min-w-0 flex-col gap-3 border-l border-line pl-4"
          >
            <h3 className="m-0 text-base font-bold wrap-anywhere text-heading">{current.title}</h3>
            {detail}
          </section>
        ) : null}
      </div>
      <p className="m-0 text-sm text-fg-muted">{copy.note}</p>
      {wide ? null : (
        <SideDrawer
          open={current !== null}
          onClose={() => {
            setSelected(null);
          }}
          icon={ClipboardCheck}
          title={current ? current.title : ''}
          closeLabel={copy.close}
        >
          {detail}
        </SideDrawer>
      )}
    </div>
  );
}

/** Lo que conviene saber antes de aprobar algo, con el enlace para verlo como lo dejó el instructor */
function ContentDetail({
  item,
  busy,
  onApprove,
  onPrice,
}: {
  item: ContentItem;
  busy: boolean;
  onApprove: () => void;
  onPrice: () => void;
}) {
  const { facts } = copy;
  const { row } = item;
  const price =
    row.kind === 'lesson' && row.free
      ? copy.states.sample
      : row.currentMxn === null
        ? copy.states.noPrice
        : t.billing.price(row.currentMxn);
  const pairs: [string, string][] = [
    ...(item.kind === 'subject' ? [] : [[facts.course, item.course] as [string, string]]),
    ...(item.unit === null ? [] : [[facts.unit, item.unit] as [string, string]]),
    [facts.instructor, item.instructor ?? copy.noInstructor],
    [facts.price, price],
    [facts.months, row.product ? String(row.product.accessMonths) : copy.noMonths],
    ...(item.inside > 0
      ? [[facts.pending, copy.pendingInside(item.inside)] as [string, string]]
      : []),
  ];
  return (
    <>
      <dl className="m-0 flex flex-col divide-y divide-line text-sm">
        {pairs.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 py-1.5">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="m-0 min-w-0 text-right font-semibold wrap-anywhere text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {item.state === 'noPrice' ? (
          <Button size="sm" className="max-sm:min-h-touch" onClick={onPrice}>
            {copy.goToPrice}
          </Button>
        ) : (
          <Button size="sm" className="max-sm:min-h-touch" disabled={busy} onClick={onApprove}>
            {text.prices.approve}
          </Button>
        )}
        <Button asChild variant="ghost" size="sm" className="max-sm:min-h-touch">
          <Link
            to={
              item.kind === 'lesson'
                ? panelsLaneText.instructor.lessonPath(item.subjectId, row.targetId)
                : panelsLaneText.instructor.subjectPath(item.subjectId)
            }
            state={fromAdmin}
          >
            <ExternalLink aria-hidden />
            {copy.openContent}
          </Link>
        </Button>
      </div>
    </>
  );
}
