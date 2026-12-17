// Mandar las dudas guardadas al instructor por WhatsApp (lámina 11). Todas las pendientes del curso en un solo mensaje,
// agrupadas por clase. Sin dudas guardadas abre el mensaje de siempre, con la clase y el minuto en que va el video
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { clockLabel, whatsappChatLink } from '@/engines/courseSupport';
import type { LessonMoment } from '@/engines/lessonMoments';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { supportLaneText } from '@/i18n/lanes/support';
import { doubtMessageGroups, markDoubtsSent, pendingDoubts, readDoubts } from './doubts';

export interface SendDoubtsInput {
  userId: string;
  support: MySubjectSupport;
  lessonId: string;
  lessonTitle: string;
  /** El minuto en que va el video, para el mensaje sin dudas guardadas */
  now: LessonMoment | null;
}

/** El enlace de WhatsApp y las dudas que lleva. null si el número no sirve */
export function doubtsLink(input: SendDoubtsInput): { link: string; ids: string[] } | null {
  const { support } = input;
  const pending = pendingDoubts(readDoubts(input.userId), support.subjectSlug);
  const message =
    pending.length > 0
      ? lessonLaneText.doubts.message({
          instructor: support.instructorName,
          subject: support.subjectTitle,
          groups: doubtMessageGroups(pending, support.subjectSlug, input.lessonId, clockLabel),
        })
      : supportLaneText.lesson.message({
          instructor: support.instructorName,
          subject: support.subjectTitle,
          lesson: input.lessonTitle,
          clock: input.now ? clockLabel(input.now.seconds) : null,
        });
  const link = whatsappChatLink(support.whatsapp, message);
  return link ? { link, ids: pending.map((one) => one.id) } : null;
}

/** Abre WhatsApp con las dudas y las marca como enviadas. Dice si se pudo abrir */
export function sendDoubts(
  input: SendDoubtsInput,
  open: (link: string) => void = (link) => {
    window.open(link, '_blank', 'noopener,noreferrer');
  },
): boolean {
  const built = doubtsLink(input);
  if (!built) return false;
  open(built.link);
  if (built.ids.length > 0) markDoubtsSent(input.userId, built.ids);
  return true;
}
