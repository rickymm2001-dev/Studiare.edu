// Repasar tarjetas y el temario, para la clase con acceso (lámina 11 del PPT de vistas, 16 de diciembre de 2026).
// Arriba el botón azul para ir a repasar, y debajo el temario del curso con cuánto llevas visto del curso completo.
// En computadora va a la derecha de los cuestionarios, y en el teléfono es la pestaña Temario. La clase siguiente ya
// no lleva tarjeta aquí, está en su píldora del encabezado
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isLessonDone } from '@/engines/lessonCompletion';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ProgressBar } from '@/ui/components/progress-bar';
import type { SyllabusEntry } from '../store/lessonView';
import { LessonSyllabusPanel, type NextUnitLink } from './LessonSyllabusPanel';

const text = lessonLaneText;

export function CourseProgress({ syllabus }: { syllabus: readonly SyllabusEntry[] }) {
  const open = syllabus.filter((entry) => !entry.locked);
  // Vista al umbral o marcada a mano, la misma regla de Mis cursos y de Inicio
  const watched = open.filter((entry) => isLessonDone(entry)).length;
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
  nextUnit = null,
  className,
}: {
  courseTitle: string;
  /** El temario con lo visto en este dispositivo ya sumado */
  syllabus: readonly SyllabusEntry[];
  /** La unidad que sigue en el curso, si la hay */
  nextUnit?: NextUnitLink | null;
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
          nextUnit={nextUnit}
        />
      </aside>
    </div>
  );
}
