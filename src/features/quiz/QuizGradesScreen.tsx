// Mis calificaciones de un curso, la ruta /calificaciones/:blockId. Los cuestionarios del curso con cuántos intentos
// llevas, tu mejor y tu último resultado y cada intento con su fecha. Todo sale de my_quiz_grades, que lee los intentos
// que guarda el servidor y nunca trae respuestas. Un cuestionario que ya no puedes abrir conserva sus calificaciones,
// sin el botón de contestar. Mientras la base no tenga la función, la pantalla lo dice y no se rompe
import { ChevronDown, Flag, ListChecks } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import type { QuizGradeItem, QuizGrades, QuizGradesFailure } from '@/data/catalog/quizzes';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { LoadFailed } from '@/features/store/parts';
import { lessonPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { quizGradesText as table } from '@/i18n/lanes/myCourses';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultLoadQuizGrades, type LoadQuizGradesFn } from './loaders';
import { lessonContextState } from './lessonContext';
import { quizPath } from './paths';
import { QuizAttemptList } from './QuizAttemptList';
import { limitMinutes, roundScore } from './quizHistory';

const text = contentLaneText.quiz;
const grades = text.grades;

// Las seis columnas de la tabla, iguales en el encabezado y en cada renglón. Se miden contra la tarjeta y no contra la
// ventana, porque el menú lateral le quita un ancho que cambia
const COLUMNS =
  '@4xl:grid-cols-[minmax(0,1fr)_9rem_4.5rem_4.5rem_8rem_11.5rem] @4xl:gap-x-4 gap-x-3';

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
  const backLink = (
    <Link to={lessonId ? lessonPath(lessonId) : myCoursesPath}>
      {lessonId ? text.backToLesson : text.backToCourses}
    </Link>
  );
  const back = (
    <Button asChild variant="secondary">
      {backLink}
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
  return <Grades grades={reply.grades} lessonId={lessonId} back={back} backLink={backLink} />;
}

function Grades({
  grades: data,
  lessonId,
  back,
  backLink,
}: {
  grades: QuizGrades;
  lessonId: string | null;
  back: ReactNode;
  /** El mismo regreso sin forma de botón, para la barra de la tabla */
  backLink: ReactNode;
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
        <Card className="@container overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-x-6 px-4 py-2">
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-x-4 gap-y-2.5 max-sm:pt-2 @4xl:flex-row @4xl:items-center">
              <p className="m-0 font-semibold text-fg">
                {grades.summary(done, data.quizzes.length)}
              </p>
              {/* La misma cuenta en tramos, uno por cuestionario. Es adorno, la frase ya la dice */}
              <div aria-hidden className="flex max-w-md gap-1 @4xl:w-42">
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
            <Button asChild variant="link" className="px-0">
              {backLink}
            </Button>
          </div>
          {/* El encabezado es solo para la vista. Cada dato ya lleva su rótulo para el lector de pantalla */}
          <div
            aria-hidden
            data-grades-head=""
            className={cn(
              'hidden min-h-9 items-center bg-muted px-4 text-sm font-semibold text-fg-muted @4xl:grid',
              COLUMNS,
            )}
          >
            <span>{table.columns.quiz}</span>
            <span>{table.columns.questions}</span>
            <span className="text-right">{grades.bestLabel}</span>
            <span className="text-right">{grades.lastLabel}</span>
            <span>{table.columns.attempts}</span>
            <span />
          </div>
          <ul aria-label={grades.listLabel} className="m-0 flex list-none flex-col p-0">
            {data.quizzes.map((quiz) => (
              <li key={quiz.id} className="border-t border-line px-4 py-3">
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

/** De qué es el cuestionario, de una clase, de la unidad o del curso */
function scopeLine(quiz: QuizGradeItem): string | null {
  if (quiz.scope === 'block') return text.scopeBlock;
  if (quiz.scope === 'subject') return text.scopeSubject;
  return quiz.lessonTitle ? table.ofLesson(quiz.lessonTitle) : null;
}

const questionsLine = (quiz: QuizGradeItem): string =>
  quiz.timeLimitSeconds === null
    ? text.questions(quiz.questionCount)
    : `${text.questions(quiz.questionCount)}, ${table.minutes(limitMinutes(quiz.timeLimitSeconds))}`;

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

/** Una calificación. En el teléfono lleva su rótulo a la vista. En la tabla lo dice el encabezado */
function Score({
  label,
  score,
  className,
}: {
  label: string;
  score: number | null;
  className?: string;
}) {
  const none = roundScore(score) === null;
  return (
    <p className={cn('m-0 flex items-baseline gap-2 @4xl:justify-end', className)}>
      <span className="text-sm text-fg-muted @4xl:sr-only">{label}</span>
      <span
        className={cn(
          'whitespace-nowrap tabular-nums',
          none ? 'text-sm text-fg-muted' : 'text-lg font-bold text-heading',
        )}
      >
        {scoreText(score)}
      </span>
    </p>
  );
}

/**
 * Un cuestionario por renglón. Con lugar para la tabla, sus datos van en las columnas del encabezado. En lo angosto, el
 * nombre con su mejor resultado, luego preguntas, último e intentos en una línea, y el botón. Es el mismo contenido una
 * sola vez, la línea de en medio se deshace en columnas con contents
 */
function GradeRow({
  quiz,
  lessonId,
  context,
}: {
  quiz: QuizGradeItem;
  lessonId: string | null;
  context: LessonContext | null;
}) {
  const [open, setOpen] = useState(false);
  const attemptsId = useId();
  const taken = quiz.attemptCount > 0;
  const returnTo = returnLesson(quiz, lessonId) ?? undefined;
  const scope = scopeLine(quiz);
  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-y-2', COLUMNS)}>
      <div
        className={cn('flex min-w-0 items-center gap-3', !taken && 'col-span-2 @4xl:col-span-1')}
      >
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink [&_svg]:size-5"
        >
          {quiz.scope === 'lesson' ? <ListChecks /> : <Flag />}
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="m-0 text-base leading-snug font-semibold break-words text-fg">
            {quiz.title}
          </h2>
          {scope ? <p className="m-0 text-sm break-words text-fg-muted">{scope}</p> : null}
          {quiz.canOpen ? null : <p className="m-0 text-sm text-fg-muted">{grades.noLongerOpen}</p>}
        </div>
      </div>
      {taken ? (
        <Score label={grades.bestLabel} score={quiz.bestScore} className="@4xl:order-2" />
      ) : null}
      <div className="col-span-2 flex flex-wrap items-center gap-x-5 @4xl:contents">
        <p className="m-0 text-sm text-fg-muted tabular-nums @4xl:order-1">{questionsLine(quiz)}</p>
        {taken ? (
          <>
            <Score label={grades.lastLabel} score={quiz.lastScore} className="@4xl:order-3" />
            <button
              type="button"
              aria-expanded={open}
              aria-controls={attemptsId}
              aria-label={table.seeAttemptsFor(quiz.attemptCount, quiz.title)}
              onClick={() => {
                setOpen((now) => !now);
              }}
              className="inline-flex min-h-touch cursor-pointer items-center gap-1.5 justify-self-start rounded-sm text-sm font-semibold whitespace-nowrap text-primary-ink underline-offset-4 hover:underline @4xl:order-4"
            >
              {table.seeAttempts(quiz.attemptCount)}
              <ChevronDown
                aria-hidden
                className={cn(
                  'size-4 shrink-0 transition-transform duration-(--enarm-t-fast)',
                  open && 'rotate-180',
                )}
              />
            </button>
          </>
        ) : (
          <span className="@4xl:order-2 @4xl:col-span-3">
            <Badge variant="neutral">{grades.notTaken}</Badge>
          </span>
        )}
      </div>
      {quiz.canOpen ? (
        <Button
          asChild
          variant={taken ? 'secondary' : 'primary'}
          size="sm"
          className="col-span-2 justify-self-end max-lg:min-h-touch @4xl:order-5 @4xl:col-span-1"
        >
          <Link
            to={quizPath(quiz.id, returnTo)}
            {...(context ? { state: lessonContextState(context) } : {})}
            aria-label={taken ? table.againFor(quiz.title) : text.startFor(quiz.title)}
          >
            {taken ? table.again : text.start}
          </Link>
        </Button>
      ) : null}
      {taken ? (
        <div
          id={attemptsId}
          hidden={!open}
          className="col-span-full max-w-2xl border-t border-line @4xl:order-6 @4xl:ml-13"
        >
          <QuizAttemptList attempts={quiz.attempts} total={quiz.attemptCount} />
        </div>
      ) : null}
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
