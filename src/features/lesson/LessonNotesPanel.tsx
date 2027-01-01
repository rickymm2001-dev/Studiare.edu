// Apuntes de la clase. Es el mismo editor de esquema de Apuntes, con su carga diferida para que TipTap solo baje
// cuando el alumno abre esta pestaña, y el apunte vive en Estudio como cualquier otro. Agrega (lámina 11 del PPT de
// vistas, 16 de diciembre de 2026)
//   - Guardar duda. Toma la línea donde estás escribiendo y la deja en Mis dudas, sin quitarle el foco al editor. Si
//     el video informa el minuto, la duda lo lleva y la línea también queda atada a él
//   - Los minutos guardados salen a la derecha de cada línea como botones Ir al minuto 12:34
//   - El botón verde de WhatsApp, que manda todas las dudas pendientes del curso al instructor. Solo sale si el curso
//     tiene seguimiento para este alumno
//   - Una región viva que anuncia Duda guardada. El aviso se quita solo a los pocos segundos, y lo que no se pudo
//     hacer se queda hasta que sigues escribiendo o cambias de línea
//   - La ayuda de las marcas, cerrada, en lugar de la leyenda del editor
// Con el reloj apagado (YouTube sin avisos, demostración o un reproductor que todavía no dice el tiempo) la duda se
// guarda sin minuto
//
// Dos maquetas. En el panel de computadora, rail, el recuadro va arriba con los botones del editor en una columna a
// su derecha, y debajo un renglón con Crear tarjeta, Guardar duda y WhatsApp. Crear tarjeta es el botón del editor,
// que lo pinta en el hueco que se le pasa. En el teléfono, bar, hay una sola fila fija, la barra del editor, con Tarjeta,
// Guardar duda y WhatsApp primero, y debajo un renglón delgado con el estado del apunte o el aviso de la duda. Antes eran
// dos filas y con el teclado abierto no quedaba lugar para leer lo escrito. Las ayudas que no se ven siguen para el lector
// de pantalla, atadas con aria-describedby
//
// Sin internet el apunte se guarda en este dispositivo y así lo dice, para que nadie crea que ya está en su cuenta
//
// El tiempo del video nunca llega aquí como estado. El panel solo se vuelve a pintar cuando el reloj se enciende o se
// apaga, y va memoizado, así el editor no se entera de los timeupdate
import type { Editor } from '@tiptap/core';
import { Bookmark } from 'lucide-react';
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
import { ensureLessonOutline, setMoment, type LessonContext } from '@/data/usecases/lessonStudy';
import { knownNotes, saveLessonNotes } from '@/data/usecases/lessonNotes';
import type { Outline } from '@/data/schemas/outlines';
import { normalizeMoment, type LessonMoment, type MomentMap } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { lineBadge } from '../outlines/lineBadge';
import { useOutlineAutosave, type SaveStatus } from '../outlines/useOutlineAutosave';
import { useLessonClock } from '../video/useLessonClock';
import { useLoaded } from '../store/useLoaded';
import { WhatsAppIcon } from '../support/WhatsAppIcon';
import { addDoubt, cleanDoubtText, pendingDoubts, useDoubts, type DoubtTarget } from './doubts';
import { MarksHelp } from './MarksHelp';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';
import { sendDoubts } from './sendDoubts';
import './lesson.css';

const OutlineEditor = lazy(() =>
  import('../outlines/OutlineEditor').then((module) => ({ default: module.OutlineEditor })),
);

const text = lessonLaneText.notes;

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: t.outlines.editor.saved,
  saving: t.outlines.editor.saving,
  unsaved: t.outlines.editor.unsaved,
  error: t.outlines.editor.saveFailed,
};

/** Dónde va el renglón del estado en el teléfono, bajo los botones de la barra fija. La barra le deja el lugar (lesson.css) */
const NOTE_TOP = '3.125rem';
/** Lo que mide la barra fija del teléfono con ese renglón */
const BAR_HEIGHT = '4.375rem';

/** rail es el panel de computadora, con la columna de botones. bar es el teléfono, con la barra horizontal */
export type LessonNotesLayout = 'rail' | 'bar';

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

/** El texto de una línea del apunte por su id, en cualquier nivel */
function lineText(nodes: Outline['nodes'], nodeId: string): string | null {
  for (const node of nodes) {
    if (node.id === nodeId) return node.text;
    const inside = lineText(node.children, nodeId);
    if (inside !== null) return inside;
  }
  return null;
}

function NotesBody({
  outline,
  userId,
  stickyBase,
  layout,
  target,
  support,
  onReload,
}: {
  onReload: () => void;
  outline: Outline;
  userId: string;
  stickyBase: string;
  layout: LessonNotesLayout;
  target: DoubtTarget;
  support: MySubjectSupport | null;
}) {
  const { repos } = useDataApi();
  const api = useMemo(() => ({ repos }), [repos]);
  const clock = useLessonClock();
  const { available } = clock;
  const seek = useCallback(
    (to: LessonMoment) => {
      clock.seek(to);
    },
    [clock],
  );
  // Las líneas con las que arranca el editor. Después manda él, y recargarlas le quitaría el cursor
  const [initialNodes] = useState(() => [...outline.nodes]);
  // Lo último que dijo el editor, para leer la línea de la duda sin esperar a que se guarde
  const latestNodes = useRef<Outline['nodes']>(outline.nodes);
  const [moments, setMoments] = useState<MomentMap | undefined>(outline.moments);
  const [announcement, setAnnouncement] = useState('');
  // El aviso de que se guardó se quita solo. Los demás esperan a que el alumno siga con sus apuntes
  const [fleeting, setFleeting] = useState(false);
  // Tras guardar una duda, con WhatsApp del instructor, el aviso dice el paso que falta
  const [sendHint, setSendHint] = useState(false);
  // Las dudas del curso que faltan por mandar. El botón verde lleva la cuenta
  const pending = pendingDoubts(useDoubts(userId), target.subjectSlug).length;
  const [busy, setBusy] = useState(false);
  const activeLine = useRef<string | null>(null);
  // Donde el editor pinta Crear tarjeta en computadora, junto a Guardar duda
  const [cardSlot, setCardSlot] = useState<HTMLElement | null>(null);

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

  // Lo que el editor sabe del apunte guardado. Con él se nota si cambió por otro lado
  const known = useRef(knownNotes(outline));
  const [merged, setMerged] = useState(false);
  const { status, schedule, flushThen } = useOutlineAutosave(async (payload) => {
    const saved = await saveLessonNotes(
      api,
      { id: userId },
      outline.id,
      known.current,
      payload.nodes,
    );
    if (saved && known.current.behind) {
      setMoments(saved.moments);
      setMerged(true);
    }
  });

  const onChange = useCallback(
    (nodes: Outline['nodes']) => {
      latestNodes.current = nodes;
      setAnnouncement('');
      schedule({ nodes: [...nodes], title: outline.title });
    },
    [schedule, outline.title],
  );
  const onActiveLine = useCallback((nodeId: string | null) => {
    activeLine.current = nodeId;
    setAnnouncement('');
  }, []);

  const saveDoubt = async () => {
    const nodeId = activeLine.current;
    const written =
      nodeId === null ? '' : cleanDoubtText(lineText(latestNodes.current, nodeId) ?? '');
    if (nodeId === null || written === '') {
      announce(text.doubtNoLine);
      return;
    }
    const now = clock.now();
    const at = now === null ? null : normalizeMoment(now);
    let result: ReturnType<typeof addDoubt>;
    try {
      result = addDoubt(userId, target, written, at);
    } catch {
      result = 'failed';
    }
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
      // Primero se guarda el apunte, porque un minuto solo se queda en una línea que ya está guardada
      await flushThen(async (flushed) => {
        if (!flushed.saved) throw new Error('No se guardó el apunte');
        const before = await repos.outlines.get(outline.id);
        const lineId = known.current.renamed.get(nodeId) ?? nodeId;
        await setMoment(api, { id: userId }, outline.id, lineId, at);
        // El minuto cambia la fecha del apunte. Solo se da por conocida si nadie más lo había cambiado
        if (before && before.updatedAt === known.current.updatedAt) {
          known.current.updatedAt = (await repos.outlines.get(outline.id))?.updatedAt;
        }
      });
      const fresh = await repos.outlines.get(outline.id);
      if (fresh?.moments) setMoments(fresh.moments);
    } catch {
      // La duda no depende del minuto de la línea
    } finally {
      setBusy(false);
    }
    announce(text.doubtSavedAt(momentClock(at)), true, true);
  };

  const lineAside = useCallback(
    (nodeId: string): ReactNode => {
      const moment = moments?.[nodeId];
      if (!moment) return null;
      return <MomentButton moment={moment} canSeek={available} onSeek={seek} />;
    },
    [moments, available, seek],
  );

  const rail = layout === 'rail';
  const online = useOnlineStatus();
  const statusText =
    status === 'saved' && !online ? t.outlines.editor.savedOffline : STATUS_TEXT[status];
  const saveStatus = (
    <p
      role="status"
      className={cn(
        'lesson-notes__status min-w-0',
        status === 'error'
          ? cn('font-medium text-danger', rail ? 'text-sm' : 'text-xs')
          : 'text-xs text-fg-muted',
        // Sobre el recuadro, el aviso de que no se guardó lleva fondo para leerse encima del texto
        rail && status === 'error' ? 'rounded-md bg-surface px-2 py-1' : null,
      )}
    >
      {statusText}
    </p>
  );
  // Región viva de la duda guardada. Siempre está en la página, así el lector de pantalla la anuncia. En el panel de
  // computadora sale encima del renglón de botones, sobre el final del recuadro y sin tapar la columna de botones, y
  // vacía no ocupa lugar
  const feedback = (
    <p
      aria-live="polite"
      className={cn(
        'lesson-notes__feedback text-sm font-medium text-fg',
        rail
          ? 'absolute right-[3.25rem] bottom-[calc(100%+0.5rem)] left-0 z-10 rounded-md border border-line-strong bg-surface px-3 py-2 shadow-card empty:border-0 empty:p-0 empty:shadow-none'
          : 'min-w-0 text-xs empty:hidden',
      )}
    >
      {announcement}
      {announcement !== '' && sendHint ? (
        <span>. {support ? text.doubtSendHint : text.doubtKeptHint}</span>
      ) : null}
    </p>
  );
  // No se desactiva sin línea ni sin reloj. Al pulsarlo dice qué falta, o guarda la duda sin minuto
  const doubtButton = (
    <Button
      type="button"
      // En el teléfono va junto a Tarjeta y las dos pesan lo mismo. Lo principal ahí es escribir
      variant={rail ? 'primary' : 'secondary'}
      disabled={busy}
      aria-describedby={HINT_ID}
      className={rail ? 'min-w-0 flex-1 px-3' : 'shrink-0 px-3 max-sm:gap-1.5 max-sm:text-sm'}
      // Sin mousedown el botón le quita el foco al editor y la línea donde escribías deja de ser la activa
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        void saveDoubt();
      }}
    >
      <Bookmark aria-hidden />
      {text.saveDoubt}
    </Button>
  );
  const whatsapp = support ? (
    <button
      type="button"
      aria-label={text.sendDoubts}
      title={text.sendDoubts}
      className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-success bg-surface text-success transition-colors hover:bg-success-soft"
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
  return (
    // En computadora los apuntes llenan el panel, y los botones con la ayuda quedan al pie (lesson.css)
    <div className={cn('lesson-notes flex flex-col gap-2', rail ? 'flex-1' : 'lesson-notes--bar')}>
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
      {/* Las ayudas no se ven. Las lee el lector de pantalla al llegar al botón y al recuadro */}
      <p id={HINT_ID} className="sr-only">
        {text.saveDoubtHint}
      </p>
      <p id={ESCAPE_HINT_ID} className="sr-only">
        {t.outlines.editor.escapeHint}
      </p>
      {/* En computadora la rejilla lleva solo el recuadro y la columna de botones, así la columna, que va fija, no
          baja más allá del recuadro. En el teléfono este envoltorio no pinta nada. Va siempre, para que el editor no
          se vuelva a montar al girar la pantalla */}
      <div className={rail ? 'lesson-notes--rail' : 'contents'}>
        <div className="lesson-notes__editor">
          {/* El estado del apunte va bajo los botones, fijo con ellos. Mientras hay un aviso de la duda le cede su lugar. No
              ocupa alto propio, lo aparta la barra, y un aviso de dos renglones cae sobre la orilla del recuadro */}
          {rail ? null : (
            <div className="pointer-events-none sticky z-20 h-0" style={{ top: stickyBase }}>
              <div
                className="lesson-notes__note absolute inset-x-0 min-h-5 bg-canvas"
                style={{ top: NOTE_TOP }}
              >
                {feedback}
                {announcement === '' ? saveStatus : null}
              </div>
            </div>
          )}
          <Suspense fallback={<LoadingState label={text.loading} />}>
            <OutlineEditor
              nodes={initialNodes}
              onChange={onChange}
              badgeOf={lineBadge}
              stickyTop={stickyBase}
              onActiveLine={onActiveLine}
              lineAside={lineAside}
              onReady={describeEditor}
              {...(rail
                ? { cardSlot, cardText: text.createCard }
                : {
                    toolbarExtra: (
                      <>
                        {doubtButton}
                        {whatsapp}
                      </>
                    ),
                  })}
            />
          </Suspense>
        </div>
        {rail ? saveStatus : null}
      </div>
      {rail ? (
        <div className="lesson-notes__actions relative flex items-center gap-2">
          <div ref={setCardSlot} className="flex min-w-0 flex-1 empty:hidden" />
          {doubtButton}
          {whatsapp}
          {feedback}
        </div>
      ) : null}
      <MarksHelp {...(rail ? {} : { scrollMargin: `calc(${stickyBase} + ${BAR_HEIGHT})` })} />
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
}) {
  const { repos } = useDataApi();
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
      onReload={retry}
    />
  );
});
