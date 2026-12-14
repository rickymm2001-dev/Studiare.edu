// Apuntes de la clase. Es el mismo editor de esquema de Apuntes, con su carga diferida para que TipTap solo baje
// cuando el alumno abre esta pestaña, y el apunte vive en Estudio como cualquier otro. Agrega tres cosas
//   - Guardar minuto. Ata la línea donde estás escribiendo al minuto del video, sin quitarle el foco al editor
//   - Los minutos guardados salen a la derecha de cada línea como botones Ir al minuto 12:34
//   - Una región viva que anuncia Minuto guardado. El aviso se quita solo a los pocos segundos, y lo que no se
//     pudo hacer se queda hasta que sigues escribiendo o cambias de línea
// Con el reloj apagado (YouTube, demostración o un reproductor que todavía no avisa el tiempo) Guardar minuto no
// guarda nada y al pulsarlo explica por qué, y los apuntes se guardan igual
//
// Dos maquetas (rediseño de Ricardo, lámina 48). En el panel de computadora, rail, Guardar minuto y Tarjeta van en
// un renglón, el recuadro debajo y los botones del editor en una columna a su derecha, acomodados con lesson.css
// sin tocar el editor. En el teléfono, bar, la barra del editor sigue horizontal y fija bajo el video. Las ayudas
// que ya no se ven siguen para el lector de pantalla, atadas con aria-describedby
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
import { useDataApi } from '@/data/context';
import { ensureLessonOutline, setMoment, type LessonContext } from '@/data/usecases/lessonStudy';
import { saveOutline } from '@/data/usecases/outlines';
import type { Outline } from '@/data/schemas/outlines';
import { type LessonMoment, type MomentMap } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { lineBadge } from '../outlines/lineBadge';
import { useOutlineAutosave, type SaveStatus } from '../outlines/useOutlineAutosave';
import { useLessonClock } from '../video/useLessonClock';
import { useLoaded } from '../store/useLoaded';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';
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

/** Alto de la fila fija de Guardar minuto en el teléfono. El editor deja su barra pegada justo debajo */
const ROW_HEIGHT = '3.5rem';

/** rail es el panel de computadora, con la columna de botones. bar es el teléfono, con la barra horizontal */
export type LessonNotesLayout = 'rail' | 'bar';

/** Cuánto se queda a la vista el aviso de Minuto guardado */
const SAVED_NOTICE_MS = 8000;

const HINT_ID = 'clase-minuto-ayuda';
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
}: {
  outline: Outline;
  userId: string;
  stickyBase: string;
  layout: LessonNotesLayout;
}) {
  const { repos } = useDataApi();
  const api = useMemo(() => ({ repos }), [repos]);
  const clock = useLessonClock();
  const { available } = clock;
  const seek = useCallback(
    (target: LessonMoment) => {
      clock.seek(target);
    },
    [clock],
  );
  // Las líneas con las que arranca el editor. Después manda él, y recargarlas le quitaría el cursor
  const [initialNodes] = useState(() => [...outline.nodes]);
  const [moments, setMoments] = useState<MomentMap | undefined>(outline.moments);
  const [announcement, setAnnouncement] = useState('');
  // El aviso de que se guardó se quita solo. Los demás esperan a que el alumno siga con sus apuntes
  const [fleeting, setFleeting] = useState(false);
  const [busy, setBusy] = useState(false);
  const activeLine = useRef<string | null>(null);

  useEffect(() => {
    if (!fleeting || announcement === '') return;
    const timer = window.setTimeout(() => {
      setAnnouncement('');
    }, SAVED_NOTICE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [fleeting, announcement]);
  const announce = useCallback((message: string, passing = false) => {
    setFleeting(passing);
    setAnnouncement(message);
  }, []);

  const { status, schedule, flushThen } = useOutlineAutosave(async (payload) => {
    await saveOutline(
      api,
      { id: userId },
      {
        outlineId: outline.id,
        title: payload.title,
        nodes: payload.nodes,
      },
    );
  });

  const onChange = useCallback(
    (nodes: Outline['nodes']) => {
      setAnnouncement('');
      schedule({ nodes: [...nodes], title: outline.title });
    },
    [schedule, outline.title],
  );
  const onActiveLine = useCallback((nodeId: string | null) => {
    activeLine.current = nodeId;
    setAnnouncement('');
  }, []);

  const saveMoment = async () => {
    const at = clock.now();
    const nodeId = activeLine.current;
    if (at === null) {
      announce(text.momentUnavailable);
      return;
    }
    if (nodeId === null) {
      announce(text.momentNoLine);
      return;
    }
    setBusy(true);
    try {
      // Primero se guarda el apunte, porque un minuto solo se queda en una línea que ya está guardada
      await flushThen(async (flushed) => {
        if (!flushed.saved) throw new Error('No se guardó el apunte');
        await setMoment(api, { id: userId }, outline.id, nodeId, at);
      });
      const fresh = await repos.outlines.get(outline.id);
      const saved = fresh?.moments?.[nodeId];
      if (!saved) {
        // Una línea vacía no se guarda y su minuto tampoco
        announce(text.momentNoLine);
        return;
      }
      setMoments(fresh.moments);
      announce(text.momentSaved(momentClock(saved)), true);
    } catch {
      announce(text.momentFailed);
    } finally {
      setBusy(false);
    }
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
  const hint = available ? text.saveMomentHint : text.momentUnavailable;
  const saveStatus = (
    <p
      role="status"
      className={cn(
        'lesson-notes__status min-w-0',
        status === 'error'
          ? 'text-sm font-medium text-danger'
          : rail
            ? 'text-xs text-fg-muted'
            : 'truncate text-sm text-fg-muted',
        // Sobre el recuadro, el aviso de que no se guardó lleva fondo para leerse encima del texto
        rail && status === 'error' ? 'rounded-md bg-surface px-2 py-1' : null,
      )}
    >
      {STATUS_TEXT[status]}
    </p>
  );
  // Región viva del minuto guardado. Siempre está en la página, así el lector de pantalla la anuncia. En el panel
  // de computadora sale sobre el principio del recuadro, pegada a Guardar minuto, y vacía no ocupa lugar
  const feedback = (
    <p
      aria-live="polite"
      className={cn(
        'lesson-notes__feedback text-sm font-medium text-fg',
        rail
          ? 'absolute inset-x-0 top-[calc(100%-0.5rem)] rounded-md border border-line-strong bg-surface px-3 py-2 shadow-card empty:border-0 empty:p-0 empty:shadow-none'
          : 'min-h-5',
      )}
    >
      {announcement}
    </p>
  );
  return (
    <div className={cn('lesson-notes', rail ? 'lesson-notes--rail' : 'flex flex-col gap-2')}>
      <div
        className={cn(
          'lesson-notes__top',
          rail ? 'relative' : 'sticky z-20 flex items-center gap-3 bg-surface',
        )}
        style={rail ? { top: stickyBase } : { top: stickyBase, height: ROW_HEIGHT }}
      >
        {/* No se desactiva con el reloj apagado. Al pulsarlo explica por qué no hay minuto que guardar */}
        <Button
          type="button"
          disabled={busy}
          aria-describedby={HINT_ID}
          onClick={() => {
            void saveMoment();
          }}
        >
          <Bookmark aria-hidden />
          {text.saveMoment}
        </Button>
        {rail ? feedback : saveStatus}
      </div>
      {rail ? saveStatus : null}
      {/* Las ayudas ya no se ven (lámina 48). Las lee el lector de pantalla al llegar al botón y al recuadro */}
      <p id={HINT_ID} className="sr-only">
        {hint}
      </p>
      <p id={ESCAPE_HINT_ID} className="sr-only">
        {t.outlines.editor.escapeHint}
      </p>
      {rail ? null : feedback}
      <div className="lesson-notes__editor">
        <Suspense fallback={<LoadingState label={text.loading} />}>
          <OutlineEditor
            nodes={initialNodes}
            onChange={onChange}
            badgeOf={lineBadge}
            stickyTop={rail ? stickyBase : `calc(${stickyBase} + ${ROW_HEIGHT})`}
            onActiveLine={onActiveLine}
            lineAside={lineAside}
            onReady={describeEditor}
          />
        </Suspense>
      </div>
    </div>
  );
}

export const LessonNotesPanel = memo(function LessonNotesPanel({
  userId,
  context,
  stickyBase,
  layout = 'bar',
}: {
  userId: string;
  /** Debe ser estable entre pinturas, si no el apunte se abre otra vez */
  context: LessonContext;
  /** Dónde queda pegada la fila fija, un valor de CSS. El borde de arriba del panel, o debajo del video en el teléfono */
  stickyBase: string;
  layout?: LessonNotesLayout;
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
    <NotesBody outline={state.value} userId={userId} stickyBase={stickyBase} layout={layout} />
  );
});
