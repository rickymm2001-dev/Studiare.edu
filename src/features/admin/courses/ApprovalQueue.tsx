// La cola Por aprobar de Cursos. Una tabla con lo que espera en todos los cursos y, a un lado, el detalle de lo elegido con
// su precio y sus botones. En el teléfono el detalle sale en un cajón. Aprobar sigue la misma regla que en la hoja del
// curso, una clase sin precio que no es de muestra se queda pendiente y se dice cuál. Como publica, antes se confirma
import { ClipboardCheck, ExternalLink, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ApprovalApi } from '@/data/admin/approval/types';
import { formatMxn } from '@/data/admin/courses/money';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { DeletionRequestDetail } from '@/features/courseDeletion/AdminDeletions';
import { fromAdmin } from '@/features/instructor/courseOrigin';
import { SECTION_CARD } from '@/features/shared/panels/panelSections';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { segmentedScroll } from '@/ui/components/segmented-classes';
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
import { queuePlaceOf, withQueuePlace, type QueuePlace } from './queueAddress';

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

// Ámbar para lo que espera a alguien, igual que en la hoja de precios. El verde es de lo ya publicado
const TONES = {
  ready: 'warning',
  noPrice: 'warning',
  sample: 'neutral',
  waiting: 'neutral',
  deletion: 'danger',
} as const;

function StateBadge({ item }: { item: QueueItem }) {
  const state = item.type === 'deletion' ? 'deletion' : item.state;
  return (
    <Badge variant={TONES[state]} dot>
      {copy.states[state]}
    </Badge>
  );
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
  const [params, setParams] = useSearchParams();
  // La dirección dice dónde empezar y guarda lo que se va eligiendo, para regresar aquí después de ver un contenido
  const at = queuePlaceOf(params);
  const [place, setPlace] = useState<QueuePlace>(at ?? { filter: 'all', item: null });
  // Otra pestaña la deja puesta y escondida, así que al regresar con otra dirección se acomoda a ella. Mientras está
  // escondida la dirección es de otra pantalla y no cuenta
  const address = at ? `${at.filter} ${at.item ?? ''}` : null;
  const [seen, setSeen] = useState(address);
  if (at && address !== seen) {
    setSeen(address);
    setPlace(at);
  }
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  /** Por qué no se aprobó lo que se pidió desde su detalle. Sale ahí mismo, porque el cajón tapa el aviso de la página */
  const [failed, setFailed] = useState<{ key: string; text: string } | null>(null);
  /** Lo que se va a aprobar si se confirma, y desde dónde se pidió */
  const [asked, setAsked] = useState<{ item: ContentItem; from: 'row' | 'detail' } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** Lo recién aprobado, hasta que se va de la lista */
  const leaving = useRef<string | null>(null);
  const filter = withDeletions ? place.filter : 'all';
  const shown = filterQueue(items, filter, query);
  // En computadora siempre hay un detalle a la vista. En el teléfono solo al tocar un renglón
  const current =
    shown.find((item) => item.key === place.item) ?? (wide ? (shown[0] ?? null) : null);

  const go = (next: Partial<QueuePlace>) => {
    const to = { ...place, ...next };
    setPlace(to);
    setFailed(null);
    setParams((before) => withQueuePlace(before, to), { replace: true });
  };
  // Al terminar algo el renglón ya no está. La dirección no se toca, porque para entonces puede ser la de otra pantalla
  const unselect = () => {
    setPlace((before) => ({ ...before, item: null }));
  };

  // Al cerrar la confirmación el foco regresa al botón de su renglón, y ese renglón se va cuando llega la lista nueva. Sin
  // esto quien usa teclado volvería al inicio de la página
  useEffect(() => {
    if (leaving.current === null || items.some((item) => item.key === leaving.current)) return;
    leaving.current = null;
    box.current?.focus();
  }, [items]);

  const approve = async ({ item, from }: { item: ContentItem; from: 'row' | 'detail' }) => {
    setBusy(true);
    setFailed(null);
    onNote(null);
    const result = await approval.approve(item.kind, item.row.targetId);
    setBusy(false);
    setAsked(null);
    if (!result.ok) {
      const message = failureText(failureOf(result));
      if (from === 'detail') setFailed({ key: item.key, text: message });
      else onNote({ kind: 'error', text: message });
      return;
    }
    onNote(approvalNote(item.title, result.value));
    leaving.current = item.key;
    unselect();
    onApproved();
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
                go({ item: item.key });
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
            onClick={() => {
              setAsked({ item, from: 'row' });
            }}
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
          unselect();
          onDeletionDone(message);
        }}
      />
    ) : (
      <ContentDetail
        item={current}
        // Volver de la página del curso abre la cola con este mismo renglón
        from={`?${withQueuePlace(params, { ...place, item: current.key }).toString()}`}
        busy={busy}
        error={failed?.key === current.key ? failed.text : null}
        onApprove={() => {
          setFailed(null);
          setAsked({ item: current, from: 'detail' });
        }}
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
      className="grid min-w-0 items-start gap-4 outline-none min-[75rem]:grid-cols-[minmax(0,1fr)_19rem]"
    >
      <div className="flex min-w-0 flex-col gap-3">
        {counts.content > 0 ? <p className="m-0 text-sm text-fg-muted">{copy.note}</p> : null}
        <DataTable
          caption={copy.caption}
          rows={shown}
          rowKey={(item) => item.key}
          columns={columns}
          selected={current?.key ?? null}
          onOpen={(item) => {
            go({ item: item.key });
          }}
          empty={items.length === 0 ? copy.empty : copy.noMatch}
          footer={shown.length > 0 ? copy.count(shown.length) : null}
          toolbar={
            <>
              {withDeletions ? (
                <SegmentedControl
                  label={copy.filtersLabel}
                  className={segmentedScroll}
                  value={filter}
                  onChange={(next) => {
                    go({ filter: next });
                  }}
                  options={filters.map((id) => ({
                    value: id,
                    // El botón es flex y se come el espacio, así que los separa su propio hueco
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        {copy.filters[id]}{' '}
                        <span className="font-normal text-fg-muted tabular-nums">{counts[id]}</span>
                      </span>
                    ),
                  }))}
                />
              ) : null}
              <TextField
                type="search"
                className="min-w-0 flex-1 basis-48 [&_input]:min-h-10 [&_input]:text-sm max-sm:[&_input]:min-h-touch"
                label={copy.searchLabel}
                labelHidden
                icon={<Search aria-hidden />}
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
      </div>
      {wide && current ? (
        <section
          aria-label={current.title}
          className={cn(SECTION_CARD, 'flex min-w-0 flex-col gap-3')}
        >
          <h3 className="m-0 text-lg font-bold wrap-anywhere text-heading">{current.title}</h3>
          {detail}
        </section>
      ) : null}
      {wide ? null : (
        <SideDrawer
          open={current !== null}
          onClose={() => {
            go({ item: null });
          }}
          icon={ClipboardCheck}
          title={current ? current.title : ''}
          closeLabel={copy.close}
        >
          {detail}
        </SideDrawer>
      )}
      <ConfirmDialog
        open={asked !== null}
        title={asked ? copy.confirm.title(asked.item.title) : ''}
        body={asked ? copy.confirm.body[asked.item.kind] : ''}
        confirmLabel={copy.confirm.yes}
        cancelLabel={copy.confirm.cancel}
        busy={busy}
        onConfirm={() => {
          if (asked) void approve(asked);
        }}
        onCancel={() => {
          setAsked(null);
        }}
      >
        {asked ? <Facts pairs={placeAndPrice(asked.item)} /> : null}
      </ConfirmDialog>
    </div>
  );
}

type Pair = [label: string, value: string];

/** De qué curso y unidad es, y cuánto cuesta. Es lo que se revisa antes de publicarlo */
function placeAndPrice(item: ContentItem): Pair[] {
  const { facts } = copy;
  const { row } = item;
  const price =
    row.kind === 'lesson' && row.free
      ? copy.states.sample
      : row.currentMxn === null
        ? copy.states.noPrice
        : formatMxn(row.currentMxn);
  return [
    ...(item.kind === 'subject' ? [] : [[facts.course, item.course] satisfies Pair]),
    ...(item.unit === null ? [] : [[facts.unit, item.unit] satisfies Pair]),
    [facts.price, price],
  ];
}

function Facts({ pairs }: { pairs: readonly Pair[] }) {
  return (
    <dl className="m-0 flex flex-col divide-y divide-line text-sm">
      {pairs.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-1.5">
          <dt className="text-fg-muted">{label}</dt>
          <dd className="m-0 min-w-0 text-right font-semibold wrap-anywhere text-fg">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Lo que conviene saber antes de aprobar algo, con el enlace para verlo como lo dejó el instructor */
function ContentDetail({
  item,
  from,
  busy,
  error,
  onApprove,
  onPrice,
}: {
  item: ContentItem;
  /** La búsqueda de la cola con este renglón elegido */
  from: string;
  busy: boolean;
  /** Por qué no se pudo aprobar */
  error: string | null;
  onApprove: () => void;
  onPrice: () => void;
}) {
  const { facts } = copy;
  const { row } = item;
  const months = row.product?.accessMonths ?? null;
  const pairs: Pair[] = [
    [facts.instructor, item.instructor ?? copy.noInstructor],
    ...placeAndPrice(item),
    [facts.months, months === null ? copy.noMonths : String(months)],
    ...(item.inside > 0 ? [[facts.pending, copy.pendingInside(item.inside)] satisfies Pair] : []),
  ];
  return (
    <>
      <Facts pairs={pairs} />
      {error ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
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
            state={{ ...fromAdmin, search: from }}
          >
            <ExternalLink aria-hidden />
            {copy.openContent}
          </Link>
        </Button>
      </div>
    </>
  );
}
