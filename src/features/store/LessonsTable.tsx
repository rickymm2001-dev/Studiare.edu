// Tus clases, la tabla de Mis cursos. Todas las clases de todos los cursos en una sola lista, primero las que lleva a
// medias. Cada renglón dice de qué unidad es, cuánto lleva y cómo va en su cuestionario. En el teléfono cada clase son
// dos líneas, su nombre con el avance y debajo la unidad con el cuestionario. Los cuestionarios llegan después y nunca
// detienen la lista. En la tabla ancha tocar cualquier parte del renglón abre la clase. Si la caja de la tabla es angosta,
// por el menú y la columna del instructor, la unidad deja su columna y va debajo del nombre
import { Check } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { MySubject } from '@/data/catalog/myCourses';
import { lessonContextState } from '@/features/quiz/lessonContext';
import { quizGradesPath, quizPath } from '@/features/quiz/paths';
import { contentLaneText } from '@/i18n/lanes/content';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { FilterChip } from '@/ui/components/filter-chip';
import { ProgressBar } from '@/ui/components/progress-bar';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { SUBJECT_TONE_CLASSES, subjectTone } from '@/ui/tones';
import {
  lessonQuizCell,
  lessonRows,
  shownPercent,
  type LessonRow,
  type UnitQuizzes,
} from './myCoursesView';
import { lessonPath } from './paths';

const my = contentLaneText.myCourses;
const text = myCoursesText.lessons;

/** Cuántas clases se ven sin pedir la lista completa. En el teléfono menos, para llegar pronto al instructor */
export const VISIBLE_LESSONS = 10;
export const VISIBLE_LESSONS_PHONE = 6;

// El toque mide 44 px también en tableta. En la tabla el margen negativo evita que el renglón crezca
const quietLink =
  'inline-flex min-h-touch items-center font-semibold whitespace-nowrap text-primary-ink underline underline-offset-4 sm:-my-1';

// La unidad es la segunda columna. Se mide la caja y no la ventana, porque el menú y el instructor le quitan ancho
const UNIT_COLUMN_WHEN_WIDE =
  '@max-[46rem]/clases:[&_td:nth-child(2)]:hidden @max-[46rem]/clases:[&_th:nth-child(2)]:hidden';

/** under es lo que va debajo del nombre cuando la tabla no tiene ancho para la columna Unidad */
function LessonName({ row, under }: { row: LessonRow; under?: string }) {
  const link = (
    <Link
      to={lessonPath(row.lesson.id)}
      className="flex min-h-touch min-w-0 flex-1 items-center font-semibold text-fg underline-offset-4 hover:underline sm:-my-1.5 sm:min-h-12"
    >
      {row.lesson.title}
    </Link>
  );
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          'size-2.5 shrink-0 rounded-full',
          SUBJECT_TONE_CLASSES[subjectTone(row.subject.slug)].solid,
        )}
      />
      {under === undefined ? (
        link
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          {link}
          <span
            data-unit-under=""
            className="pb-1 text-xs text-fg-muted @min-[46rem]/clases:hidden"
          >
            {under}
          </span>
        </span>
      )}
    </span>
  );
}

function ProgressCell({ row }: { row: LessonRow }) {
  if (row.stage === 'done') {
    return (
      <span className="inline-flex items-center gap-1.5 text-fg">
        <Check aria-hidden className="size-4 shrink-0 text-success" />
        {my.lessonDone}
      </span>
    );
  }
  if (row.stage === 'new') return <span className="text-fg-muted">{text.notStarted}</span>;
  const percent = shownPercent(row.lesson);
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap tabular-nums">
      <ProgressBar
        value={percent}
        max={100}
        label={my.watchedLabel(row.lesson.title, percent)}
        className="h-1.5 w-11 shrink-0"
      />
      {my.watched(percent)}
    </span>
  );
}

function QuizCell({ row, quizzes }: { row: LessonRow; quizzes: UnitQuizzes | null }) {
  const { lesson, block, subject } = row;
  const cell = lessonQuizCell(quizzes, block.id, lesson.id);
  // Un marcador del ancho de la respuesta más común. Que está cargando se dice una sola vez, en el encabezado
  if (cell.kind === 'loading') {
    return <span aria-hidden className="inline-block h-2.5 w-20 rounded-full bg-muted" />;
  }
  if (cell.kind === 'unknown') return <span className="text-fg-muted">{text.quizUnknown}</span>;
  if (cell.kind === 'none') return <span className="text-fg-muted">{text.quizNone}</span>;
  if (cell.kind === 'closed') return <span className="text-fg-muted">{text.quizClosed}</span>;
  if (cell.kind === 'pending') {
    return (
      <Link
        to={quizPath(cell.quizId, lesson.id)}
        // Con el contexto de la clase, las fallas se vuelven tarjetas de esa clase
        state={lessonContextState({
          lessonId: lesson.id,
          blockId: block.id,
          courseTitle: block.title,
          lessonTitle: lesson.title,
          subjectName: subject.title,
        })}
        data-quiz-link=""
        aria-label={text.quizAnswerFor(cell.title)}
        className={quietLink}
      >
        {text.quizAnswer}
      </Link>
    );
  }
  const [shown, label] =
    cell.kind === 'several'
      ? [text.quizSeveral(cell.count), text.quizSeveralFor(cell.count, lesson.title)]
      : cell.score === null
        ? [text.quizNoScore, text.quizNoScoreFor(lesson.title)]
        : [text.quizBest(cell.score), text.quizBestFor(cell.score, lesson.title)];
  return (
    <Link
      to={quizGradesPath(block.id)}
      data-quiz-link=""
      aria-label={label}
      className={cn(quietLink, 'tabular-nums')}
    >
      {shown}
    </Link>
  );
}

export function LessonsTable({
  subjects,
  quizzes,
  onRetryQuizzes,
}: {
  subjects: readonly MySubject[];
  /** Null mientras cargan. Si ninguna unidad se pudo leer, la columna no sale y se ofrece reintentar */
  quizzes: UnitQuizzes | null;
  onRetryQuizzes: () => void;
}) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const wide = useMediaQuery(TABLE_QUERY);
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const several = subjects.length > 1;
  const chosen = subjects.find((subject) => subject.id === picked) ?? null;
  const rows = lessonRows(chosen ? [chosen] : subjects);
  const limit = wide ? VISIBLE_LESSONS : VISIBLE_LESSONS_PHONE;
  const shown = all ? rows : rows.slice(0, limit);
  const showQuiz = quizzes === null || [...quizzes.values()].some((list) => list !== null);
  // Sin unidades no hay nada que haya fallado
  const quizzesFailed = !showQuiz && quizzes.size > 0;
  // Las que van a medias quedan arriba, así que basta con mirar la primera
  const started = rows[0]?.stage === 'started';
  const unitOf = (row: LessonRow) =>
    several && chosen === null ? `${row.block.title}, ${row.subject.title}` : row.block.title;

  const heading = (
    <div
      aria-live="polite"
      className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5"
    >
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className="m-0 text-lg font-bold text-fg">
        {text.title}
      </h2>
      <p className="m-0 text-sm text-fg-muted">
        {text.count(rows.length, started)}
        {quizzes === null ? <span className="sr-only"> {text.quizLoading}</span> : null}
      </p>
      {quizzesFailed ? (
        <p className="m-0 flex basis-full flex-wrap items-center gap-x-2 text-sm text-fg-muted">
          {text.quizFailed}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-lg:min-h-touch"
            onClick={() => {
              // El botón se va mientras carga. El foco pasa al título para no perderse
              titleRef.current?.focus();
              onRetryQuizzes();
            }}
          >
            {text.quizRetry}
          </Button>
        </p>
      ) : null}
    </div>
  );
  const filters = several ? (
    <div role="group" aria-label={text.filterLabel} className="flex flex-wrap gap-2">
      <FilterChip
        className="max-lg:min-h-touch"
        pressed={chosen === null}
        onPressedChange={() => {
          setPicked(null);
        }}
      >
        {text.all}
      </FilterChip>
      {subjects.map((subject) => (
        <FilterChip
          key={subject.id}
          className="max-lg:min-h-touch"
          pressed={chosen?.id === subject.id}
          onPressedChange={(on) => {
            setPicked(on ? subject.id : null);
          }}
        >
          {subject.title}
        </FilterChip>
      ))}
    </div>
  ) : null;
  const more =
    rows.length > limit ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="max-lg:min-h-touch"
        aria-expanded={all}
        onClick={() => {
          setAll((now) => !now);
        }}
      >
        {all ? text.showLess : text.showAll(rows.length)}
      </Button>
    ) : null;

  if (!wide) {
    return (
      <section
        aria-labelledby={titleId}
        className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-4"
      >
        {heading}
        {filters}
        <ul className="m-0 flex list-none flex-col p-0">
          {shown.map((row) => (
            <li
              key={row.lesson.id}
              className="flex flex-col border-t border-line pt-1 pb-2.5 text-sm text-fg-muted"
            >
              <span className="flex items-center justify-between gap-3">
                <LessonName row={row} />
                <span className="shrink-0">
                  <ProgressCell row={row} />
                </span>
              </span>
              <span className="flex items-center justify-between gap-3 pl-5">
                <span className="min-w-0 break-words">{unitOf(row)}</span>
                {showQuiz ? (
                  // El enlace conserva sus 44 px de toque sin hacer más alto el renglón
                  <span className="flex shrink-0 [&>a]:-my-3.5">
                    <QuizCell row={row} quizzes={quizzes} />
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {more ? <div>{more}</div> : null}
      </section>
    );
  }

  const columns: DataColumn<LessonRow>[] = [
    // Sin title, para que DataTable no meta el enlace dentro de un botón. El teclado usa el enlace
    {
      id: 'lesson',
      header: text.lesson,
      cell: (row) => <LessonName row={row} under={unitOf(row)} />,
    },
    {
      id: 'unit',
      header: text.unit,
      cell: (row) => (
        <span className="flex flex-col leading-snug">
          <span>{row.block.title}</span>
          {several && chosen === null ? <span className="text-xs">{row.subject.title}</span> : null}
        </span>
      ),
    },
    { id: 'progress', header: text.progress, cell: (row) => <ProgressCell row={row} /> },
    ...(showQuiz
      ? [
          {
            id: 'quiz',
            header: text.quiz,
            cell: (row: LessonRow) => <QuizCell row={row} quizzes={quizzes} />,
          },
        ]
      : []),
  ];
  return (
    <section aria-labelledby={titleId} className="@container/clases min-w-0">
      <DataTable
        className={UNIT_COLUMN_WHEN_WIDE}
        caption={text.title}
        rows={shown}
        rowKey={(row) => row.lesson.id}
        columns={columns}
        onOpen={(row) => {
          void navigate(lessonPath(row.lesson.id));
        }}
        toolbar={
          <>
            {heading}
            {filters}
          </>
        }
        footer={more}
        empty={text.empty}
      />
    </section>
  );
}
