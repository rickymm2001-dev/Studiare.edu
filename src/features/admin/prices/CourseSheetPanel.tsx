// La hoja de un curso, a la derecha de Cursos y precios. Aprobar el curso, ponerlo público u oculto, quién lo da, el precio
// de todas sus clases y sus meses de una vez, y la tabla para cambiar cada renglón. Lo de la tabla se guarda junto, con una
// confirmación que enseña qué cambia, o se deja como borrador que solo ve el admin. El cobro siempre lee el precio vigente
// de la base
import { EyeOff, Trash2, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ApprovalApi, DraftRow } from '@/data/admin/approval/types';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type {
  AdminInstructor,
  AdminSubject,
  CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import { parseMoneyInput } from '@/data/admin/courses/money';
import { useLeaveGuard } from '@/features/shared/useLeaveGuard';
import { t } from '@/i18n/es-MX';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CardTitle } from '@/ui/components/card';
import { Menu, MenuItem } from '@/ui/components/menu';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { SubjectTile } from '@/ui/components/subject-tile';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { showDate } from '../courseAdminDates';
import { ActionNote, ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureOf, failureText, text, useActionNote, type LoadState } from '../courseAdminState';
import { targetState } from '../panelTarget';
import { SubjectOwner } from '../SubjectOwner';
import { afterMenu } from './afterMenu';
import { courseIcon } from './courseIcon';
import { CourseVisibility } from './CourseVisibility';
import { MoreButton } from './MoreButton';
import { PriceTable } from './PriceTable';
import {
  courseMonths,
  goesOnSale,
  hasPending,
  hiddenLessons,
  initialEdits,
  lessonPrice,
  moneyText,
  restingMoney,
  parseMonths,
  pricedLessons,
  reviewSheet,
  sameMonthsChanges,
  samePriceChanges,
  type CourseSheet,
  type CourseStatus,
  type PriceChange,
  type PriceRow,
} from './pricesModel';
import { approvalNote, rowName } from './priceText';
import { QuickSetting } from './QuickSetting';
import { ReviewChanges } from './ReviewChanges';

const copy = text.prices;
const owners = text.instructors;
const mxn = (value: number) => t.billing.price(value);

/** Lo que pide algo del admin, aprobarse o su precio. En el teléfono su unidad empieza abierta para que se vea */
const needsAttention = (row: PriceRow) =>
  row.status === 'pending' || (row.status === 'published' && !row.free && row.currentMxn === null);

const NOTHING: ReadonlySet<string> = new Set();

type Edits = Record<string, string>;

/** Lo que pide confirmación antes de hacerse */
type Ask =
  | { kind: 'table' }
  | { kind: 'price'; amountMxn: number; changes: PriceChange[]; others: number }
  | { kind: 'sample'; row: PriceRow; on: boolean }
  | { kind: 'unsell'; row: PriceRow }
  | { kind: 'hide' };

async function saveOne(
  api: CourseAdminApi,
  change: PriceChange,
  usualMonths: number,
): Promise<CourseAdminResult<true>> {
  const existing = change.row.product;
  const months = change.months ?? existing?.accessMonths ?? usualMonths;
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
  if (change.amountMxn !== null) {
    const priced = await api.setProductPrice({
      productId,
      amountMxn: change.amountMxn,
      billing: 'one_time',
      stripePriceId: null,
    });
    if (!priced.ok) return priced;
  }
  // Lo nuevo nace escondido. Con su precio ya puesto se muestra en la tienda, que es lo que pidió el admin. Lo que se
  // escondió a propósito teniendo precio sigue escondido
  const onSale = change.amountMxn !== null && goesOnSale(change.row);
  if (onSale || (existing !== null && change.months !== null)) {
    const shown = await api.updateProduct({
      productId,
      accessMonths: months,
      visible: onSale || (existing?.visible ?? false),
    });
    if (!shown.ok) return shown;
  }
  return { ok: true, value: true };
}

export function CourseSheetPanel({
  api,
  approval,
  sheet,
  subject,
  instructors,
  onRetryInstructors,
  usualMonths,
  onSaved,
  onTyping,
  onCatalogChanged,
  focusKey,
  onFocused,
  next,
  onNext,
  onDelete,
  deleting,
}: {
  api: CourseAdminApi;
  approval: ApprovalApi;
  sheet: CourseSheet;
  subject: AdminSubject | undefined;
  instructors: LoadState<readonly AdminInstructor[]>;
  onRetryInstructors: () => void;
  /** Los meses con los que sale a la venta algo nuevo */
  usualMonths: number;
  /** Cambió un precio o unos meses */
  onSaved: () => void;
  /** Hay o ya no hay algo escrito sin guardar. Debe ser estable entre pinturas */
  onTyping: (typing: boolean) => void;
  /** Cambió el contenido, como una aprobación, una muestra o quién lo da */
  onCatalogChanged: () => void;
  focusKey: string | null;
  onFocused: () => void;
  /** El siguiente curso con precios pendientes, si hay */
  next: CourseStatus | null;
  onNext: () => void;
  /** Abre la confirmación de eliminar. Sin ella no se ofrece en el menú del curso */
  onDelete?: (() => void) | undefined;
  /** La confirmación de eliminar, debajo del encabezado */
  deleting?: ReactNode;
}) {
  // Solo lo tecleado. Lo demás sale de la hoja, así una lectura nueva no borra ni pisa un cambio a medias
  const [typed, setTyped] = useState<Edits>({});
  const [typedMonths, setTypedMonths] = useState<Edits>({});
  // Si se escribió algo desde la última vez que se guardó. Un borrador recuperado no cuenta, ya está a salvo
  const [edited, setEdited] = useState(false);
  // Las dos cifras para todo el curso, escritas y sin guardar
  const [quickPrice, setQuickPrice] = useState(false);
  const [quickMonths, setQuickMonths] = useState(false);
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [working, setWorking] = useState(false);
  const [showInvalid, setShowInvalid] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const { note, setNote } = useActionNote();
  const box = useRef<HTMLDivElement>(null);
  // En el teléfono las unidades empiezan cerradas, porque un curso entero no cabe en la pantalla, menos las que piden algo
  const wide = useMediaQuery(TABLE_QUERY);
  const unitKeys = sheet.rows.filter((row) => row.kind === 'block').map((row) => row.key);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => {
    if (wide) return NOTHING;
    const asking = new Set(sheet.rows.filter(needsAttention).map((row) => row.blockKey));
    return new Set(unitKeys.filter((key) => !asking.has(key)));
  });
  // Los renglones de un borrador recuperado. Sus unidades se abren para que se vea lo que se va a guardar
  const [recovered, setRecovered] = useState<readonly string[]>([]);
  if (recovered.length > 0) {
    const units = new Set(
      sheet.rows.filter((row) => recovered.includes(row.key)).map((row) => row.blockKey),
    );
    setRecovered([]);
    setFolded(new Set([...folded].filter((key) => !units.has(key))));
  }
  // Lo que se busca puede estar en una unidad cerrada. Se abre antes de llevar el foco a su casilla
  const wanted = focusKey ? sheet.rows.find((row) => row.key === focusKey)?.blockKey : null;
  if (wanted && folded.has(wanted)) {
    setFolded(new Set([...folded].filter((key) => key !== wanted)));
  }

  const original = useMemo(() => initialEdits(sheet), [sheet]);
  const prices = useMemo(() => ({ ...original, ...typed }), [original, typed]);
  const months = useMemo(() => {
    const base: Edits = {};
    for (const row of sheet.rows) base[row.key] = String(row.product?.accessMonths ?? usualMonths);
    return { ...base, ...typedMonths };
  }, [sheet, usualMonths, typedMonths]);
  const review = useMemo(
    () => reviewSheet(sheet, prices, typedMonths),
    [sheet, prices, typedMonths],
  );
  const changed = useMemo(
    () => new Set(review.changes.map((change) => change.row.key)),
    [review.changes],
  );
  const busy = progress !== null || working;
  const commonPrice = lessonPrice(sheet);
  const commonMonths = courseMonths(sheet);
  const pending = hasPending(sheet);
  const outOfSight = hiddenLessons(sheet);
  const subjectRow = sheet.rows.find((row) => row.kind === 'subject');
  const count = review.changes.length;
  const nothing = count === 0 && review.invalid.size === 0;
  const unsaved = (edited && !nothing) || quickPrice || quickMonths;
  useLeaveGuard(unsaved);
  useEffect(() => {
    if (!unsaved) return;
    onTyping(true);
    return () => {
      onTyping(false);
    };
  }, [unsaved, onTyping]);

  // El borrador guardado se pone en sus casillas al abrir el curso, sin pisar lo que ya se tecleó
  useEffect(() => {
    let stopped = false;
    void approval.readDraft(sheet.subjectId).then((result) => {
      if (stopped || !result.ok || !result.value) return;
      const draft = result.value;
      const amounts: Edits = {};
      const spans: Edits = {};
      for (const row of draft.rows) {
        if (row.amountMxn !== null) amounts[row.key] = moneyText(row.amountMxn);
        if (row.months !== null) spans[row.key] = String(row.months);
      }
      setTyped((before) => ({ ...amounts, ...before }));
      setTypedMonths((before) => ({ ...spans, ...before }));
      setDraftAt(draft.savedAt);
      setRecovered(draft.rows.map((row) => row.key));
    });
    return () => {
      stopped = true;
    };
  }, [approval, sheet.subjectId]);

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
    setAsk(null);
    setSaved(null);
    setNote(null);
  };
  const closeAsk = () => {
    setAsk(null);
  };
  const clearDraft = () => {
    setDraftAt(null);
    void approval.clearDraft(sheet.subjectId);
  };
  /** Corre una acción que va de una vez. Si falla lo dice y devuelve null */
  const run = async <T,>(action: () => Promise<CourseAdminResult<T>>): Promise<T | null> => {
    touch();
    setWorking(true);
    const result = await action();
    setWorking(false);
    if (result.ok) return result.value;
    setNote({ kind: 'error', text: failureText(failureOf(result)) });
    return null;
  };

  /** Guarda uno por uno. Si algo falla a la mitad dice cuántos quedaron, y lo que falta sigue en sus casillas */
  const saveAll = async (changes: readonly PriceChange[]): Promise<boolean> => {
    let failed: string | null = null;
    let done = 0;
    setAskError(null);
    setSaved(null);
    setNote(null);
    setProgress({ done, total: changes.length });
    for (const change of changes) {
      const result = await saveOne(api, change, usualMonths);
      if (!result.ok) {
        failed = done > 0 ? copy.partial(done, changes.length) : failureText(failureOf(result));
        break;
      }
      done += 1;
      setProgress({ done, total: changes.length });
    }
    setProgress(null);
    if (done > 0) onSaved();
    if (failed !== null) {
      setAskError(failed);
      setNote({ kind: 'error', text: failed });
      return false;
    }
    setAsk(null);
    setSaved(done);
    return true;
  };

  const askSave = () => {
    if (review.invalid.size > 0) {
      setShowInvalid(true);
      return;
    }
    setAskError(null);
    setAsk({ kind: 'table' });
  };

  const saveTable = async () => {
    if (!(await saveAll(review.changes))) return;
    setEdited(false);
    if (draftAt !== null) clearDraft();
  };

  /** Una clase que ya costaba eso no se guarda, pero lo tecleado encima se quita. Si no, la suma usaría esa otra cifra */
  const dropTypedLessons = () => {
    const lessons = new Set(
      sheet.rows.filter((row) => row.kind === 'lesson').map((row) => row.key),
    );
    setTyped((before) =>
      Object.fromEntries(Object.entries(before).filter(([key]) => !lessons.has(key))),
    );
  };

  /** El precio se pone en las casillas y se guarda, así lo que falte por guardar no se pierde si algo falla */
  const putPrice = (changes: readonly PriceChange[], amountMxn: number) => {
    dropTypedLessons();
    // Si no se alcanza a guardar, estas cifras siguen en sus casillas sin guardar
    setEdited(true);
    setTyped((before) => ({
      ...before,
      ...Object.fromEntries(changes.map(({ row }) => [row.key, moneyText(amountMxn)])),
    }));
    void saveAll(changes);
  };

  const applyPrice = (amountMxn: number) => {
    touch();
    const changes = samePriceChanges(sheet, amountMxn);
    if (changes.length === 0) {
      dropTypedLessons();
      setNote({ kind: 'ok', text: copy.quick.samePrice });
      return;
    }
    // Las que ya costaban otra cosa, o tienen otra cifra tecleada que se perdería
    const others = changes.filter(({ row }) => {
      const value = parseMoneyInput(typed[row.key] ?? '');
      return row.currentMxn !== null || (value !== null && value !== amountMxn);
    }).length;
    if (others > 0) {
      setAskError(null);
      setAsk({ kind: 'price', amountMxn, changes, others });
    } else putPrice(changes, amountMxn);
  };

  const applyMonths = (value: number) => {
    touch();
    const changes = sameMonthsChanges(sheet, value);
    // Lo que todavía no se vende no tiene dónde guardar sus meses. Quedan en la tabla y se guardan con su precio
    const unsold = sheet.rows.some((row) => row.product === null);
    setTypedMonths(
      Object.fromEntries(
        sheet.rows.filter((row) => row.product === null).map((row) => [row.key, String(value)]),
      ),
    );
    if (changes.length > 0) void saveAll(changes);
    else {
      setNote({
        kind: 'ok',
        text: unsold ? copy.quick.monthsWithPrice : copy.quick.sameMonths,
      });
    }
  };

  const saveDraft = async () => {
    if (review.invalid.size > 0) {
      setShowInvalid(true);
      return;
    }
    const rows: DraftRow[] = review.changes.map((change) => ({
      key: change.row.key,
      amountMxn: change.amountMxn,
      months: change.months,
    }));
    if ((await run(() => approval.saveDraft(sheet.subjectId, rows))) === null) return;
    setDraftAt(new Date().toISOString());
    setEdited(false);
    setNote({ kind: 'ok', text: copy.draft.saved });
  };

  const undo = () => {
    touch();
    setTyped({});
    setTypedMonths({});
    setEdited(false);
    setShowInvalid(false);
    if (draftAt !== null) clearDraft();
  };

  const approve = async (row: PriceRow) => {
    const reply = await run(() => approval.approve(row.kind, row.targetId));
    if (!reply) return;
    setNote(approvalNote(rowName(row), reply));
    onCatalogChanged();
  };

  const setSample = async (row: PriceRow, on: boolean) => {
    if ((await run(() => approval.setSample(row.kind, row.targetId, on))) === null) return;
    setNote({ kind: 'ok', text: on ? copy.sampleOn(rowName(row)) : copy.sampleOff(rowName(row)) });
    onCatalogChanged();
  };

  const setVisible = async (visible: boolean) => {
    if ((await run(() => approval.setVisible('subject', sheet.subjectId, visible))) === null)
      return;
    setNote({
      kind: 'ok',
      text: visible
        ? copy.visibility.nowPublic(sheet.title)
        : copy.visibility.nowHidden(sheet.title),
    });
    onCatalogChanged();
  };

  const setRowVisible = async (row: PriceRow, visible: boolean) => {
    if ((await run(() => approval.setVisible(row.kind, row.targetId, visible))) === null) return;
    setNote({
      kind: 'ok',
      text: visible ? copy.hiding.shown(rowName(row)) : copy.hiding.hidden(rowName(row)),
    });
    onCatalogChanged();
  };

  const showInStore = async (row: PriceRow) => {
    const { product } = row;
    if (!product) return;
    const reply = await run(() =>
      api.updateProduct({
        productId: product.productId,
        accessMonths: product.accessMonths ?? usualMonths,
        visible: true,
      }),
    );
    if (reply === null) return;
    setNote({ kind: 'ok', text: copy.shown(rowName(row)) });
    onSaved();
  };

  /** Lo saca de la venta sin tocar su precio ni sus meses. Quien ya lo compró conserva su acceso */
  const stopSelling = async (row: PriceRow) => {
    const { product } = row;
    if (!product) return;
    const reply = await run(() =>
      api.updateProduct({
        productId: product.productId,
        accessMonths: product.accessMonths ?? usualMonths,
        visible: false,
      }),
    );
    if (reply === null) return;
    setNote({ kind: 'ok', text: copy.selling.stopped(rowName(row)) });
    onSaved();
  };

  // A quién se le crea su perfil desde el menú. Es quien ya da el curso
  const ownerId = subject?.instructorId ?? null;
  const person =
    instructors.status === 'ready'
      ? instructors.value.find((item) => item.userId === ownerId)
      : undefined;
  const owner =
    ownerId === null
      ? null
      : {
          userId: ownerId,
          email: person?.email ?? null,
          alias: person?.alias ?? subject?.instructorAlias ?? null,
        };

  return (
    <div className="min-w-0 xl:border-l xl:border-line xl:pl-4" ref={box}>
      <section aria-labelledby="curso-abierto" className="flex min-w-0 flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <SubjectTile {...courseIcon(sheet.title)} />
            <div className="flex min-w-0 flex-col">
              <CardTitle
                id="curso-abierto"
                className="m-0 text-xl font-extrabold tracking-tight text-heading"
              >
                {sheet.title}
              </CardTitle>
              <p className="m-0 text-sm text-fg-muted">{copy.counts(sheet.units, sheet.lessons)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pending && subjectRow ? (
              <Button
                variant="tint"
                size="sm"
                className="max-sm:min-h-touch"
                disabled={busy}
                onClick={() => void approve(subjectRow)}
              >
                {copy.approveCourse}
              </Button>
            ) : null}
            {/* Un borrador y lo que espera su primera aprobación no se esconden, todavía nadie los ve */}
            {subjectRow?.status === 'published' || subjectRow?.status === 'hidden' ? (
              <CourseVisibility
                visible={subjectRow.status === 'published'}
                busy={busy}
                onChange={(visible) => {
                  // Ponerlo público va de una vez. Ocultarlo lo quita de la venta, así que se pregunta
                  if (visible) void setVisible(true);
                  else {
                    touch();
                    setAsk({ kind: 'hide' });
                  }
                }}
              />
            ) : null}
            {onDelete || owner ? (
              <Menu
                trigger={
                  <MoreButton
                    label={copy.courseMenu(sheet.title)}
                    busy={busy}
                    className="sm:size-9"
                  />
                }
              >
                {owner ? (
                  <MenuItem asChild>
                    <Link
                      to={panelsNav.paths.adminPeople}
                      state={targetState({ person: owner, instructorFile: true })}
                    >
                      <UserRound aria-hidden />
                      {owners.createProfile}
                    </Link>
                  </MenuItem>
                ) : null}
                {onDelete ? (
                  <MenuItem
                    danger
                    onSelect={() => {
                      touch();
                      afterMenu(onDelete);
                    }}
                  >
                    <Trash2 aria-hidden />
                    {courseDeletionText.admin.button}
                  </MenuItem>
                ) : null}
              </Menu>
            ) : null}
          </div>
        </header>
        {deleting}

        {subjectRow?.status === 'hidden' ? (
          <p className="m-0 rounded-md bg-muted px-3 py-2 text-sm">{copy.visibility.hiddenHint}</p>
        ) : null}
        {ask?.kind === 'hide' ? (
          <ConfirmPanel
            title={copy.visibility.hideTitle}
            body={copy.visibility.hideBody(sheet.title)}
            confirmLabel={copy.visibility.hide}
            tone="primary"
            busy={busy}
            onConfirm={() => void setVisible(false)}
            onCancel={closeAsk}
          />
        ) : null}

        {/* Una sola línea desde la tableta. Guardar sale al lado de su casilla cuando se cambia */}
        <div className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-2 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,4fr)]">
          {subject ? (
            instructors.status === 'ready' ? (
              <SubjectOwner
                className="sm:col-span-2 md:col-span-1"
                api={api}
                subject={subject}
                instructors={instructors.value}
                onAssigned={onCatalogChanged}
              />
            ) : (
              // Sin la lista no se puede cambiar, pero se dice quién lo da hoy
              <div className="flex flex-col gap-2 sm:col-span-2 md:col-span-1">
                <p className="m-0 text-sm font-semibold">{owners.ownerLabel}</p>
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
          <QuickSetting
            title={copy.quick.priceTitle}
            label={copy.quick.priceLabel(sheet.title)}
            unit={copy.currency}
            value={typeof commonPrice === 'number' ? moneyText(commonPrice) : ''}
            placeholder={commonPrice === 'mixed' ? copy.quick.mixed : copy.noPrice}
            inputMode="decimal"
            parse={parseMoneyInput}
            atRest={restingMoney}
            invalid={copy.invalid}
            busy={busy || pricedLessons(sheet) === 0}
            saveLabel={copy.quick.savePrice(sheet.title)}
            onSave={applyPrice}
            onTyping={setQuickPrice}
          />
          <QuickSetting
            title={copy.quick.monthsTitle}
            label={copy.quick.monthsLabel(sheet.title)}
            unit={copy.quick.monthsUnit}
            value={commonMonths === 'mixed' ? '' : String(commonMonths ?? usualMonths)}
            placeholder={copy.quick.mixed}
            inputMode="numeric"
            parse={parseMonths}
            invalid={copy.monthsInvalid}
            busy={busy}
            saveLabel={copy.quick.saveMonths(sheet.title)}
            onSave={applyMonths}
            onTyping={setQuickMonths}
          />
        </div>

        <ActionNote note={note} />
        {ask?.kind === 'price' ? (
          <ConfirmPanel
            title={copy.quick.confirmTitle(mxn(ask.amountMxn))}
            body={copy.quick.confirmBody(ask.others, pricedLessons(sheet), mxn(ask.amountMxn))}
            confirmLabel={copy.quick.confirm}
            tone="primary"
            busy={busy}
            error={askError}
            onConfirm={() => {
              putPrice(ask.changes, ask.amountMxn);
            }}
            onCancel={closeAsk}
          />
        ) : null}
        {ask?.kind === 'sample' ? (
          <ConfirmPanel
            title={ask.on ? copy.sampleCourse.onTitle : copy.sampleCourse.offTitle}
            body={
              ask.on
                ? copy.sampleCourse.onBody(sheet.title)
                : copy.sampleCourse.offBody(sheet.title)
            }
            confirmLabel={ask.on ? copy.sampleCourse.on : copy.sampleCourse.off}
            tone="primary"
            busy={busy}
            onConfirm={() => void setSample(ask.row, ask.on)}
            onCancel={closeAsk}
          />
        ) : null}
        {ask?.kind === 'unsell' ? (
          <ConfirmPanel
            title={copy.selling.title}
            body={copy.selling.body(rowName(ask.row))}
            confirmLabel={copy.selling.stop}
            tone="primary"
            busy={busy}
            onConfirm={() => void stopSelling(ask.row)}
            onCancel={closeAsk}
          />
        ) : null}

        <div className="flex flex-col gap-2">
          {pending || unitKeys.length > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              {pending ? (
                <p className="m-0 min-w-0 flex-1 basis-60 text-sm text-fg-muted">
                  {copy.pendingHint}
                </p>
              ) : null}
              {unitKeys.length > 1 ? (
                <button
                  type="button"
                  className="ml-auto min-h-touch cursor-pointer text-sm font-semibold text-primary-ink underline-offset-4 hover:underline sm:min-h-6"
                  onClick={() => {
                    setFolded(new Set(folded.size === 0 ? unitKeys : []));
                  }}
                >
                  {folded.size === 0 ? copy.units.closeAll : copy.units.openAll}
                </button>
              ) : null}
            </div>
          ) : null}
          {outOfSight > 0 ? (
            <p className="m-0 flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm">
              <EyeOff aria-hidden className="mt-px size-5 shrink-0 text-warning" />
              <span>
                <strong className="font-bold">{copy.status.hiddenLessons(outOfSight)}.</strong>{' '}
                {copy.hiding.alert(outOfSight)}
              </span>
            </p>
          ) : null}
          {/* La tabla se recorre por dentro. Con cambios, la barra de guardar se pega al borde de la ventana mientras la tabla
              siga a la vista, porque en una laptop su final queda más abajo. No lleva caja, porque ya va dentro de la tarjeta, y en
              el teléfono llega hasta sus orillas */}
          <div className="min-w-0 overflow-x-clip max-sm:-mx-4">
            <div className="relative overflow-x-auto sm:max-h-[min(70vh,42rem)] sm:overflow-y-auto">
              <PriceTable
                sheet={sheet}
                prices={prices}
                months={months}
                changed={changed}
                invalid={showInvalid ? review.invalid : NOTHING}
                folded={folded}
                busy={busy}
                onFold={(key) => {
                  const open = new Set(folded);
                  if (!open.delete(key)) open.add(key);
                  setFolded(open);
                }}
                onPrice={(key, value) => {
                  setTyped((before) => ({ ...before, [key]: value }));
                  setEdited(true);
                  touch();
                }}
                onMonths={(key, value) => {
                  setTypedMonths((before) => ({ ...before, [key]: value }));
                  setEdited(true);
                  touch();
                }}
                onSample={(row, on) => {
                  if (row.kind === 'subject') {
                    touch();
                    setAsk({ kind: 'sample', row, on });
                  } else void setSample(row, on);
                }}
                onApprove={(row) => void approve(row)}
                onShow={(row) => void showInStore(row)}
                onStopSelling={(row) => {
                  touch();
                  setAsk({ kind: 'unsell', row });
                }}
                onVisible={(row, visible) => void setRowVisible(row, visible)}
              />
            </div>
            <div
              className={cn(
                'flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-4 py-2 sm:px-0',
                count > 0 && 'sticky bottom-0 z-10',
              )}
            >
              <p className="m-0 min-w-0 flex-1 basis-40 text-sm text-fg-muted">
                {progress
                  ? copy.saving(progress.done, progress.total)
                  : draftAt !== null
                    ? copy.draft.since(showDate(draftAt))
                    : null}
              </p>
              {!nothing || draftAt !== null ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="max-sm:min-h-touch"
                  disabled={busy}
                  onClick={undo}
                >
                  {draftAt !== null ? copy.draft.discard : copy.undo}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                className="max-sm:min-h-touch"
                disabled={busy || nothing}
                onClick={() => void saveDraft()}
              >
                {copy.draft.save}
              </Button>
              <Button
                size="sm"
                className="max-sm:min-h-touch"
                disabled={busy || nothing}
                onClick={askSave}
              >
                {count === 0 ? copy.nothing : copy.save(count)}
              </Button>
            </div>
          </div>
          {showInvalid && review.invalid.size > 0 ? (
            <p role="alert" className="text-sm text-danger">
              {copy.fixInvalid}
            </p>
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

        {ask?.kind === 'table' && count > 0 ? (
          <ConfirmPanel
            title={copy.confirmTitle}
            body={copy.confirmBody(count, sheet.title)}
            confirmLabel={copy.confirm}
            tone="primary"
            busy={busy}
            error={askError}
            onConfirm={() => void saveTable()}
            onCancel={closeAsk}
          >
            <ReviewChanges sheet={sheet} changes={review.changes} prices={prices} />
          </ConfirmPanel>
        ) : null}
      </section>
    </div>
  );
}
