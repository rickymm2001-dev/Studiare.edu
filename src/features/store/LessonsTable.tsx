// Tus clases, la tabla de Mis cursos. Todas las clases de todos los cursos en una sola lista, primero las que lleva a
// medias. Cada renglón dice de qué unidad es, cuánto lleva y cómo va en su cuestionario. En el teléfono cada clase es
// un renglón con su avance y su cuestionario debajo. Los cuestionarios llegan después y nunca detienen la lista
import { Check } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { MySubject } from '@/data/catalog/myCourses';
import { lessonProgressPercent } from '@/engines/lessonCompletion';
import { lessonContextState } from '@/features/quiz/lessonContext';
import { quizGradesPath, quizPath } from '@/features/quiz/paths';
import { contentLaneText } from '@/i18n/lanes/content';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { FilterChip } from '@/ui/components/filter-chip';
import { ProgressBar } from '@/ui/components/progress-bar';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { SUBJECT_TONE_CLASSES, subjectTone } from '@/ui/tones';
import {
  lessonMinutes,
  lessonQuizCell,
  lessonRows,
  type LessonRow,
  type UnitQuizzes,
} from './myCoursesView';
import { lessonPath } from './paths';

const my = contentLaneText.myCourses;
const text = my.lessons;

/** Cuántas clases se ven sin pedir la lista completa */
export const VISIBLE_LESSONS = 10;

const quietLink = 'font-semibold text-primary-ink underline underline-offset-4';

function LessonName({ row }: { row: LessonRow }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          'size-2.5 shrink-0 rounded-full',
          SUBJECT_TONE_CLASSES[subjectTone(row.subject.slug)].solid,
        )}
      />
      <Link
        to={lessonPath(row.lesson.id)}
        className="min-w-0 font-semibold text-fg underline-offset-4 hover:underline max-sm:flex max-sm:min-h-touch max-sm:items-center"
      >
        {row.lesson.title}
      </Link>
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
  // Una clase apenas abierta lleva menos de 1 %. No se dice 0 a quien ya empezó
  const percent = Math.max(1, Math.round(lessonProgressPercent(row.lesson)));
  const minutes = lessonMinutes(row.lesson);
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap tabular-nums">
      <ProgressBar
        value={percent}
        max={100}
        label={my.watchedLabel(row.lesson.title, percent)}
        className="h-1.5 w-11 shrink-0"
      />
      {minutes ? my.minuteOf(minutes.minute, minutes.total) : my.watched(percent)}
    </span>
  );
}

function QuizCell({ row, quizzes }: { row: LessonRow; quizzes: UnitQuizzes | null }) {
  const { lesson, block, subject } = row;
  const cell = lessonQuizCell(quizzes, block.id, lesson.id);
  if (cell.kind === 'loading') return <span className="text-fg-muted">{text.quizLoading}</span>;
  if (cell.kind === 'unknown') return <span className="text-fg-muted">{text.quizUnknown}</span>;
  if (cell.kind === 'none') return <span className="text-fg-muted">{text.quizNone}</span>;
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
      aria-label={label}
      className={cn(quietLink, 'whitespace-nowrap tabular-nums')}
    >
      {shown}
    </Link>
  );
}

export function LessonsTable({
  subjects,
  quizzes,
}: {
  subjects: readonly MySubject[];
  /** Null mientras cargan. Si ninguna unidad se pudo leer, la columna no sale */
  quizzes: UnitQuizzes | null;
}) {
  const titleId = useId();
  const wide = useMediaQuery(TABLE_QUERY);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const several = subjects.length > 1;
  const chosen = subjects.find((subject) => subject.id === picked) ?? null;
  const rows = lessonRows(chosen ? [chosen] : subjects);
  const shown = all ? rows : rows.slice(0, VISIBLE_LESSONS);
  const showQuiz = quizzes === null || [...quizzes.values()].some((list) => list !== null);

  const heading = (
    <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <h2 id={titleId} className="m-0 text-lg font-bold text-fg">
        {text.title}
      </h2>
      <p className="m-0 text-sm text-fg-muted" aria-live="polite">
        {text.count(rows.length)}
      </p>
    </div>
  );
  const filters = several ? (
    <div role="group" aria-label={text.filterLabel} className="flex flex-wrap gap-2">
      <FilterChip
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
    rows.length > VISIBLE_LESSONS ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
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
        <ul aria-labelledby={titleId} className="m-0 flex list-none flex-col p-0">
          {shown.map((row) => (
            <li
              key={row.lesson.id}
              className="flex flex-col gap-1 border-t border-line py-2 text-sm"
            >
              <LessonName row={row} />
              <span className="pl-5 text-fg-muted">
                {several && chosen === null
                  ? `${row.block.title}, ${row.subject.title}`
                  : row.block.title}
              </span>
              <span className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 pl-5 text-fg-muted">
                <ProgressCell row={row} />
                {showQuiz ? <QuizCell row={row} quizzes={quizzes} /> : null}
              </span>
            </li>
          ))}
        </ul>
        {more ? <div>{more}</div> : null}
      </section>
    );
  }

  const columns: DataColumn<LessonRow>[] = [
    { id: 'lesson', header: text.lesson, title: true, cell: (row) => <LessonName row={row} /> },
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
    <section aria-labelledby={titleId} className="min-w-0">
      <DataTable
        caption={text.title}
        rows={shown}
        rowKey={(row) => row.lesson.id}
        columns={columns}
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
