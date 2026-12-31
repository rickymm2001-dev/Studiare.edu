// Mis calificaciones de un curso, la ruta /calificaciones/:blockId. Los cuestionarios del curso con cuántos intentos
// llevas, tu mejor y tu último resultado y cada intento con su fecha. Todo sale de my_quiz_grades, que lee los intentos
// que guarda el servidor y nunca trae respuestas. Un cuestionario que ya no puedes abrir conserva sus calificaciones,
// sin el botón de contestar. Mientras la base no tenga la función, la pantalla lo dice y no se rompe
import { ChevronDown, Flag, ListChecks } from 'lucide-react';
import { useCallback, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import type { QuizGradeItem, QuizGrades, QuizGradesFailure } from '@/data/catalog/quizzes';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { LoadFailed } from '@/features/store/parts';
import { lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultLoadQuizGrades, type LoadQuizGradesFn } from './loaders';
import { lessonContextState } from './lessonContext';
import { quizPath } from './paths';
import { QuizAttemptList } from './QuizAttemptList';
import { dayDate, limitMinutes, roundScore } from './quizHistory';

const text = contentLaneText.quiz;
const grades = text.grades;

export interface QuizGradesScreenProps {
  blockId?: string;
  loadGrades?: LoadQuizGradesFn;
}

export function QuizGradesScreen({
  blockId,
  loadGrades = defaultLoadQuizGrades,
}: QuizGradesScreenProps) {
  const params = useParams();
  const id = blockId ?? params.blockId ?? '';
  // La clase de donde se llegó viene en ?clase=. Sin ella se vuelve a Mis cursos
  const [search] = useSearchParams();
  const lessonId = search.get('clase');
  const load = useCallback(() => loadGrades(id), [loadGrades, id]);
  const { state, retry } = useLoaded(load);
  const back = (
    <Button asChild variant="secondary">
      <Link to={lessonId ? lessonPath(lessonId) : myCoursesPath}>
        {lessonId ? text.backToLesson : text.backToCourses}
      </Link>
    </Button>
  );

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={grades.title} />
        <LoadingState label={grades.loading} />
      </>
    );
  }
  if (state.status === 'error') return <Failure reason="failed" retry={retry} back={back} />;
  const reply = state.value;
  if (!reply.ok) return <Failure reason={reply.reason} retry={retry} back={back} />;
  return <Grades grades={reply.grades} lessonId={lessonId} back={back} />;
}

function Grades({
  grades: data,
  lessonId,
  back,
}: {
  grades: QuizGrades;
  lessonId: string | null;
  back: ReactNode;
}) {
  const done = data.quizzes.filter((quiz) => quiz.attemptCount > 0).length;
  return (
    <>
      <ScreenHeader
        title={grades.title}
        kicker={data.course.subjectTitle}
        description={grades.lead(data.course.title)}
      />
      {data.quizzes.length === 0 ? (
        <EmptyState title={grades.emptyTitle} description={grades.emptyBody} action={back} />
      ) : (
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5">
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
              <p className="m-0 font-semibold text-fg">
                {grades.summary(done, data.quizzes.length)}
              </p>
              {/* La misma cuenta en tramos, uno por cuestionario. Es adorno, la frase ya la dice */}
              <div aria-hidden className="flex max-w-md gap-1">
                {data.quizzes.map((quiz, index) => (
                  <span
                    key={quiz.id}
                    className={cn(
                      'h-2 min-w-0 flex-1 rounded-full',
                      index < done ? 'bg-indicator' : 'bg-muted',
                    )}
                  />
                ))}
              </div>
            </div>
            {back}
          </div>
          <ul aria-label={grades.listLabel} className="m-0 flex list-none flex-col p-0">
            {data.quizzes.map((quiz) => (
              <li key={quiz.id} className="border-t border-line px-5 py-4">
                <GradeRow
                  quiz={quiz}
                  lessonId={lessonId}
                  context={contextFor(data, quiz, lessonId)}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function meta(quiz: QuizGradeItem): string {
  const parts: string[] = [];
  if (quiz.scope === 'lesson' && quiz.lessonTitle) parts.push(quiz.lessonTitle);
  if (quiz.scope === 'block') parts.push(text.scopeBlock);
  if (quiz.scope === 'subject') parts.push(text.scopeSubject);
  parts.push(text.questions(quiz.questionCount));
  if (quiz.timeLimitSeconds !== null)
    parts.push(text.timeLimit(limitMinutes(quiz.timeLimitSeconds)));
  return parts.join('. ');
}

const scoreText = (score: number | null) => {
  const rounded = roundScore(score);
  return rounded === null ? text.intro.noScoreValue : text.score(String(rounded));
};

/** La clase a la que vuelve un cuestionario. El de clase, a la suya. Los demás, a la clase desde la que se llegó */
const returnLesson = (quiz: QuizGradeItem, lessonId: string | null): string | null =>
  quiz.lessonId ?? lessonId;

/**
 * El contexto de la clase para el cuestionario que se abre desde aquí, armado con lo que ya trae Mis calificaciones.
 * Con él las fallas se vuelven tarjetas de esa clase, igual que al contestar desde la clase. El título de la clase
 * sale del cuestionario, o de otro cuestionario de la misma clase. Si no se sabe no hay contexto, y el cuestionario
 * lo busca por su cuenta
 */
function contextFor(
  data: QuizGrades,
  quiz: QuizGradeItem,
  lessonId: string | null,
): LessonContext | null {
  const target = returnLesson(quiz, lessonId);
  if (target === null) return null;
  const lessonTitle = data.quizzes.find(
    (other) => other.lessonId === target && other.lessonTitle,
  )?.lessonTitle;
  if (!lessonTitle || !data.course.title || !data.course.subjectTitle) return null;
  return {
    lessonId: target,
    blockId: data.course.id,
    courseTitle: data.course.title,
    lessonTitle,
    subjectName: data.course.subjectTitle,
  };
}

function Score({ label, score }: { label: string; score: number | null }) {
  const none = roundScore(score) === null;
  return (
    <div className="flex items-baseline gap-2 lg:flex-col lg:gap-0">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd
        className={cn(
          'm-0 tabular-nums',
          none ? 'text-sm text-fg-muted' : 'text-xl font-bold text-heading',
        )}
      >
        {scoreText(score)}
      </dd>
    </div>
  );
}

/** Un cuestionario por renglón. En computadora sus datos quedan en columnas parejas y en el teléfono se apilan */
function GradeRow({
  quiz,
  lessonId,
  context,
}: {
  quiz: QuizGradeItem;
  lessonId: string | null;
  context: LessonContext | null;
}) {
  const taken = quiz.attemptCount > 0;
  const returnTo = returnLesson(quiz, lessonId) ?? undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 items-center gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_15rem_10rem]">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink [&_svg]:size-5"
          >
            {quiz.scope === 'lesson' ? <ListChecks /> : <Flag />}
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="m-0 text-lg leading-tight font-bold break-words text-fg">
              {quiz.title}
            </h2>
            <p className="m-0 text-sm text-fg-muted">{meta(quiz)}</p>
            {taken ? (
              <p className="m-0 text-sm text-fg-muted">
                {grades.attempts(quiz.attemptCount)}
                {quiz.lastAt ? `. ${grades.lastDate(dayDate(quiz.lastAt))}` : ''}
              </p>
            ) : null}
          </div>
        </div>
        {taken ? (
          <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 lg:grid lg:grid-cols-2">
            <Score label={grades.bestLabel} score={quiz.bestScore} />
            <Score label={grades.lastLabel} score={quiz.lastScore} />
          </dl>
        ) : (
          <div>
            <Badge variant="neutral">{grades.notTaken}</Badge>
          </div>
        )}
        {quiz.canOpen ? (
          <Button
            asChild
            variant={taken ? 'secondary' : 'primary'}
            size="sm"
            className="justify-self-start max-lg:min-h-touch lg:justify-self-end"
          >
            <Link
              to={quizPath(quiz.id, returnTo)}
              {...(context ? { state: lessonContextState(context) } : {})}
              aria-label={taken ? text.retryFor(quiz.title) : text.startFor(quiz.title)}
            >
              {taken ? text.retryShort : text.start}
            </Link>
          </Button>
        ) : null}
      </div>
      {taken ? (
        <details className="group">
          <summary className="inline-flex min-h-touch cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-primary-ink underline-offset-4 hover:underline sm:min-h-9 [&::-webkit-details-marker]:hidden">
            {grades.seeAttempts}
            <span className="sr-only"> {grades.attemptsOf(quiz.title)}</span>
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-2">
            <QuizAttemptList attempts={quiz.attempts} total={quiz.attemptCount} />
          </div>
        </details>
      ) : null}
      {quiz.canOpen ? null : <p className="m-0 text-sm text-fg-muted">{grades.noLongerOpen}</p>}
    </div>
  );
}

function Failure({
  reason,
  retry,
  back,
}: {
  reason: QuizGradesFailure;
  retry: () => void;
  back: ReactNode;
}) {
  const header = <ScreenHeader title={grades.title} />;
  if (reason === 'unavailable') {
    return (
      <>
        {header}
        <EmptyState
          title={grades.unavailableTitle}
          description={grades.unavailableBody}
          action={back}
        />
      </>
    );
  }
  if (reason === 'no_access') {
    return (
      <>
        {header}
        <EmptyState title={grades.noAccessTitle} description={grades.noAccessBody} action={back} />
      </>
    );
  }
  if (reason === 'device') {
    return (
      <>
        {header}
        <EmptyState
          title={text.deviceTitle}
          description={text.deviceBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.devices}>{text.devicesLink}</Link>
            </Button>
          }
        />
      </>
    );
  }
  if (reason === 'unauthorized') {
    return (
      <>
        {header}
        <EmptyState
          title={grades.unauthorizedTitle}
          description={text.unauthorizedBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.signIn}>{text.signIn}</Link>
            </Button>
          }
        />
      </>
    );
  }
  return (
    <>
      {header}
      <LoadFailed title={grades.errorTitle} body={text.errorBody} onRetry={retry} />
    </>
  );
}
