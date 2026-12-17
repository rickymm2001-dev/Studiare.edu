// Repasar tarjetas y el temario, para la clase con acceso (lámina 11 del PPT de vistas, 16 de diciembre de 2026).
// Arriba el botón azul para ir a repasar, y debajo el temario del curso con cuánto llevas visto del curso completo.
// En computadora va a la derecha de los cuestionarios, y en el teléfono es la pestaña Temario. La clase siguiente ya
// no lleva tarjeta aquí, está en su píldora del encabezado
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ProgressBar } from '@/ui/components/progress-bar';
import type { SyllabusEntry } from '../store/lessonView';
import { LessonSyllabusPanel } from './LessonSyllabusPanel';

const text = lessonLaneText;

/** Una clase cuenta como vista desde el 90 % */
export const WATCHED_AT = 90;

export function CourseProgress({ syllabus }: { syllabus: readonly SyllabusEntry[] }) {
  const open = syllabus.filter((entry) => !entry.locked);
  const watched = open.filter((entry) => (entry.watchedPercent ?? 0) >= WATCHED_AT).length;
  if (open.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold text-fg">{text.syllabusSummary(watched, open.length)}</p>
      <ProgressBar
        value={watched}
        max={open.length}
        label={text.syllabusSummaryLabel(watched, open.length)}
      />
    </div>
  );
}

export function LessonCourseAside({
  courseTitle,
  syllabus,
  className,
}: {
  courseTitle: string;
  /** El temario con lo visto en este dispositivo ya sumado */
  syllabus: readonly SyllabusEntry[];
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-6', className)}>
      <Button asChild variant="approve" className="w-full">
        <Link to={screenPath('review')}>{text.reviewCards}</Link>
      </Button>
      <aside
        aria-label={text.syllabus.title}
        className="rounded-xl border border-line bg-surface p-4"
      >
        <LessonSyllabusPanel
          courseTitle={courseTitle}
          syllabus={syllabus}
          summary={<CourseProgress syllabus={syllabus} />}
          scroll
        />
      </aside>
    </div>
  );
}
