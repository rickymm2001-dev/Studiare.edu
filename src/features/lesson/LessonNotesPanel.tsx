// Apuntes de la clase. Es el mismo editor de esquema de Apuntes, con su carga diferida para que TipTap solo baje
// cuando el alumno abre esta pestaña, y el apunte vive en Estudio como cualquier otro. Agrega tres cosas
//   - Guardar minuto. Ata la línea donde estás escribiendo al minuto del video, sin quitarle el foco al editor
//   - Los minutos guardados salen a la derecha de cada línea como botones Ir al minuto 12:34
//   - Una región viva que anuncia Minuto guardado
// Con el reloj apagado (YouTube, demostración o un reproductor que no avisa el tiempo) Guardar minuto se desactiva y
// explica por qué, y los apuntes se guardan igual
//
// El tiempo del video nunca llega aquí como estado. El panel solo se vuelve a pintar cuando el reloj se enciende o se
// apaga, y va memoizado, así el editor no se entera de los timeupdate
import { Bookmark } from 'lucide-react';
import { lazy, memo, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDataApi } from '@/data/context';
import {
  ensureLessonOutline,
  setMoment,
  type LessonContext,
} from '@/data/usecases/lessonStudy';
import { saveOutline } from '@/data/usecases/outlines';
import type { Outline } from '@/data/schemas/outlines';
import { type LessonMoment, type MomentMap } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { Button } from '@/ui/components/button';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { lineBadge } from '../outlines/lineBadge';
import { useOutlineAutosave, type SaveStatus } from '../outlines/useOutlineAutosave';
import { useLessonClock } from '../video/useLessonClock';
import { useLoaded } from '../store/useLoaded';
import { MomentButton } from './MomentButton';
import { momentClock } from './momentLabel';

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

/** Alto de la fila fija de Guardar minuto. El editor deja su barra pegada justo debajo */
const ROW_HEIGHT = '3.5rem';

function NotesBody({
  outline,
  userId,
  stickyBase,
}: {
  outline: Outline;
  userId: string;
  stickyBase: string;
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
  const [busy, setBusy] = useState(false);
  const activeLine = useRef<string | null>(null);

  const { status, schedule, flushThen } = useOutlineAutosave(async (payload) => {
    await saveOutline(api, { id: userId }, {
      outlineId: outline.id,
      title: payload.title,
      nodes: payload.nodes,
    });
  });

  const onChange = useCallback(
    (nodes: Outline['nodes']) => {
      schedule({ nodes: [...nodes], title: outline.title });
    },
    [schedule, outline.title],
  );
  const onActiveLine = useCallback((nodeId: string | null) => {
    activeLine.current = nodeId;
  }, []);

  const saveMoment = async () => {
    const at = clock.now();
    const nodeId = activeLine.current;
    if (at === null) {
      setAnnouncement(text.momentUnavailable);
      return;
    }
    if (nodeId === null) {
      setAnnouncement(text.momentNoLine);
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
        setAnnouncement(text.momentNoLine);
        return;
      }
      setMoments(fresh.moments);
      setAnnouncement(text.momentSaved(momentClock(saved)));
    } catch {
      setAnnouncement(text.momentFailed);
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

  const hintId = 'clase-minuto-ayuda';
  const hint = available ? text.saveMomentHint : text.momentUnavailable;
  return (
    <div className="flex flex-col gap-2">
      <div
        className="sticky z-20 flex items-center gap-3 bg-surface"
        style={{ top: stickyBase, height: ROW_HEIGHT }}
      >
        <Button
          type="button"
          variant="secondary"
          disabled={!available || busy}
          aria-describedby={hintId}
          onClick={() => {
            void saveMoment();
          }}
        >
          <Bookmark aria-hidden />
          {text.saveMoment}
        </Button>
        <p
          role="status"
          className={
            status === 'error'
              ? 'min-w-0 text-sm font-medium text-danger'
              : 'min-w-0 truncate text-sm text-fg-muted'
          }
        >
          {STATUS_TEXT[status]}
        </p>
      </div>
      <p id={hintId} className="text-sm text-fg-muted">
        {hint}
      </p>
      {/* Región viva del minuto guardado. Siempre está en la página, así el lector de pantalla la anuncia */}
      <p aria-live="polite" className="min-h-5 text-sm font-medium text-fg">
        {announcement}
      </p>
      <Suspense fallback={<LoadingState label={text.loading} />}>
        <OutlineEditor
          nodes={initialNodes}
          onChange={onChange}
          badgeOf={lineBadge}
          stickyTop={`calc(${stickyBase} + ${ROW_HEIGHT})`}
          onActiveLine={onActiveLine}
          lineAside={lineAside}
        />
      </Suspense>
    </div>
  );
}

export const LessonNotesPanel = memo(function LessonNotesPanel({
  userId,
  context,
  stickyBase,
}: {
  userId: string;
  /** Debe ser estable entre pinturas, si no el apunte se abre otra vez */
  context: LessonContext;
  /** Dónde queda pegada la fila fija, un valor de CSS. Cero arriba del panel, o debajo del video en el teléfono */
  stickyBase: string;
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
  return <NotesBody outline={state.value} userId={userId} stickyBase={stickyBase} />;
});
