// Apuntes de la clase. Un solo apunte que vive en Estudio como cualquier otro, con dos vistas (D3). Por minuto, que es una
// lista en el orden del video con un campo para escribir la siguiente nota (LessonTimeline), y Esquema, el editor de
// Apuntes, con su carga diferida para que TipTap solo baje al abrirlo. En las dos cada renglón se queda con el minuto en
// que se escribió. Arriba van el cambio de vista y Practicar, que abre las tarjetas de la clase en este mismo panel
//
// Las dos vistas comparten su forma, para que pasar de una a otra no parezca cambiar de app. Arriba el cambio de vista, el
// estado del apunte y Practicar. Abajo, fija, la misma barra con Tarjeta, Duda, Minuto, el botón verde, la ayuda y los tres
// puntos (NoteBar). Los minutos, las etiquetas de tarjeta y de duda y lo que va sonando también se ven igual
//
// Lo propio del esquema
//   - El editor de Apuntes con look notes, sin recuadro y con las marcas como se leen. Sus herramientas van en una fila
//     discreta, en computadora arriba de la barra de abajo y en el teléfono fija debajo del video, para tenerla a la mano con
//     el teclado abierto. Ahí la barra de abajo sube con el teclado (useKeyboardLift)
//   - Duda y Minuto toman la línea del cursor, sin quitarle el foco al editor. La duda lleva el minuto del video y la línea
//     también queda atada a él. Tarjeta es el botón del editor, que abre los tipos debajo de esa línea
//   - Una región viva que anuncia Duda guardada. El aviso se quita solo a los pocos segundos, y lo que no se pudo hacer se
//     queda hasta que sigues escribiendo o cambias de línea
//   - El botón verde de WhatsApp manda todas las dudas pendientes del curso al instructor. Solo sale si el curso tiene
//     seguimiento para este alumno
// Con el reloj apagado (YouTube sin avisos, demostración o un reproductor que todavía no dice el tiempo) la duda se guarda sin
// minuto
//
// Sin internet el apunte se guarda en este dispositivo y así lo dice, para que nadie crea que ya está en su cuenta
//
// El tiempo del video nunca llega aquí como estado. El panel solo se vuelve a pintar cuando el reloj se enciende o se
// apaga, y va memoizado, así el editor no se entera de los timeupdate
import type { Editor } from '@tiptap/core';
import { Check, Ellipsis } from 'lucide-react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { useDataApi } from '@/data/context';
import { ensureLessonOutline, type LessonContext } from '@/data/usecases/lessonStudy';
import type { Outline } from '@/data/schemas/outlines';
import { normalizeMoment, type LessonMoment } from '@/engines/lessonMoments';
import { findLine } from '@/engines/lessonTimeline';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SegmentedControl } from '@/ui/components/segmented';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { lineBadge } from '../outlines/lineBadge';
import type { OutlineTool } from '../outlines/OutlineEditor';
import type { SaveStatus } from '../outlines/useOutlineAutosave';
import { useLessonClock } from '../video/useLessonClock';
import { useLoaded } from '../store/useLoaded';
import { WhatsAppIcon } from '../support/WhatsAppIcon';
import {
  addDoubt,
  cleanDoubtText,
  pendingDoubts,
  useDoubts,
  type AddDoubtResult,
  type DoubtTarget,
} from './doubts';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';
import { NoteBar } from './NoteBar';
import { noteTool, notesFoot } from './noteBarClasses';
import { createNoteDraftMemory, type NoteDraftMemory } from './noteDraftMemory';
import { firstNotesView, rememberNotesView, type NotesView } from './notesView';
import { PracticeButton } from './PracticeButton';
import { sendDoubts } from './sendDoubts';
import { soundingLine } from './soundingLine';
import { useKeyboardLift } from './useKeyboardLift';
import { useLessonMinute } from './useLessonMinute';
import { useLessonOutline } from './useLessonOutline';
import { useLessonShortcuts } from './useLessonShortcuts';

const OutlineEditor = lazy(() =>
  import('../outlines/OutlineEditor').then((module) => ({ default: module.OutlineEditor })),
);

const LessonTimeline = lazy(() =>
  import('./LessonTimeline').then((module) => ({ default: module.LessonTimeline })),
);

const text = lessonLaneText.notes;
const views = lessonStudyPanelText.view;
const minuteText = lessonStudyPanelText.composer;
const doubtLabel = lessonStudyPanelText.timeline.doubt;

const VIEW_OPTIONS = [
  { value: 'timeline', label: views.timeline },
  { value: 'outline', label: views.outline },
] as const satisfies readonly { value: NotesView; label: string }[];

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: t.outlines.editor.saved,
  saving: t.outlines.editor.saving,
  unsaved: t.outlines.editor.unsaved,
  error: t.outlines.editor.saveFailed,
};

/** rail es el panel de computadora, que tiene su propio desplazamiento. bar es el teléfono, donde corre la página */
export type LessonNotesLayout = 'rail' | 'bar';

/** Las herramientas del editor en el menú de tres puntos, en los mismos grupos que por minuto */
const MENU: readonly (readonly OutlineTool['key'][])[] = [
  ['indent', 'outdent', 'tag', 'link'],
  ['undo', 'redo'],
];

/** Cuánto se queda a la vista el aviso de Duda guardada */
const SAVED_NOTICE_MS = 8000;

const HINT_ID = 'clase-duda-ayuda';
const ESCAPE_HINT_ID = 'clase-apuntes-teclado';

/** Ata la ayuda de teclado al recuadro del editor. El atributo va directo en su elemento y ProseMirror lo conserva */
function describeEditor(editor: Editor) {
  const apply = () => {
    if (editor.isDestroyed) return;
    editor.view.dom.setAttribute('aria-describedby', ESCAPE_HINT_ID);
  };
  if (editor.isInitialized) apply();
  else editor.on('create', apply);
}

function NotesBody({
  outline,
  userId,
  stickyBase,
  layout,
  target,
  support,
  context,
  memory,
  shortcuts,
  onPractice,
  onReload,
}: {
  onReload: () => void;
  outline: Outline;
  userId: string;
  context: LessonContext;
  memory: NoteDraftMemory;
  shortcuts: boolean;
  onPractice: (() => void) | null;
  stickyBase: string;
  layout: LessonNotesLayout;
  target: DoubtTarget;
  support: MySubjectSupport | null;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const clock = useLessonClock();
  const { available } = clock;
  const seek = useCallback(
    (to: LessonMoment) => {
      clock.seek(to);
    },
    [clock],
  );
  const { nodes, moments, status, merged, read, refresh, change, commit, stampLine, flushThen } =
    useLessonOutline(outline, userId);
  const [view, setView] = useState<NotesView>(() => firstNotesView(outline));
  // Las líneas con las que arranca el editor. Después manda él, y recargarlas le quitaría el cursor
  const [editorNodes, setEditorNodes] = useState(() => [...outline.nodes]);
  // Hace tarjeta la línea del cursor. Lo da el editor cuando está listo
  const toCard = useRef<(() => boolean) | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // El aviso de que se guardó se quita solo. Los demás esperan a que el alumno siga con sus apuntes
  const [fleeting, setFleeting] = useState(false);
  // Tras guardar una duda, con WhatsApp del instructor, el aviso dice el paso que falta
  const [sendHint, setSendHint] = useState(false);
  const doubts = useDoubts(userId);
  // Las dudas del curso que faltan por mandar. El botón verde lleva la cuenta
  const pending = pendingDoubts(doubts, target.subjectSlug).length;
  // Con esto cada nota dice si es una duda
  const doubtTexts = useMemo(
    () =>
      new Set(
        doubts.filter((doubt) => doubt.lessonId === target.lessonId).map((doubt) => doubt.text),
      ),
    [doubts, target.lessonId],
  );
  const [busy, setBusy] = useState(false);
  const activeLine = useRef<string | null>(null);
  const editorRef = useRef<Editor | null>(null);

  useEffect(() => {
    if (!fleeting || announcement === '') return;
    const timer = window.setTimeout(() => {
      setAnnouncement('');
    }, SAVED_NOTICE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [fleeting, announcement]);
  const announce = useCallback((message: string, passing = false, hint = false) => {
    setFleeting(passing);
    setSendHint(hint);
    setAnnouncement(message);
  }, []);

  /** El minuto de ahora, o null si el reproductor no lo dice */
  const minute = useCallback((): LessonMoment | null => {
    const now = clock.now();
    return now === null ? null : normalizeMoment(now);
  }, [clock]);

  const onChange = useCallback(
    (next: Outline['nodes']) => {
      setAnnouncement('');
      change(next, minute());
    },
    [change, minute],
  );
  const onActiveLine = useCallback((nodeId: string | null) => {
    activeLine.current = nodeId;
    setAnnouncement('');
  }, []);
  const onReady = useCallback((editor: Editor, makeCard: () => boolean) => {
    describeEditor(editor);
    editorRef.current = editor;
    toCard.current = makeCard;
  }, []);

  const showView = (next: NotesView) => {
    if (next === view) return;
    setAnnouncement('');
    activeLine.current = null;
    toCard.current = null;
    editorRef.current = null;
    // Cada vista arranca con lo último que se escribió en la otra, aunque todavía no se guarde
    if (next === 'outline') setEditorNodes([...read().nodes]);
    else refresh();
    rememberNotesView(next);
    setView(next);
  };

  const keepDoubt = (written: string, at: LessonMoment | null): AddDoubtResult => {
    try {
      return addDoubt(userId, target, cleanDoubtText(written), at);
    } catch {
      return 'failed';
    }
  };

  /** La línea donde está el cursor en el esquema, si ya tiene texto */
  const writtenLine = (): { id: string; text: string } | null => {
    const id = activeLine.current;
    const written = id === null ? '' : cleanDoubtText(findLine(read().nodes, id)?.text ?? '');
    return id === null || written === '' ? null : { id, text: written };
  };

  const saveDoubt = async () => {
    const line = writtenLine();
    if (line === null) {
      announce(text.doubtNoLine);
      return;
    }
    const at = minute();
    const result = keepDoubt(line.text, at);
    if (result === 'failed' || result === 'empty') {
      announce(result === 'empty' ? text.doubtNoLine : text.doubtFailed);
      return;
    }
    if (result === 'repeated') {
      announce(text.doubtRepeated, true);
      return;
    }
    if (at === null) {
      announce(text.doubtSaved, true, true);
      return;
    }
    // Con minuto, la línea también queda atada a él para volver al video desde los apuntes. Si eso falla la duda ya
    // quedó guardada, y se dice que se guardó
    setBusy(true);
    try {
      await stampLine(line.id, at);
    } catch {
      // La duda no depende del minuto de la línea
    } finally {
      setBusy(false);
    }
    announce(text.doubtSavedAt(momentClock(at)), true, true);
  };

  /** Cambia el minuto de la línea del cursor por el de ahora */
  const saveMinute = async () => {
    const line = writtenLine();
    const at = minute();
    if (line === null || at === null) {
      announce(at === null ? minuteText.noClock : minuteText.minuteNoLine);
      return;
    }
    try {
      await stampLine(line.id, at);
      announce(minuteText.minuteSet(momentClock(at)), true);
    } catch {
      announce(minuteText.minuteFailed);
    }
  };

  // Por minuto los atajos son del campo para escribir (NoteComposer)
  useLessonShortcuts(
    {
      card: () => {
        // Sin línea no hay nada que convertir, pero la tecla no debe meter un salto en el apunte
        toCard.current?.();
        return toCard.current !== null;
      },
      doubt: () => {
        if (!busy) void saveDoubt();
        return true;
      },
      minute: () => {
        void saveMinute();
        return true;
      },
    },
    shortcuts && view === 'outline',
    root,
  );

  const rail = layout === 'rail';
  const timeline = view === 'timeline';
  useKeyboardLift(root, !rail && !timeline);

  const sounding = useLessonMinute((now) =>
    timeline || now === null ? null : soundingLine(read().nodes, moments, normalizeMoment(now)),
  );
  const lineAside = useCallback(
    (nodeId: string): ReactNode => {
      const moment = moments?.[nodeId];
      if (!moment) return null;
      return (
        <MomentButton
          moment={moment}
          canSeek={available}
          onSeek={seek}
          withIcon
          quiet={nodeId !== sounding}
        />
      );
    },
    [moments, available, seek, sounding],
  );
  const flagOf = useCallback(
    (line: string) =>
      doubtTexts.size > 0 && doubtTexts.has(cleanDoubtText(line)) ? doubtLabel : null,
    [doubtTexts],
  );

  const online = useOnlineStatus();
  const statusText =
    status === 'saved' && !online ? t.outlines.editor.savedOffline : STATUS_TEXT[status];
  const whatsapp = support ? (
    <button
      type="button"
      aria-label={text.sendDoubts}
      title={text.sendDoubts}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-success bg-surface text-success transition-colors hover:bg-success-soft',
        // Va junto a los botones chicos de la barra, salvo que se use con el dedo
        rail ? 'size-9 pointer-coarse:size-touch' : 'size-touch',
      )}
      onClick={() => {
        const sent = sendDoubts({
          userId,
          support,
          lessonId: target.lessonId,
          lessonTitle: target.lessonTitle,
          now: clock.now(),
        });
        if (!sent) announce(text.sendFailed);
      }}
    >
      <WhatsAppIcon aria-hidden className="size-5" />
      {pending > 0 ? (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-success px-1 text-[0.6875rem] leading-none font-bold text-surface"
        >
          {text.pendingBadge(pending)}
        </span>
      ) : null}
    </button>
  ) : null;
  // Lo que no cabe junto a las vistas, porque hay que leerlo, baja a su propio renglón
  const ownRow = status === 'error' || (status === 'saved' && !online);
  const head = (
    <div
      // La lista mide esta orilla para no dejar una nota tapada (noteScroll.ts). En el teléfono el video la tapa entera o nada
      // (useTuckUnder)
      data-notes-head=""
      className={cn(
        '@container',
        // Los apuntes corren por debajo
        rail ? 'sticky -top-4 z-10 -mt-4 bg-surface pt-4 pb-2' : null,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label={views.label}
          options={VIEW_OPTIONS}
          value={view}
          onChange={showView}
          className="flex-nowrap"
          itemClassName={cn(
            'whitespace-nowrap @max-[23rem]:px-2.5 pointer-coarse:min-h-touch',
            rail ? 'min-h-8 px-3' : 'px-3.5',
          )}
        />
        <p
          role="status"
          className={cn(
            'flex min-w-0 items-center gap-1 text-xs',
            // En el ancho mínimo del panel y en un teléfono chico las vistas y Practicar llenan el renglón
            ownRow ? 'order-last w-full' : '@max-[21rem]:sr-only',
            status === 'error' ? 'font-medium text-danger' : 'text-fg-muted',
          )}
        >
          {status === 'error' ? null : status === 'saved' ? (
            <Check aria-hidden className="size-4 shrink-0" />
          ) : (
            <Ellipsis aria-hidden className="size-4 shrink-0" />
          )}
          <span className={ownRow ? undefined : '@max-[27rem]:sr-only'}>{statusText}</span>
        </p>
        {onPractice ? (
          <PracticeButton
            userId={userId}
            context={context}
            className={cn(
              'ml-auto @max-[25rem]:[&_svg]:hidden',
              rail ? 'pointer-coarse:min-h-touch' : 'min-h-touch',
            )}
            onOpen={() => {
              // Primero se guarda lo escrito, para que la última tarjeta también salga
              void flushThen(() => {
                onPractice();
                return Promise.resolve();
              });
            }}
          />
        ) : null}
      </div>
      {timeline ? (
        <p aria-live="polite" className="text-sm font-medium text-fg not-empty:mt-2">
          {announcement}
        </p>
      ) : null}
    </div>
  );
  return (
    // En computadora los apuntes llenan el panel y la barra queda al pie
    <div ref={root} className={cn('lesson-notes flex flex-col gap-2', rail ? 'flex-1' : null)}>
      {head}
      <div aria-live="polite">
        {merged ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-fg">
            <span>{text.merged}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                // Solo se recarga cuando lo escrito ya quedó guardado
                void flushThen((flushed) => {
                  if (flushed.saved) onReload();
                  return Promise.resolve();
                });
              }}
            >
              {text.showMerged}
            </Button>
          </div>
        ) : null}
      </div>
      {timeline ? (
        <Suspense fallback={<LoadingState label={text.loading} />}>
          <LessonTimeline
            nodes={nodes}
            moments={moments}
            read={read}
            commit={commit}
            doubtTexts={doubtTexts}
            onDoubt={keepDoubt}
            doubtHint={support ? text.doubtSendHint : text.doubtKeptHint}
            memory={memory}
            rail={rail}
            shortcuts={shortcuts}
            whatsapp={whatsapp}
          />
        </Suspense>
      ) : (
        <>
          {/* Las ayudas no se ven. Las lee el lector de pantalla al llegar al botón y al recuadro */}
          <p id={HINT_ID} className="sr-only">
            {text.saveDoubtHint}
          </p>
          <p id={ESCAPE_HINT_ID} className="sr-only">
            {t.outlines.editor.escapeHint}
          </p>
          <Suspense fallback={<LoadingState label={text.loading} />}>
            <OutlineEditor
              look="notes"
              nodes={editorNodes}
              onChange={onChange}
              badgeOf={lineBadge}
              flagOf={flagOf}
              activeLine={sounding}
              stickyTop={stickyBase}
              toolsBelow={rail}
              onActiveLine={onActiveLine}
              lineAside={lineAside}
              onReady={onReady}
              cardClassName={noteTool(rail)}
              foot={({ card, tools, toolbar, notice }) => (
                <div className={cn(notesFoot(rail), 'flex flex-col gap-2')}>
                  {notice}
                  {/* Región viva. Siempre está en la página, así el lector de pantalla la anuncia, y vacía no ocupa lugar */}
                  <p
                    aria-live="polite"
                    className="lesson-notes__feedback text-sm wrap-anywhere text-fg-muted empty:-mb-2"
                  >
                    {announcement}
                    {announcement !== '' && sendHint ? (
                      <span>. {support ? text.doubtSendHint : text.doubtKeptHint}</span>
                    ) : null}
                  </p>
                  {toolbar}
                  <NoteBar
                    rail={rail}
                    card={card}
                    // No se apaga sin línea ni sin reloj. Al tocarla dice qué falta, o guarda la duda sin minuto
                    doubt={{
                      onClick: () => {
                        void saveDoubt();
                      },
                      disabled: busy,
                      name: text.saveDoubt,
                      describedBy: HINT_ID,
                    }}
                    onMinute={() => {
                      void saveMinute();
                    }}
                    keepFocus
                    whatsapp={whatsapp}
                    menu={MENU.map((group) =>
                      tools
                        .filter((tool) => group.includes(tool.key))
                        .map(({ key, disabled = false, run }) => ({
                          key,
                          disabled,
                          run,
                          toField: true,
                        })),
                    )}
                    onField={() => {
                      editorRef.current?.commands.focus();
                    }}
                  />
                </div>
              )}
            />
          </Suspense>
        </>
      )}
    </div>
  );
}

export const LessonNotesPanel = memo(function LessonNotesPanel({
  userId,
  context,
  stickyBase,
  layout = 'bar',
  target,
  support = null,
  memory,
  shortcuts = true,
  onPractice = null,
}: {
  userId: string;
  /** Debe ser estable entre pinturas, si no el apunte se abre otra vez */
  context: LessonContext;
  /** Dónde queda pegada la barra fija, un valor de CSS. El borde de arriba del panel, o debajo del video en el teléfono */
  stickyBase: string;
  layout?: LessonNotesLayout;
  /** El curso y la clase de las dudas que se guardan aquí. Debe ser estable entre pinturas */
  target: DoubtTarget;
  /** El seguimiento del curso, para el botón de WhatsApp. null si este alumno no lo tiene */
  support?: MySubjectSupport | null;
  /** Donde se queda la nota a medias al cambiar de pestaña. Debe ser estable entre pinturas */
  memory?: NoteDraftMemory;
  /** Los atajos de tarjeta, duda y minuto. Se apagan mientras se practica */
  shortcuts?: boolean;
  /** Abre las tarjetas de la clase en el panel. Sin él no sale el botón. Debe ser estable entre pinturas */
  onPractice?: (() => void) | null;
}) {
  const { repos } = useDataApi();
  const ownMemory = useMemo(
    () => createNoteDraftMemory(userId, context.lessonId),
    [userId, context.lessonId],
  );
  const load = useCallback(
    () => ensureLessonOutline({ repos }, { id: userId }, context),
    [repos, userId, context],
  );
  const { state, retry } = useLoaded(load);
  if (state.status === 'loading') return <LoadingState label={text.loading} />;
  if (state.status === 'error') {
    return <ErrorState title={text.errorTitle} description={text.errorBody} onRetry={retry} />;
  }
  return (
    <NotesBody
      outline={state.value}
      userId={userId}
      stickyBase={stickyBase}
      layout={layout}
      target={target}
      support={support}
      context={context}
      memory={memory ?? ownMemory}
      shortcuts={shortcuts}
      onPractice={onPractice}
      onReload={retry}
    />
  );
});
