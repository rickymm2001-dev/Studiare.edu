// Las fallas del simulador se vuelven tarjetas, cada una en el mazo de su clase (Clase como centro). A diferencia del
// cuestionario de una clase, aquí el alumno lo pide con un botón, porque un simulador puede tocar muchas clases. Reusa
// queueQuizMistakes y undoQuizMistakes, con los mismos ids fijos, así nada se duplica. Respeta el ajuste errorsToReview
// y exige las herramientas abiertas. Avisa con role="status" y deja deshacer
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { useSession, type SessionState } from '@/app/session';
import type { ExamResult } from '@/data/catalog/partialExam';
import { useDataApi } from '@/data/context';
import { queueQuizMistakes, undoQuizMistakes } from '@/data/usecases/lessonStudy';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { useToolsAccess, type UseToolsAccessOptions } from '../shared/useToolsAccess';
import { countMistakes, mistakesByLesson } from './examMistakes';

const text = examLaneText.mistakes;

type Ready = Extract<SessionState, { status: 'ready' }>;

export interface ExamMistakeCardsProps {
  result: ExamResult;
  block: { id: string; title: string; subjectTitle: string };
  /** Cambia solo en pruebas */
  toolsOptions?: UseToolsAccessOptions;
}

export function ExamMistakeCards(props: ExamMistakeCardsProps) {
  const session = useSession();
  const groups = mistakesByLesson(props.result, props.block);
  const total = countMistakes(groups);
  if (session.status !== 'ready' || total === 0) return null;
  return <Sender {...props} session={session} groups={groups} total={total} />;
}

type Step = 'idle' | 'sending' | 'sent' | 'failed' | 'undoing' | 'undone' | 'undoFailed';

function Sender({
  result,
  block,
  toolsOptions,
  session,
  groups,
  total,
}: ExamMistakeCardsProps & {
  session: Ready;
  groups: ReturnType<typeof mistakesByLesson>;
  total: number;
}) {
  const api = useDataApi();
  const titleId = useId();
  const access = useToolsAccess(session.user.id, toolsOptions);
  const [step, setStep] = useState<Step>('idle');
  const [created, setCreated] = useState<string[]>([]);

  const send = () => {
    setStep('sending');
    void (async () => {
      try {
        const quiz = { id: result.attemptId, title: text.sourceTitle(block.title) };
        const made: string[] = [];
        for (const group of groups) {
          const queued = await queueQuizMistakes(
            api,
            session.user,
            group.context,
            quiz,
            group.mistakes,
          );
          made.push(...queued.created);
        }
        setCreated(made);
        setStep('sent');
      } catch {
        setStep('failed');
      }
    })();
  };

  const undo = () => {
    setStep('undoing');
    undoQuizMistakes(api, session.user, created).then(
      () => {
        setStep('undone');
      },
      () => {
        setStep('undoFailed');
      },
    );
  };

  const off = !session.settings.errorsToReview;
  const closed = access.open === false;
  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="m-0 text-lg font-bold text-heading">
        {text.title}
      </h2>
      <p className="m-0 text-base text-fg-muted">{text.body(total)}</p>
      <div role="status" className="flex flex-col gap-2">
        {off ? <p className="text-sm text-fg-muted">{text.off}</p> : null}
        {!off && closed ? <p className="text-sm text-fg-muted">{text.closed}</p> : null}
        {step === 'sent' || step === 'undoing' || step === 'undoFailed' ? (
          <p className="text-sm font-semibold text-fg">
            {created.length > 0 ? text.sent(created.length) : text.nothingNew}
          </p>
        ) : null}
        {step === 'failed' ? <p className="text-sm text-danger">{text.failed}</p> : null}
        {step === 'undone' ? <p className="text-sm font-semibold text-fg">{text.undone}</p> : null}
        {step === 'undoFailed' ? <p className="text-sm text-danger">{text.undoFailed}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {step === 'idle' || step === 'sending' || step === 'failed' ? (
          <Button
            variant="tint"
            className="self-start"
            disabled={off || access.open !== true || step === 'sending'}
            onClick={send}
          >
            {step === 'sending' ? text.sending : text.send}
          </Button>
        ) : null}
        {(step === 'sent' || step === 'undoing' || step === 'undoFailed') && created.length > 0 ? (
          <Button variant="ghost" disabled={step === 'undoing'} onClick={undo}>
            {step === 'undoing' ? text.undoing : text.undo}
          </Button>
        ) : null}
        {step === 'sent' && created.length > 0 ? (
          <Button asChild variant="tint">
            <Link to={screenPath('review')}>{text.review}</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
