// ¿Te atoraste en esta clase? Un renglón en la clase con el botón para preguntarle al instructor por WhatsApp. El mensaje
// sale ya escrito con el curso, la clase y el minuto en que va el video al pulsar. Solo aparece si la base da el número,
// es decir, si el alumno compró algo de esta materia y el seguimiento está prendido
import { MessageCircle } from 'lucide-react';
import { useCallback } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import { clockLabel, whatsappChatLink } from '@/engines/courseSupport';
import { useLoaded } from '@/features/store/useLoaded';
import { useLessonClock } from '@/features/video/useLessonClock';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { defaultCourseSupportApi } from './api';

const text = supportLaneText.lesson;

export interface LessonDoubtCardProps {
  subjectSlug: string;
  lessonTitle: string;
  api?: Pick<CourseSupportApi, 'loadMine'>;
  enabled?: boolean;
  className?: string;
}

export function LessonDoubtCard({
  enabled = isFeatureEnabled('courseSupport'),
  ...props
}: LessonDoubtCardProps) {
  return enabled ? <LessonDoubtBody {...props} /> : null;
}

function LessonDoubtBody({
  subjectSlug,
  lessonTitle,
  api = defaultCourseSupportApi,
  className,
}: Omit<LessonDoubtCardProps, 'enabled'>) {
  const clock = useLessonClock();
  const load = useCallback(() => api.loadMine(), [api]);
  const { state } = useLoaded(load);
  if (state.status !== 'ready' || !state.value.ok) return null;
  const support = state.value.subjects.find((subject) => subject.subjectSlug === subjectSlug);
  if (!support) return null;

  const open = () => {
    const moment = clock.now();
    const message = text.message({
      instructor: support.instructorName,
      subject: support.subjectTitle,
      lesson: lessonTitle,
      clock: moment ? clockLabel(moment.seconds) : null,
    });
    const link = whatsappChatLink(support.whatsapp, message);
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
  };

  return (
    <aside
      aria-label={text.title}
      data-lesson-doubt=""
      className={cn(
        'flex flex-col gap-2 rounded-[0.875rem] border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[0.75rem] bg-primary-soft text-primary-ink">
          <MessageCircle aria-hidden className="size-[1.1rem]" />
        </span>
        <div className="flex flex-col">
          <p className="m-0 font-bold text-heading">{text.title}</p>
          <p className="m-0 text-sm text-fg-muted">
            {text.body(support.replyHoursMin, support.replyHoursMax)}
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={open}
        aria-label={text.buttonLabel(lessonTitle)}
        className="shrink-0"
      >
        {text.button}
      </Button>
    </aside>
  );
}
