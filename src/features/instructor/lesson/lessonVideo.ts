// Lo que usa el video de una clase y se puede probar aparte. La duración que va a quedar y lo que se dice de una subida
import type { LessonDetail } from '@/data/instructor/instructorApi';
import type { LessonPlayerProps } from '@/features/video/LessonPlayer';
import { text } from '../instructorState';
import type { ReadVideoDuration } from '../videoFileDuration';
import type { VideoUpload } from './videoUploads';

const copy = text.lesson;

/** Lo que solo cambia en pruebas. Cómo se pide la reproducción y cómo se lee la duración de un archivo */
export interface VideoTools {
  loadPlayback?: LessonPlayerProps['load'] | undefined;
  readDuration?: ReadVideoDuration | undefined;
}

/** Lo más que acepta la duración de una clase. sync_lesson_video_seconds tampoco copia una suma de más (36,000 segundos) */
export const LESSON_MAX_MINUTES = 600;

/**
 * Lo que se le dice de la duración de la clase a quien sube un video a una parte. null es que el total se pone solo. Al
 * hacer el cambio el servidor pone la suma de los videos si cada uno tiene su duración y no pasan del máximo
 * (sync_lesson_video_seconds, 20270209000002). La de la parte que se sube la mide Bunny, y sin esa medida el cambio se
 * queda en revisión y no se hace. Aquí se estima con lo que el navegador leyó del archivo, si pudo leerlo
 */
export function durationNoteAfterUpload(
  videos: readonly LessonDetail['assets'][number][],
  part: number,
  fileSeconds: number | null,
): string | null {
  const others = videos.filter((v) => v.part !== part);
  if (others.some((v) => (v.durationSeconds ?? 0) < 1)) return copy.videoDurationManual;
  const total = others.reduce((sum, v) => sum + (v.durationSeconds ?? 0), fileSeconds ?? 0);
  return total > LESSON_MAX_MINUTES * 60 ? copy.videoDurationOver : null;
}

const clock = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' });
const longDay = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' });

/** Hasta cuándo se puede seguir una subida cortada, en la hora de quien la ve. El plazo viene del servidor */
export function resumeUntil(expiresAt: string, now: Date = new Date()): string {
  const end = new Date(expiresAt);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day =
    end.toDateString() === now.toDateString()
      ? copy.videoSwap.keptToday
      : end.toDateString() === tomorrow.toDateString()
        ? copy.videoSwap.keptTomorrow
        : longDay.format(end);
  return copy.videoSwap.keptUntil(day, clock.format(end));
}

/**
 * Lo que se dice de una subida que ya terminó. null es que no hay nada que decir, o que ya lo dice otra parte. settled es
 * que el servidor ya terminó con ese video, así que decir que falta que se procese sería falso
 */
export function saidOf(
  upload: VideoUpload,
  settled = false,
): { kind: 'ok' | 'error'; text: string } | null {
  const { outcome, part, durationNote } = upload;
  if (outcome === null) return null;
  if (outcome.kind === 'done') {
    // Si nadie estaba viendo la clase, el servidor ya dice en qué va el video. Lo que falta revisar sí se dice
    if (upload.unattended || settled)
      return durationNote === null ? null : { kind: 'ok', text: durationNote };
    return {
      kind: 'ok',
      text: durationNote === null ? copy.videoDone : `${copy.videoDone} ${durationNote}`,
    };
  }
  const { reason, cancelled, incomplete } = outcome;
  // Cancelarla fue lo que se pidió, así que no va como una falla
  const kind = cancelled ? 'ok' : 'error';
  if (!incomplete) {
    return !cancelled && reason === 'not_configured'
      ? null
      : { kind, text: copy.videoFailed[reason] };
  }
  return {
    kind,
    text:
      !cancelled && reason === 'cannot_resume'
        ? copy.videoFailed.cannot_resume
        : copy.videoIncompleteAfter[cancelled ? 'aborted' : 'failed'](part),
  };
}
