// /simulador/:blockId. Armar el simulador de un curso (bloque), contestarlo con reloj y ver el resultado del intento.
// Abre con my_partial_exams, que trae cuántas preguntas hay, el tiempo por pregunta, un intento abierto si lo hay y el
// historial corto. Con la bandera partialExam apagada lleva a Estudio y no pide nada a la nube
import { useCallback, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import type {
  ExamFailure as Reason,
  ExamOverview,
  ExamResult,
  StartedExam,
} from '@/data/catalog/partialExam';
import { countOptions, formatExamClock, totalSeconds } from '@/engines/partialExam';
import { longDate } from '@/features/billing/planState';
import { useLoaded } from '@/features/store/useLoaded';
import type { UseToolsAccessOptions } from '@/features/shared/useToolsAccess';
import { examLaneText } from '@/i18n/lanes/exam';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { RadioCards } from '@/ui/components/radio-cards';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { ExamFailure } from './ExamFailure';
import { ExamPlayer } from './ExamPlayer';
import { ExamResultView } from './ExamResultView';
import {
  defaultLoadExamOverview,
  defaultStartExam,
  defaultSubmitExam,
  type LoadExamOverviewFn,
  type StartExamFn,
  type SubmitExamFn,
} from './loaders';
import { examIndexPath } from './paths';

const text = examLaneText;

export interface ExamScreenProps {
  blockId?: string;
  enabled?: () => boolean;
  loadOverview?: LoadExamOverviewFn;
  startExam?: StartExamFn;
  submitExam?: SubmitExamFn;
  /** Cambian solo en pruebas */
  now?: () => number;
  storage?: Storage | null;
  toolsOptions?: UseToolsAccessOptions;
}

export function ExamScreen({ enabled = () => isFeatureEnabled('partialExam'), ...rest }: ExamScreenProps) {
  const params = useParams();
  if (!enabled()) return <Navigate to={screenPath('review')} replace />;
  const blockId = rest.blockId ?? params.blockId ?? '';
  // La clave reinicia todo al cambiar de curso
  return <ExamBody key={blockId} {...rest} blockId={blockId} />;
}

type Phase =
  | { kind: 'setup' }
  | { kind: 'playing'; exam: StartedExam }
  | { kind: 'result'; result: ExamResult; block: ExamOverview['block'] }
  | { kind: 'fatal'; reason: Reason };

function ExamBody({
  blockId,
  loadOverview = defaultLoadExamOverview,
  startExam = defaultStartExam,
  submitExam = defaultSubmitExam,
  now,
  storage,
  toolsOptions,
}: Omit<ExamScreenProps, 'enabled'> & { blockId: string }) {
  const load = useCallback(() => loadOverview(blockId), [loadOverview, blockId]);
  const { state, retry } = useLoaded(load);
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' });

  if (phase.kind === 'fatal') {
    return (
      <ExamFailure
        reason={phase.reason}
        onRetry={() => {
          setPhase({ kind: 'setup' });
          retry();
        }}
      />
    );
  }
  if (phase.kind === 'playing') {
    const { exam } = phase;
    return (
      <>
        <ScreenHeader title={exam.block.title} kicker={text.index.title} />
        <ExamPlayer
          key={exam.attemptId}
          exam={exam}
          submit={submitExam}
          onDone={(result) => {
            setPhase({ kind: 'result', result, block: exam.block });
          }}
          onFatal={(reason) => {
            setPhase({ kind: 'fatal', reason });
          }}
          {...(now ? { now } : {})}
          {...(storage !== undefined ? { storage } : {})}
        />
      </>
    );
  }
  if (phase.kind === 'result') {
    return (
      <>
        <ScreenHeader title={phase.block.title} kicker={text.index.title} />
        <ExamResultView
          result={phase.result}
          block={phase.block}
          onAgain={() => {
            setPhase({ kind: 'setup' });
            retry();
          }}
          {...(toolsOptions ? { toolsOptions } : {})}
        />
      </>
    );
  }

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={text.index.title} />
        <LoadingState label={text.setup.loading} />
      </>
    );
  }
  if (state.status === 'error') return <ExamFailure reason="failed" onRetry={retry} />;
  const reply = state.value;
  if (!reply.ok) return <ExamFailure reason={reply.reason} onRetry={retry} />;
  return (
    <Setup
      overview={reply.overview}
      startExam={startExam}
      onStarted={(exam) => {
        setPhase({ kind: 'playing', exam });
      }}
      onFatal={(reason) => {
        setPhase({ kind: 'fatal', reason });
      }}
    />
  );
}

function Setup({
  overview,
  startExam,
  onStarted,
  onFatal,
}: {
  overview: ExamOverview;
  startExam: StartExamFn;
  onStarted: (exam: StartedExam) => void;
  onFatal: (reason: Reason) => void;
}) {
  const options = countOptions(overview.available, overview.maxQuestions);
  const [choice, setChoice] = useState<string>(() => String(options[0]?.count ?? 0));
  const [starting, setStarting] = useState(false);
  const [blocked, setBlocked] = useState<'no_questions' | 'rate_limited' | null>(null);
  const chosen = options.find((option) => String(option.count) === choice) ?? options[0];
  const header = (
    <ScreenHeader
      title={overview.block.title}
      kicker={text.index.title}
      description={overview.block.subjectTitle}
    />
  );

  const begin = (count: number | null) => {
    setStarting(true);
    startExam(overview.block.id, count).then(
      (reply) => {
        setStarting(false);
        if (reply.ok) {
          onStarted(reply.exam);
          return;
        }
        if (reply.reason === 'no_questions' || reply.reason === 'rate_limited') {
          setBlocked(reply.reason);
          return;
        }
        onFatal(reply.reason);
      },
      () => {
        setStarting(false);
        onFatal('failed');
      },
    );
  };

  if (options.length === 0 || blocked === 'no_questions') {
    return (
      <>
        {header}
        <EmptyState
          title={text.setup.noQuestionsTitle}
          description={text.setup.noQuestionsBody}
          action={
            <Button asChild variant="secondary">
              <Link to={examIndexPath}>{text.result.backToList}</Link>
            </Button>
          }
        />
        <History overview={overview} />
      </>
    );
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        {blocked === 'rate_limited' ? (
          <div role="status">
            <EmptyState title={text.setup.rateLimitedTitle} description={text.setup.rateLimitedBody} />
          </div>
        ) : null}
        {overview.open ? (
          <Card lift={false} tone="cream" className="flex flex-col gap-3">
            <p className="font-semibold text-fg">
              {text.setup.openAttempt(
                overview.open.questionCount,
                formatExamClock(overview.open.secondsLeft),
              )}
            </p>
            <Button
              className="self-start"
              disabled={starting}
              onClick={() => {
                begin(null);
              }}
            >
              {starting ? text.setup.starting : text.setup.resume}
            </Button>
          </Card>
        ) : (
          <Card lift={false} className="flex flex-col gap-4">
            <RadioCards
              legend={text.setup.countLegend}
              value={choice}
              layout="row"
              onValueChange={setChoice}
              options={options.map((option) => ({
                value: String(option.count),
                label: option.all ? text.setup.countAll(option.count) : text.setup.countOption(option.count),
                ...(option.all ? { description: text.setup.countAllHint } : {}),
              }))}
            />
            <div className="flex flex-col gap-1 text-fg-muted">
              <p>{text.setup.timeRule(overview.secondsPerQuestion)}</p>
              {chosen ? (
                <p className="font-semibold text-fg">
                  {text.setup.totalTime(
                    formatExamClock(totalSeconds(chosen.count, overview.secondsPerQuestion)),
                  )}
                </p>
              ) : null}
              <p>{text.setup.noFeedback}</p>
            </div>
            <Button
              className="self-start"
              disabled={starting || blocked === 'rate_limited' || !chosen}
              onClick={() => {
                if (chosen) begin(chosen.all ? null : chosen.count);
              }}
            >
              {starting ? text.setup.starting : text.setup.start}
            </Button>
          </Card>
        )}
        <History overview={overview} />
      </div>
    </>
  );
}

function History({ overview }: { overview: ExamOverview }) {
  return (
    <section aria-labelledby="simulador-historial" className="flex flex-col gap-3">
      <h2 id="simulador-historial" className="text-xl font-bold text-heading">
        {text.history.title}
      </h2>
      {overview.history.length === 0 ? (
        <p className="text-fg-muted">{text.history.empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {overview.history.map((item) => (
            <li
              key={item.attemptId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-3"
            >
              <span className="flex flex-col">
                <span className="font-semibold text-fg">
                  {text.history.row(item.correctCount, item.gradedCount)}
                </span>
                <span className="text-sm text-fg-muted">
                  {longDate(item.submittedAt)} · {text.history.questions(item.questionCount)}
                </span>
              </span>
              <Badge variant={item.status === 'expired' ? 'warning' : 'neutral'}>
                {item.status === 'expired' ? text.history.expired : text.history.submitted}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
