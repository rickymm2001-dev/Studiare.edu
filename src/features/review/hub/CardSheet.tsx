// La hoja de una tarjeta encontrada, compacta para leerla. La pregunta, la respuesta y tres datos. Editar y Suspender van a la
// vista, y mover, reiniciar y eliminar en su menú. Una tarjeta que no es del alumno, o que sale de un apunte, no se edita aquí
import { Ellipsis, FolderInput, Pause, Pencil, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { useDataApi } from '@/data/context';
import { isEditableDeck, type Deck, type Note } from '@/data/schemas/decks';
import { resolveControversy } from '@/data/usecases/aiCards';
import { deleteManualNote, isFromOutline } from '@/data/usecases/manualDecks';
import { moveNotes, resetCards, setSuspended } from '@/data/usecases/organize';
import type { CardSearchRow } from '@/engines/cardSearch';
import { deckIndent, flattenDeckTree } from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SelectField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { showToast } from '@/ui/components/toastStore';
import { DueText } from '../../explore/cardLabels';
import { frontOf } from '../../explore/rowText';
import { CardHtml } from '../../shared/CardHtml';
import { ControversySignal } from '../../shared/ControversySignal';
import type { ReadySession } from '../../shared/RequireSession';
import type { CardFaces } from '../study';
import { CardSheetEditor } from './CardSheetEditor';

const text = studyHubText.card;
const shared = t.cardSearch.panel;

type Asking = 'reset' | 'remove' | null;

export function CardSheet({
  session,
  readOnly,
  row,
  note,
  decks,
  ownDecks,
  faces,
  nowMs,
  onClose,
  onDirtyChange,
}: {
  session: ReadySession;
  /** Sin curso activo. La tarjeta solo se lee */
  readOnly: boolean;
  row: CardSearchRow;
  note: Note | undefined;
  decks: readonly Deck[];
  /** Los mazos a los que se puede mover */
  ownDecks: readonly Deck[];
  faces: CardFaces | null;
  nowMs: number;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const api = useDataApi();
  const { user } = session;
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  // Al guardar o cancelar, el formulario se va y el foco regresa a Editar
  const editRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const deck = decks.find((entry) => entry.id === note?.deckId);
  const outlineId = note !== undefined && isFromOutline(note) ? note.outlineId : null;
  /** La nota, si el alumno la puede cambiar aquí */
  const ownNote =
    !readOnly &&
    note !== undefined &&
    note.origin !== 'preloaded' &&
    outlineId === null &&
    deck !== undefined &&
    isEditableDeck(deck, user.id)
      ? note
      : null;
  const targets =
    ownNote === null
      ? []
      : flattenDeckTree(ownDecks).filter((entry) => entry.deck.id !== ownNote.deckId);

  const run = async (job: () => Promise<string>, failed: string = shared.actionError) => {
    if (busy) return;
    setBusy(true);
    try {
      showToast({ text: await job() });
    } catch {
      showToast({ text: failed });
    } finally {
      setBusy(false);
    }
  };
  const startEditing = () => {
    setMoving(false);
    setEditing(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-heading">{text.label}</h2>
        <Button
          variant="ghost"
          size="icon"
          className="-my-2 -mr-2 shrink-0"
          aria-label={shared.close}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>

      {editing && ownNote ? (
        <CardSheetEditor
          session={session}
          note={ownNote}
          onDirtyChange={onDirtyChange}
          onDone={() => {
            setEditing(false);
          }}
        />
      ) : (
        <>
          <Flags row={row} />
          <div className="flex flex-col gap-2">
            {faces ? (
              <>
                <CardHtml html={faces.front} className="text-base font-semibold break-words" />
                <CardHtml html={faces.back} className="text-base break-words" />
              </>
            ) : (
              <p className="font-semibold break-words">{frontOf(row)}</p>
            )}
          </div>
          {row.controversy && note ? (
            <ControversySignal
              controversy={row.controversy}
              onVerify={async () => {
                await resolveControversy(api, user, note.id, 'verified');
              }}
              {...(ownNote ? { onEdit: startEditing } : {})}
            />
          ) : null}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-fg-muted">{shared.deck}</dt>
            <dd className="text-right break-words">{row.deckLabel}</dd>
            <dt className="text-fg-muted">{shared.due}</dt>
            <dd className="text-right">
              <DueText row={row} nowMs={nowMs} timeZone={user.timeZone} />
            </dd>
            <dt className="text-fg-muted">{shared.lapses}</dt>
            <dd className="text-right tabular-nums">{row.lapses.toLocaleString('es-MX')}</dd>
          </dl>
          {readOnly ? null : (
            <div className="flex flex-wrap items-center gap-2">
              {ownNote ? (
                <Button ref={editRef} variant="secondary" onClick={startEditing}>
                  <Pencil aria-hidden />
                  {shared.edit}
                </Button>
              ) : null}
              {outlineId !== null ? (
                <Button asChild variant="secondary">
                  <Link to={`${screenPath('outlines')}?apunte=${encodeURIComponent(outlineId)}`}>
                    {t.outlines.fromOutline.open}
                  </Link>
                </Button>
              ) : null}
              {/* No se deshabilita mientras trabaja, para no perder el foco. run ignora un segundo toque */}
              <Button
                variant="ghost"
                className="px-3"
                onClick={() => {
                  void run(async () => {
                    await setSuspended(api, user, [row.cardId], !row.suspended);
                    return row.suspended ? shared.resumed : shared.suspended;
                  });
                }}
              >
                {row.suspended ? <Play aria-hidden /> : <Pause aria-hidden />}
                {row.suspended ? shared.resume : shared.suspend}
              </Button>
              <Menu
                trigger={
                  <Button variant="ghost" size="icon" className="ml-auto" aria-label={text.more}>
                    <Ellipsis aria-hidden />
                  </Button>
                }
              >
                {targets.length > 0 ? (
                  <MenuItem
                    onSelect={() => {
                      setMoving(true);
                    }}
                  >
                    <FolderInput aria-hidden />
                    {text.move}
                  </MenuItem>
                ) : null}
                <MenuItem
                  onSelect={() => {
                    setAsking('reset');
                  }}
                >
                  <RotateCcw aria-hidden />
                  {text.reset}
                </MenuItem>
                {ownNote ? (
                  <>
                    <MenuSeparator />
                    <MenuItem
                      danger
                      onSelect={() => {
                        setAsking('remove');
                      }}
                    >
                      <Trash2 aria-hidden />
                      {text.remove}
                    </MenuItem>
                  </>
                ) : null}
              </Menu>
            </div>
          )}
          {moving && ownNote && targets.length > 0 ? (
            <MoveForm
              targets={targets}
              busy={busy}
              onMove={(deckId) => {
                void run(async () => {
                  await moveNotes(api, user, [ownNote.id], deckId);
                  setMoving(false);
                  return text.moved;
                }, text.moveError);
              }}
            />
          ) : null}
          {readOnly || ownNote ? null : (
            <p className="text-sm text-fg-muted">
              {outlineId !== null
                ? shared.fromOutline
                : note?.origin === 'preloaded'
                  ? shared.preloaded
                  : shared.notEditable}
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={asking !== null}
        danger
        busy={busy}
        title={asking === 'remove' ? text.removeTitle : text.resetTitle}
        body={asking === 'remove' ? text.removeBody : text.resetBody}
        confirmLabel={asking === 'remove' ? text.remove : text.reset}
        cancelLabel={asking === 'remove' ? text.keep : shared.resetNo}
        onCancel={() => {
          setAsking(null);
        }}
        onConfirm={() => {
          if (asking === 'remove' && ownNote) {
            void run(async () => {
              await deleteManualNote(api, user, ownNote.id);
              setAsking(null);
              onClose();
              return text.removed;
            }, text.removeError);
          } else {
            void run(async () => {
              await resetCards(api, user, [row.cardId]);
              setAsking(null);
              return shared.wasReset;
            });
          }
        }}
      />
    </div>
  );
}

/** Lo que hay que saber antes de leerla. Una tarjeta sin nada especial no lleva etiquetas */
function Flags({ row }: { row: CardSearchRow }) {
  if (!row.suspended && !row.leech && !row.aiDraft) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.aiDraft ? <Badge variant="warning">{t.aiCards.draftLabel}</Badge> : null}
      {row.suspended ? <Badge variant="warning">{t.cardSearch.statusOne.suspended}</Badge> : null}
      {row.leech ? <Badge variant="danger">{studyHubText.search.leech}</Badge> : null}
    </div>
  );
}

function MoveForm({
  targets,
  busy,
  onMove,
}: {
  targets: readonly { deck: Deck; depth: number }[];
  busy: boolean;
  onMove: (deckId: string) => void;
}) {
  const [target, setTarget] = useState('');
  const chosen = targets.some(({ deck }) => deck.id === target)
    ? target
    : (targets[0]?.deck.id ?? '');
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onMove(chosen);
      }}
    >
      <SelectField
        className="min-w-0 flex-1"
        label={text.moveTo}
        value={chosen}
        options={targets.map(({ deck, depth }) => ({
          value: deck.id,
          label: `${deckIndent(depth)}${deck.name}`,
        }))}
        onChange={(event) => {
          setTarget(event.target.value);
        }}
      />
      <Button type="submit" variant="secondary" disabled={busy}>
        {text.moveHere}
      </Button>
    </form>
  );
}
