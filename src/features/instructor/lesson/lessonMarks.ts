// En qué va cada clase, para el índice. Una sola marca por clase, la que más importa. Falta video solo se dice cuando el servidor
// lo sabe (course/courseProgress.ts)
import {
  Check,
  Clock,
  EyeOff,
  PencilLine,
  TriangleAlert,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import type { TreeLesson } from '@/data/instructor/instructorApi';
import { missesVideo } from '../course/courseProgress';

export const MARKS = ['published', 'pending', 'draft', 'missing', 'uploading', 'hidden'] as const;
export type Mark = (typeof MARKS)[number];

/** La forma del icono basta para distinguirlas, el color solo acompaña */
export const MARK_LOOK: Record<Mark, { icon: LucideIcon; tone: string }> = {
  published: { icon: Check, tone: 'text-success' },
  pending: { icon: Clock, tone: 'text-warning' },
  draft: { icon: PencilLine, tone: 'text-fg-muted' },
  missing: { icon: TriangleAlert, tone: 'text-warning' },
  uploading: { icon: Upload, tone: 'text-primary-ink' },
  hidden: { icon: EyeOff, tone: 'text-fg-muted' },
};

export const markOf = (lesson: TreeLesson, uploading: ReadonlySet<string>): Mark =>
  uploading.has(lesson.id) ? 'uploading' : missesVideo(lesson) ? 'missing' : lesson.status;
