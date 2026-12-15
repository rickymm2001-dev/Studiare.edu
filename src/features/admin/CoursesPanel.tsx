// Cursos y precios, un panel de Administración. Un buscador que sugiere mientras se escribe, la lista de cursos con lo que
// les falta y la hoja de un curso, con quién lo da, el enlace a su contenido y el precio del curso completo, de sus
// unidades y de sus clases, cada uno con su casilla. Propone la suma de las clases para la unidad y el curso, pone el
// mismo precio a todas las clases y guarda todo junto con una sola confirmación. Lo que todavía no se vende se pone a la
// venta al guardar su precio. Meses de acceso, visibilidad e historia quedan en Meses y visibilidad. El precio lo teclea el admin y
// es el que cobra la siguiente compra, porque el cobro lee el precio vigente de la base. Ninguna cifra vive en este código
import { Pencil } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type {
  AdminInstructor,
  AdminProduct,
  AdminSubject,
  CatalogOption,
  CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import { parseMoneyInput } from '@/data/admin/courses/money';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CardTitle } from '@/ui/components/card';
import { useCardNesting } from '@/ui/components/cardNesting';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import { ProductSettings, type SetNote } from './CourseProductSettings';
import { SubjectOwner } from './SubjectOwner';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
  type LoadState,
} from './courseAdminState';
import {
  applyToLessons,
  buildSheet,
  courseStatuses,
  defaultMonths,
  emptyLessons,
  goesOnSale,
  initialEdits,
  moneyText,
  needsReview,
  overallStatus,
  pricedLessons,
  reviewSheet,
  rowsOnSale,
  rowWarnings,
  searchPrices,
  sumSuggestion,
  type CourseSheet,
  type CourseStatus,
  type PriceChange,
  type PriceRow,
  type PriceWarning,
  type SearchHit,
} from './prices/pricesModel';

const copy = text.prices;
const owners = text.instructors;
const mxn = (value: number) => t.billing.price(value);

interface Tree {
  subject: AdminSubject;
  blocks: CatalogOption[];
  lessons: Map<string, CatalogOption[]>;
}

/** Todos los cursos con sus unidades y clases, para contar lo que falta y buscar en todo */
async function loadCatalog(api: CourseAdminApi): Promise<CourseAdminResult<Tree[]>> {
  const subjects = await api.listSubjects();
  if (!subjects.ok) return subjects;
  const trees = await Promise.all(
    subjects.value.map(async (subject): Promise<CourseAdminResult<Tree>> => {
      const blocks = await api.listBlocks(subject.id);
      if (!blocks.ok) return blocks;
      const lessons = await Promise.all(blocks.value.map((block) => api.listLessons(block.id)));
      const map = new Map<string, CatalogOption[]>();
      for (const [index, result] of lessons.entries()) {
        if (!result.ok) return result;
        const block = blocks.value[index];
        if (block) map.set(block.id, result.value);
      }
      return {
        ok: true,
        value: { subject, blocks: blocks.value, lessons: map },
      };
    }),
  );
  const out: Tree[] = [];
  for (const tree of trees) {
    if (!tree.ok) return tree;
    out.push(tree.value);
  }
  return { ok: true, value: out };
}

type Owner = { id: string; alias: string } | null;

export function CoursesPanel({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const catalog = useCourseAdminLoad(() => loadCatalog(api), 'catalog');
  const products = useCourseAdminLoad(() => api.listProducts(), 'products');
  // La lista de instructores se vuelve a leer al regresar al panel, por si en Personas se nombró a alguien
  const visit = useCardNesting()?.visit ?? 0;
  const instructors = useCourseAdminLoad(
    () => api.listInstructors(),
    `instructors-${String(visit)}`,
  );
  // El instructor recién asignado, sin volver a leer el catálogo ni borrar los precios tecleados
  const [owners, setOwners] = useState<Record<string, Owner>>({});
  // Después de guardar se vuelve a leer sin pasar por Cargando, para no borrar la tarjeta ni lo tecleado
  const [fresh, setFresh] = useState<AdminProduct[] | null>(null);
  const productList = fresh ?? (products.state.status === 'ready' ? products.state.value : null);
  const recount = useRecount();
  const refreshProducts = () => {
    recount();
    void api.listProducts().then((result) => {
      if (result.ok) setFresh(result.value);
    });
  };
  const [chosen, setChosen] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const { note, setNote } = useActionNote();

  const sheets: CourseSheet[] = useMemo(
    () =>
      catalog.state.status === 'ready' && productList
        ? catalog.state.value.map((tree) =>
            buildSheet(tree.subject, tree.blocks, tree.lessons, productList),
          )
        : [],
    [catalog.state, productList],
  );
  const statuses = useMemo(() => courseStatuses(sheets), [sheets]);
  const overall = overallStatus(statuses);

  const failure =
    catalog.state.status === 'failed'
      ? { failure: catalog.state.failure, retry: catalog.reload }
      : products.state.status === 'failed'
        ? { failure: products.state.failure, retry: products.reload }
        : null;
  const ready = catalog.state.status === 'ready' && productList !== null;
  // Abre solo el primer curso al que le falten precios, si no el primero de la lista
  const current =
    chosen ?? statuses.find((status) => status.missing > 0)?.subjectId ?? sheets[0]?.subjectId;
  const sheet = sheets.find((item) => item.subjectId === current) ?? null;
  // El siguiente curso con precios pendientes, para seguir sin volver a la lista
  const next = sheet
    ? (statuses.find((status) => status.missing > 0 && status.subjectId !== sheet.subjectId) ??
      null)
    : null;

  const subject =
    catalog.state.status === 'ready'
      ? catalog.state.value.find((tree) => tree.subject.id === current)?.subject
      : undefined;
  const owner = subject && subject.id in owners ? owners[subject.id] : undefined;
  const owned =
    subject && owner !== undefined
      ? { ...subject, instructorId: owner?.id ?? null, instructorAlias: owner?.alias ?? null }
      : subject;

  return (
    <div className="flex flex-col gap-5">
      <section aria-label={copy.title} className="flex flex-col gap-3">
        <ActionNote note={note} />
        {failure ? <FailureNotice failure={failure.failure} onRetry={failure.retry} /> : null}
        {!failure && !ready ? <LoadingState /> : null}
        {ready && statuses.length > 0 ? (
          <p
            className={cn(
              'text-base font-semibold',
              overall.missing > 0 ? 'text-warning' : 'text-success',
            )}
          >
            {copy.overall(overall.missing, overall.courses, overall.total)}
          </p>
        ) : null}
        {ready ? (
          <PriceSearch
            sheets={sheets}
            onPick={(hit) => {
              setChosen(hit.subjectId);
              setFocusKey(hit.key);
            }}
          />
        ) : null}
      </section>
      {ready && sheets.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.coursesEmpty}</p>
      ) : null}
      {ready && sheet ? (
        <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <CourseList
            statuses={statuses}
            current={sheet.subjectId}
            onPick={(id) => {
              setChosen(id);
              setFocusKey(null);
            }}
          />
          <PriceSheet
            key={sheet.subjectId}
            api={api}
            sheet={sheet}
            subject={owned}
            instructors={instructors.state}
            onRetryInstructors={instructors.reload}
            onAssigned={(next) => {
              setOwners((before) => ({ ...before, [sheet.subjectId]: next }));
            }}
            months={defaultMonths(productList, sheet)}
            setNote={setNote}
            onSaved={refreshProducts}
            focusKey={focusKey}
            onFocused={() => {
              setFocusKey(null);
            }}
            next={next}
            onNext={() => {
              if (!next) return;
              // Se lleva a la primera casilla publicada que no tiene precio
              const pending = sheets.find((item) => item.subjectId === next.subjectId);
              const target = pending && rowsOnSale(pending).find((row) => row.currentMxn === null);
              setChosen(next.subjectId);
              setFocusKey(target?.key ?? null);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function PriceSearch({
  sheets,
  onPick,
}: {
  sheets: readonly CourseSheet[];
  onPick: (hit: SearchHit) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const hits = useMemo(() => searchPrices(query, sheets), [query, sheets]);
  const open = query.trim().length >= 2;
  const pick = (hit: SearchHit) => {
    onPick(hit);
    setQuery('');
    setActive(0);
  };
  return (
    <div className="relative max-w-xl">
      <TextField
        label={copy.searchLabel}
        placeholder={copy.searchPlaceholder}
        value={query}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${String(active)}` : undefined}
        autoComplete="off"
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (!open) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, Math.max(hits.length - 1, 0)));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === 'Enter' && hits[active]) {
            event.preventDefault();
            pick(hits[active]);
          } else if (event.key === 'Escape') {
            setQuery('');
          }
        }}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={copy.searchLabel}
          className="mt-1 flex flex-col overflow-hidden rounded-md border-[1.5px] border-line-strong bg-surface"
        >
          {hits.length === 0 ? (
            <li
              role="option"
              aria-disabled="true"
              aria-selected="false"
              className="px-4 py-3 text-sm text-fg-muted"
            >
              {copy.searchEmpty}
            </li>
          ) : (
            hits.map((hit, index) => (
              <li
                key={hit.key}
                id={`${listId}-${String(index)}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(hit);
                }}
                onMouseEnter={() => {
                  setActive(index);
                }}
                className={cn(
                  'flex min-h-touch cursor-pointer flex-col justify-center px-4 py-2',
                  index === active && 'bg-primary-soft',
                )}
              >
                <span className="font-semibold text-fg">{hit.title}</span>
                <span className="text-sm text-fg-muted">
                  {hit.context
                    ? `${copy.searchKinds[hit.kind]} de ${hit.context}`
                    : copy.searchKinds[hit.kind]}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

function statusText(status: CourseStatus): { text: string; tone: string } {
  if (status.total === 0) return { text: copy.status.none, tone: 'text-fg-muted' };
  if (status.missing > 0)
    return { text: copy.status.missing(status.missing), tone: 'text-warning' };
  return { text: copy.status.done, tone: 'text-success' };
}

function CourseList({
  statuses,
  current,
  onPick,
}: {
  statuses: readonly CourseStatus[];
  current: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav aria-label={copy.coursesTitle} className="flex flex-col gap-2">
      <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {statuses.map((status) => {
          const shown = statusText(status);
          const selected = status.subjectId === current;
          return (
            <li key={status.subjectId} className="shrink-0">
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onPick(status.subjectId);
                }}
                className={cn(
                  'flex min-h-touch w-full flex-col items-start rounded-lg border-[1.5px] px-3 py-2 text-left',
                  selected
                    ? 'border-primary bg-primary-soft'
                    : 'border-line bg-surface hover:bg-muted',
                )}
              >
                <span className="font-bold text-heading">{status.title}</span>
                <span className={cn('text-sm font-semibold', shown.tone)}>{shown.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-fg-muted">{copy.newCourse}</p>
    </nav>
  );
}

async function saveOne(
  api: CourseAdminApi,
  change: PriceChange,
  months: number,
): Promise<CourseAdminResult<true>> {
  const existing = change.row.product;
  const onSale = goesOnSale(change.row);
  let productId = existing?.productId ?? null;
  if (productId === null) {
    const made = await api.createProduct({
      kind: change.row.kind,
      targetId: change.row.targetId,
      accessMonths: months,
    });
    if (!made.ok) return made;
    productId = made.value;
  }
  const priced = await api.setProductPrice({
    productId,
    amountMxn: change.amountMxn,
    billing: 'one_time',
    stripePriceId: null,
  });
  if (!priced.ok) return priced;
  // Lo nuevo nace escondido, igual que lo creado con la pantalla anterior. Con su precio ya puesto se muestra en la
  // tienda, que es lo que pidió el admin. Lo que ya existía conserva sus meses
  if (onSale) {
    const shown = await api.updateProduct({
      productId,
      accessMonths: existing?.accessMonths ?? months,
      visible: true,
    });
    if (!shown.ok) return shown;
  }
  return { ok: true, value: true };
}

function rowName(row: PriceRow): string {
  return row.kind === 'subject' ? copy.wholeCourse : row.title;
}

function PriceSheet({
  api,
  sheet,
  subject,
  instructors,
  onRetryInstructors,
  onAssigned,
  months,
  setNote,
  onSaved,
  focusKey,
  onFocused,
  next,
  onNext,
}: {
  api: CourseAdminApi;
  sheet: CourseSheet;
  subject: AdminSubject | undefined;
  instructors: LoadState<readonly AdminInstructor[]>;
  onRetryInstructors: () => void;
  onAssigned: (owner: Owner) => void;
  months: number;
  setNote: SetNote;
  onSaved: () => void;
  focusKey: string | null;
  onFocused: () => void;
  /** El siguiente curso con precios pendientes, si hay */
  next: CourseStatus | null;
  onNext: () => void;
}) {
  const [edits, setEdits] = useState<Record<string, string>>(() => initialEdits(sheet));
  const [same, setSame] = useState('');
  const [sameError, setSameError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [showInvalid, setShowInvalid] = useState(false);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const review = useMemo(() => reviewSheet(sheet, edits), [sheet, edits]);
  const lessonCount = pricedLessons(sheet);
  const empty = emptyLessons(sheet, edits);
  const original = useMemo(() => initialEdits(sheet), [sheet]);

  // Lo elegido en el buscador. Se lleva a la vista y toma el foco su casilla
  useEffect(() => {
    if (!focusKey) return;
    const input = box.current?.querySelector<HTMLInputElement>(`[data-price-key="${focusKey}"]`);
    if (input) {
      if (typeof input.scrollIntoView === 'function') input.scrollIntoView({ block: 'center' });
      input.focus();
    }
    onFocused();
  }, [focusKey, onFocused]);

  const touch = () => {
    setConfirming(false);
    setSaved(null);
  };
  const setEdit = (key: string, value: string) => {
    setEdits((before) => ({ ...before, [key]: value }));
    touch();
  };

  const applySame = (onlyEmpty: boolean) => {
    if (parseMoneyInput(same) === null) {
      setSameError(copy.invalid);
      return;
    }
    setSameError(null);
    setEdits((before) => applyToLessons(sheet, before, same, onlyEmpty));
    touch();
  };

  const askSave = () => {
    if (review.invalid.size > 0) {
      setShowInvalid(true);
      return;
    }
    setConfirmError(null);
    setConfirming(true);
  };

  const save = async () => {
    const changes = review.changes;
    let done = 0;
    setConfirmError(null);
    setProgress({ done, total: changes.length });
    for (const change of changes) {
      const result = await saveOne(api, change, months);
      if (!result.ok) {
        setProgress(null);
        setConfirmError(
          done > 0 ? copy.partial(done, changes.length) : failureText(failureOf(result)),
        );
        if (done > 0) onSaved();
        return;
      }
      done += 1;
      setProgress({ done, total: changes.length });
    }
    setProgress(null);
    setConfirming(false);
    // El aviso va junto al botón que se pulsó, no arriba de la página donde no se ve
    setSaved(done);
    onSaved();
  };

  const newSales = review.changes.filter(
    (change) => change.row.status === 'published' && goesOnSale(change.row),
  ).length;

  return (
    <div className="min-w-0 lg:border-l lg:border-line lg:pl-5" ref={box}>
      <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle id={titleId} className="text-2xl font-extrabold tracking-tight text-heading">
              {sheet.title}
            </CardTitle>
            <p className="text-sm text-fg-muted">{copy.counts(sheet.units, sheet.lessons)}</p>
          </div>
          <Button asChild variant="secondary">
            <Link
              to={panelsLaneText.instructor.subjectPath(sheet.subjectId)}
              aria-label={text.editContentFor(sheet.title)}
            >
              <Pencil aria-hidden />
              {text.editContent}
            </Link>
          </Button>
        </header>
        {subject ? (
          instructors.status === 'ready' ? (
            <SubjectOwner
              api={api}
              subject={subject}
              instructors={instructors.value}
              onAssigned={onAssigned}
            />
          ) : (
            // Sin la lista no se puede cambiar, pero se dice quién lo da hoy
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                {subject.instructorId === null
                  ? owners.noOwner
                  : owners.current(subject.instructorAlias ?? owners.unknownOwner)}
              </p>
              {instructors.status === 'failed' ? (
                <FailureNotice failure={instructors.failure} onRetry={onRetryInstructors} />
              ) : null}
            </div>
          )
        ) : null}

        {lessonCount > 0 ? (
          <form
            className="flex flex-col gap-2 rounded-lg bg-muted p-3"
            onSubmit={(event) => {
              event.preventDefault();
              // Con clases vacías solo llena esas, para no pisar lo que ya tenía precio
              applySame(empty > 0);
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                className="w-full sm:w-72"
                label={copy.sameLabel}
                inputMode="decimal"
                value={same}
                error={sameError}
                onChange={(event) => {
                  setSame(event.target.value);
                }}
              />
              <Button type="submit" variant="secondary">
                {empty === lessonCount
                  ? copy.sameApply(lessonCount)
                  : empty > 0
                    ? copy.sameApplyEmpty(empty)
                    : copy.sameChangeAll(lessonCount)}
              </Button>
            </div>
            {empty > 0 && empty < lessonCount ? (
              <div>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto min-h-0 px-0"
                  onClick={() => {
                    applySame(false);
                  }}
                >
                  {copy.sameApplyAll(lessonCount - empty)}
                </Button>
              </div>
            ) : null}
          </form>
        ) : null}

        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{sheet.title}</caption>
          <thead>
            <tr className="border-b border-line text-sm text-fg-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">
                {copy.colName}
              </th>
              <th scope="col" className="w-36 py-2 font-semibold sm:w-56">
                {copy.colPrice}
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row) => (
              <Fragment key={row.key}>
                <PriceLine
                  row={row}
                  value={edits[row.key] ?? ''}
                  original={original[row.key] ?? ''}
                  invalid={showInvalid && review.invalid.has(row.key)}
                  suggestion={sumSuggestion(sheet, row, edits)}
                  warnings={rowWarnings(sheet, row, edits)}
                  settingsOpen={settingsFor === row.key}
                  onChange={(value) => {
                    setEdit(row.key, value);
                  }}
                  onSettings={() => {
                    setSettingsFor(settingsFor === row.key ? null : row.key);
                  }}
                />
                {settingsFor === row.key && row.product ? (
                  <tr className="border-b border-line">
                    <td colSpan={2} className="py-3">
                      <ProductSettings
                        api={api}
                        product={row.product}
                        name={rowName(row)}
                        setNote={setNote}
                        onChanged={onSaved}
                        onClose={() => {
                          setSettingsFor(null);
                        }}
                      />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>

        {showInvalid && review.invalid.size > 0 ? (
          <p role="alert" className="text-sm text-danger">
            {copy.fixInvalid}
          </p>
        ) : null}

        {/* Con cambios por guardar la barra se queda a la vista al bajar por un curso largo */}
        <div
          className={cn(
            'flex flex-col gap-3 border-t border-line bg-surface pt-3',
            review.changes.length > 0 && 'lg:sticky lg:bottom-0 lg:pb-3',
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={review.changes.length === 0 || progress !== null} onClick={askSave}>
              {review.changes.length === 0 ? copy.nothing : copy.save(review.changes.length)}
            </Button>
            {review.changes.length > 0 || review.invalid.size > 0 ? (
              <Button
                variant="ghost"
                disabled={progress !== null}
                onClick={() => {
                  setEdits(initialEdits(sheet));
                  setConfirming(false);
                  setShowInvalid(false);
                }}
              >
                {copy.undo}
              </Button>
            ) : null}
            {progress ? (
              <span className="text-sm text-fg-muted">
                {copy.saving(progress.done, progress.total)}
              </span>
            ) : null}
          </div>
          <div role="status" className={saved === null ? 'sr-only' : 'flex flex-col gap-2'}>
            {saved !== null ? (
              <>
                <p className="rounded-lg bg-success-soft p-3 text-sm text-success">
                  {copy.saved(saved)}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <a
                    href={shellNavText.paths.catalog}
                    target="_blank"
                    rel="noopener"
                    className="text-sm font-semibold text-primary-ink underline underline-offset-4"
                  >
                    {copy.viewStore}
                  </a>
                  {next ? (
                    <Button variant="secondary" size="sm" onClick={onNext}>
                      {copy.nextCourse(next.title)}
                    </Button>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </div>

        {confirming && review.changes.length > 0 ? (
          <ConfirmPanel
            title={copy.confirmTitle}
            body={copy.confirmBody(review.changes.length, sheet.title)}
            confirmLabel={copy.confirm}
            tone="primary"
            busy={progress !== null}
            error={confirmError}
            onConfirm={() => void save()}
            onCancel={() => {
              setConfirming(false);
            }}
          >
            <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto text-sm">
              {review.changes.map((change) => {
                const warnings = needsReview(rowWarnings(sheet, change.row, edits));
                const tag = changeTag(change);
                return (
                  <li key={change.row.key} className="flex flex-col">
                    <span className="flex flex-wrap justify-between gap-x-3">
                      <span className="font-semibold text-fg">{rowName(change.row)}</span>
                      <span className="text-fg-muted">
                        {change.row.currentMxn === null
                          ? copy.changeNew(mxn(change.amountMxn))
                          : copy.changeFromTo(mxn(change.row.currentMxn), mxn(change.amountMxn))}
                      </span>
                    </span>
                    {tag ? <span className="text-fg-muted">{tag}</span> : null}
                    {warnings.map((warning) => (
                      <span key={warning.kind} className="font-semibold text-warning">
                        {warningText(warning)}
                      </span>
                    ))}
                  </li>
                );
              })}
            </ul>
            {newSales > 0 ? (
              <p className="text-sm text-fg">{copy.newSaleNote(newSales, months)}</p>
            ) : null}
          </ConfirmPanel>
        ) : null}
      </section>
    </div>
  );
}

/** Qué pasa en la tienda con lo que se guarda, cuando no es solo cambiar el precio */
function changeTag(change: PriceChange): string | null {
  if (change.row.status !== 'published') return copy.tags.draft;
  if (goesOnSale(change.row)) return copy.tags.newSale;
  if (change.row.product?.visible === false) return copy.tags.stillHidden;
  return null;
}

function warningText(warning: PriceWarning): string {
  switch (warning.kind) {
    case 'bigChange':
      return copy.warn.bigChange(mxn(warning.before));
    case 'moreThanLessons':
      return copy.warn.moreThanLessons(mxn(warning.sum));
    case 'saving':
      return copy.warn.saving(mxn(warning.amount));
    case 'cheaperThanUnit':
      return copy.warn.cheaperThanUnit(warning.name, mxn(warning.amount));
    case 'farFromLessons':
      return copy.warn.farFromLessons(mxn(warning.typical));
  }
}

function PriceLine({
  row,
  value,
  original,
  invalid,
  suggestion,
  warnings,
  settingsOpen,
  onChange,
  onSettings,
}: {
  row: PriceRow;
  value: string;
  original: string;
  invalid: boolean;
  suggestion: number | null;
  warnings: readonly PriceWarning[];
  settingsOpen: boolean;
  onChange: (value: string) => void;
  onSettings: () => void;
}) {
  const name = rowName(row);
  const typed = parseMoneyInput(value);
  const changed = typed !== null && typed.toFixed(2) !== row.currentMxn?.toFixed(2);
  const bigChange = warnings.some((warning) => warning.kind === 'bigChange');
  // Antes de la cifra nueva, el precio que tenía. Si el cambio es grande lo dice el aviso, con el mismo dato
  const hint =
    changed && !bigChange
      ? row.currentMxn === null
        ? copy.firstPrice
        : copy.before(mxn(row.currentMxn))
      : undefined;
  const offerSum = suggestion !== null && typed?.toFixed(2) !== suggestion.toFixed(2);
  // El aviso de más caro o de ahorro ya dice la suma, así no se repite
  const sumTold = warnings.some(
    (warning) => warning.kind === 'moreThanLessons' || warning.kind === 'saving',
  );
  return (
    <tr
      className={cn(
        'border-b border-line align-top last:border-b-0',
        row.kind === 'subject' && 'bg-primary-soft/40',
      )}
    >
      <th
        scope="row"
        className={cn(
          'py-3 pr-3 text-left font-normal',
          row.kind === 'lesson' && 'pl-6',
          row.kind !== 'lesson' && 'font-bold text-heading',
        )}
      >
        <span className="block">{name}</span>
        {row.status !== 'published' ? (
          <span className="block text-sm font-normal text-fg-muted">
            {copy.contentStatus[row.status]}
          </span>
        ) : null}
        {row.free ? (
          <span className="block text-sm font-normal text-fg-muted">{copy.freeSample}</span>
        ) : null}
        {row.status === 'published' && goesOnSale(row) && !row.free ? (
          <span className="block text-sm font-normal text-fg-muted">{copy.notSold}</span>
        ) : row.product?.visible === false ? (
          <span className="block text-sm font-semibold text-warning">{copy.hidden}</span>
        ) : null}
        {row.product ? (
          <Button
            variant="link"
            size="sm"
            className="mt-1 h-auto min-h-0 px-0 font-normal text-fg-muted"
            aria-label={copy.settingsFor(name)}
            aria-expanded={settingsOpen}
            onClick={onSettings}
          >
            {copy.settings}
          </Button>
        ) : null}
      </th>
      <td className="py-3">
        <div className="flex items-start gap-2">
          <TextField
            label={copy.priceFor(name)}
            labelHidden
            inputMode="decimal"
            placeholder={copy.noPrice}
            value={value}
            data-price-key={row.key}
            hint={hint}
            error={invalid ? copy.invalid : null}
            className="max-w-36"
            onChange={(event) => {
              onChange(event.target.value);
            }}
          />
          <span aria-hidden="true" className="mt-3 text-sm text-fg-muted">
            {copy.currency}
          </span>
        </div>
        {warnings.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-0.5 text-sm">
            {warnings.map((warning) => (
              <li
                key={warning.kind}
                className={
                  warning.kind === 'saving' ? 'text-fg-muted' : 'font-semibold text-warning'
                }
              >
                {warningText(warning)}
              </li>
            ))}
          </ul>
        ) : null}
        {offerSum || value !== original ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-fg-muted">
            {offerSum ? (
              <>
                {sumTold ? null : <span>{copy.sumHint(mxn(suggestion))}</span>}
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto min-h-0 px-0"
                  aria-label={copy.useSumFor(name)}
                  onClick={() => {
                    onChange(moneyText(suggestion));
                  }}
                >
                  {copy.useSum}
                </Button>
              </>
            ) : null}
            {value !== original ? (
              <Button
                variant="link"
                size="sm"
                className="h-auto min-h-0 px-0"
                aria-label={copy.undoRowFor(name)}
                onClick={() => {
                  onChange(original);
                }}
              >
                {copy.undoRow}
              </Button>
            ) : null}
          </div>
        ) : null}
      </td>
    </tr>
  );
}
