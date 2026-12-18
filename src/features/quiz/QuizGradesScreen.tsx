// Mis calificaciones de un curso, la ruta /calificaciones/:blockId. Los cuestionarios del curso con cuántos intentos
// llevas, tu mejor y tu último resultado y cada intento con su fecha. Todo sale de my_quiz_grades, que lee los intentos
// que guarda el servidor y nunca trae respuestas. Un cuestionario que ya no puedes abrir conserva sus calificaciones,
// sin el botón de contestar. Mientras la base no tenga la función, la pantalla lo dice y no se rompe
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
        <div className="flex flex-col gap-5">
          <p className="font-semibold text-fg">{grades.summary(done, data.quizzes.length)}</p>
          <ul aria-label={grades.listLabel} className="m-0 flex list-none flex-col gap-4 p-0">
            {data.quizzes.map((quiz) => (
              <li key={quiz.id}>
                <GradeCard
                  quiz={quiz}
                  lessonId={lessonId}
                  context={contextFor(data, quiz, lessonId)}
                />
              </li>
            ))}
          </ul>
          <div>{back}</div>
        </div>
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

function GradeCard({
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
    <Card lift={false} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xl font-bold leading-tight text-heading">{quiz.title}</h2>
          <p className="text-sm text-fg-muted">{meta(quiz)}</p>
        </div>
        {quiz.canOpen ? (
          <Button asChild variant="secondary" size="sm">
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
        <>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
            <div className="flex flex-col">
              <dt className="text-sm text-fg-muted">{grades.bestLabel}</dt>
              <dd className="m-0 text-2xl font-extrabold tabular-nums text-heading">
                {scoreText(quiz.bestScore)}
              </dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-sm text-fg-muted">{grades.lastLabel}</dt>
              <dd className="m-0 text-2xl font-extrabold tabular-nums text-heading">
                {scoreText(quiz.lastScore)}
              </dd>
            </div>
          </dl>
          <p className="text-sm text-fg-muted">
            {grades.attempts(quiz.attemptCount)}
            {quiz.lastAt ? `. ${grades.lastDate(dayDate(quiz.lastAt))}` : ''}
          </p>
          <details>
            <summary className="flex min-h-touch cursor-pointer items-center text-sm font-semibold text-primary-ink underline underline-offset-4">
              {grades.seeAttempts}
            </summary>
            <div className="mt-2">
              <QuizAttemptList attempts={quiz.attempts} total={quiz.attemptCount} />
            </div>
          </details>
        </>
      ) : (
        <div>
          <Badge variant="neutral">{grades.notTaken}</Badge>
        </div>
      )}
      {quiz.canOpen ? null : <p className="text-sm text-fg-muted">{grades.noLongerOpen}</p>}
    </Card>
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
