// Las fallas del cuestionario de una clase se vuelven tarjetas de esa clase (Clase como centro). Se monta solo
// cuando el cuestionario se abrió desde una clase y hay resultado calificado. Corre una sola vez por intento y
// los IDs fijos de queueQuizMistakes hacen que repetir o reintentar no duplique nada. Respeta el ajuste
// errorsToReview y exige las herramientas abiertas. Sin eso no crea nada ni avisa. Avisa con role="status" y
// deja deshacer, que borra con marca y conserva el historial de repaso
import { Layers } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { useSession, type SessionState } from '@/app/session';
import type { QuizQuestion, QuizResult } from '@/data/catalog/quizzes';
import { useDataApi } from '@/data/context';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import {
  lessonStudyIds,
  queueQuizMistakes,
  undoQuizMistakes,
  type LessonContext,
} from '@/data/usecases/lessonStudy';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { reviewPresetState } from '../review/reviewPreset';
import { useToolsAccess, type UseToolsAccessOptions } from '../shared/useToolsAccess';
import { mistakesOf } from './quizMistakes';

const text = lessonStudyLaneText.quizMistakes;

type Ready = Extract<SessionState, { status: 'ready' }>;

export interface QuizMistakeCardsProps {
  context: LessonContext;
  quiz: { id: string; title: string };
  questions: readonly QuizQuestion[];
  result: QuizResult;
  /** Cambia solo en pruebas */
  toolsOptions?: UseToolsAccessOptions;
}

export function QuizMistakeCards(props: QuizMistakeCardsProps) {
  const session = useSession();
  if (session.status !== 'ready') return null;
  return <Queued {...props} session={session} />;
}

function Queued({
  context,
  quiz,
  questions,
  result,
  toolsOptions,
  session,
}: QuizMistakeCardsProps & { session: Ready }) {
  const api = useDataApi();
  const titleId = useId();
  const access = useToolsAccess(session.user.id, toolsOptions);
  const [created, setCreated] = useState<string[]>([]);
  // El enunciado de la primera falla, para mostrar cómo quedó. Solo si todas las fallas crearon su tarjeta, porque si
  // alguna ya existía no se sabe cuál es la nueva
  const [preview, setPreview] = useState<string | null>(null);
  const [lessonDeckId, setLessonDeckId] = useState<string | null>(null);
  const [undo, setUndo] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  // El intento que ya se mandó a las tarjetas. Un resultado se procesa una sola vez
  const sentFor = useRef<string | null>(null);
  const latest = useRef({ api, questions, quiz, context, user: session.user });
  useEffect(() => {
    latest.current = { api, questions, quiz, context, user: session.user };
  });

  const enabled = access.open === true && session.settings.errorsToReview;
  const attemptId = result.attemptId;
  useEffect(() => {
    if (!enabled || sentFor.current === attemptId) return;
    sentFor.current = attemptId;
    const run = latest.current;
    const mistakes = mistakesOf(run.questions, result);
    if (mistakes.length === 0) return;
    void (async () => {
      try {
        const queued = await queueQuizMistakes(run.api, run.user, run.context, run.quiz, mistakes);
        if (queued.created.length === 0) return;
        const ownerKey = await errorOwnerKey(run.api, run.user.id);
        setLessonDeckId(lessonStudyIds(ownerKey, run.context).lessonDeckId);
        const first = mistakes[0];
        setPreview(first && queued.created.length === mistakes.length ? first.prompt : null);
        setCreated(queued.created);
      } catch {
        // No se pudo guardar. El resultado sigue completo y el alumno puede reintentar el cuestionario
      }
    })();
  }, [enabled, attemptId, result]);

  const undoAll = () => {
    setUndo('working');
    undoQuizMistakes(api, session.user, created).then(
      () => {
        setUndo('done');
      },
      () => {
        setUndo('failed');
      },
    );
  };

  // La región existe antes que el aviso, así el lector de pantalla lo anuncia cuando aparece
  return (
    <div role="status">
      {enabled && created.length > 0 ? (
        <Card
          className="flex flex-col gap-4"
          {...(undo === 'done' ? {} : { 'aria-labelledby': titleId })}
        >
          {undo === 'done' ? (
            <p className="m-0 text-base font-semibold text-fg">{text.undone}</p>
          ) : (
            <>
              <h2 id={titleId} className="m-0 text-lg font-bold text-heading">
                {text.notice(created.length)}
              </h2>
              {preview !== null ? (
                // Así se ve una de las tarjetas por delante. Con más de una asoma otra por debajo
                <div>
                  <div className="flex flex-col gap-1 rounded-md bg-primary-soft px-4 py-3">
                    <p className="m-0 text-sm font-semibold text-primary-ink">
                      {context.lessonTitle}
                    </p>
                    <p className="m-0 line-clamp-4 text-base font-semibold break-words text-heading">
                      {preview}
                    </p>
                  </div>
                  {created.length > 1 ? (
                    <div
                      aria-hidden
                      className="mx-3 mt-0.5 h-2 rounded-b-md bg-primary-soft-hover"
                    />
                  ) : null}
                </div>
              ) : null}
              {undo === 'failed' ? (
                <p className="m-0 text-sm text-danger">{text.undoFailed}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {lessonDeckId ? (
                  <Button asChild variant="tint">
                    <Link
                      to={screenPath('review')}
                      state={reviewPresetState({ mode: 'today', unitId: lessonDeckId })}
                    >
                      <Layers aria-hidden />
                      {text.review}
                    </Link>
                  </Button>
                ) : null}
                <Button variant="ghost" disabled={undo === 'working'} onClick={undoAll}>
                  {undo === 'working' ? text.undoing : text.undo}
                </Button>
              </div>
            </>
          )}
        </Card>
      ) : null}
    </div>
  );
}
