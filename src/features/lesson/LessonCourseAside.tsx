// El temario de la unidad en su tarjeta, para la clase con acceso. Arriba cuánto llevas visto de la unidad, luego sus
// clases y al pie Repasar tarjetas, que lleva a Repasar con todos los mazos. El repaso de solo las de esta clase está en
// su pestaña. En computadora va debajo del video, a la derecha del cuestionario, y en el teléfono es la pestaña Temario
import { Layers } from 'lucide-react';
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
    <aside
      aria-label={text.syllabus.title}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-4',
        className,
      )}
    >
      <LessonSyllabusPanel
        courseTitle={courseTitle}
        syllabus={syllabus}
        summary={<CourseProgress syllabus={syllabus} />}
        scroll
        nextUnit={nextUnit}
      />
      <Button asChild variant="tint" size="sm" className="min-h-touch w-full">
        <Link to={screenPath('review')}>
          <Layers aria-hidden />
          {text.reviewCards}
        </Link>
      </Button>
    </aside>
  );
}
