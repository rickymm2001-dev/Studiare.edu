// El nombre, la descripción y la duración de una clase mientras se escriben. Los usa su formulario en el renglón del curso y la
// pantalla de la clase, donde la barra de guardar se ve desde cualquier pestaña
import { useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { LessonDetail } from '@/data/instructor/instructorApi';
import {
  failureOf,
  failureText,
  minutesToSeconds,
  secondsToMinutes,
  text,
} from '../instructorState';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { LESSON_MAX_MINUTES } from './lessonVideo';

export type LessonSave =
  { ok: true } | { ok: false; text: string; field: 'title' | 'minutes' | null };

export function useLessonData(api: InstructorApi, lesson: LessonDetail) {
  const [title, setTitle] = useState(lesson.title);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [description, setDescription] = useState(lesson.description);
  const savedMinutes = secondsToMinutes(lesson.durationSeconds);
  const [minutes, setMinutes] = useState(savedMinutes);
  const [minutesError, setMinutesError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // La duración también cambia cuando el servidor pone un video nuevo. Cuando cambia afuera, el campo muestra la nueva y no la que
  // había al abrir, para que guardar el nombre no la regrese a la anterior
  const [shownDuration, setShownDuration] = useState(lesson.durationSeconds);
  if (shownDuration !== lesson.durationSeconds) {
    setShownDuration(lesson.durationSeconds);
    setMinutes(savedMinutes);
    setMinutesError(null);
  }
  const dirty =
    title.trim() !== lesson.title ||
    description.trim() !== lesson.description ||
    minutes.trim() !== savedMinutes;
  // Salir con el nombre, la descripción o la duración a medio cambiar pide confirmación
  useUnsavedChanges(dirty);

  const save = async (): Promise<LessonSave> => {
    const unnamed = title.trim() === '' ? text.lessonScreen.titleNeeded : null;
    setTitleError(unnamed);
    if (unnamed !== null) return { ok: false, text: unnamed, field: 'title' };
    // Si los minutos no se tocaron, se conservan los segundos exactos que ya había (los que midió el servidor).
    // Así guardar el nombre no redondea la duración ni rechaza la de un video de menos de un minuto
    const untouched = minutes.trim() === savedMinutes;
    const typed = minutesToSeconds(minutes, LESSON_MAX_MINUTES);
    if (!untouched && typed === null) {
      const problem = text.hints.invalid_duration ?? '';
      setMinutesError(problem);
      return { ok: false, text: problem, field: 'minutes' };
    }
    setMinutesError(null);
    setBusy(true);
    const result = await api.updateLesson(
      lesson.id,
      title.trim(),
      description.trim(),
      untouched ? lesson.durationSeconds : typed === 'empty' ? null : typed,
    );
    setBusy(false);
    return result.ok
      ? { ok: true }
      : { ok: false, text: failureText(failureOf(result)), field: null };
  };

  return {
    title,
    setTitle: (value: string) => {
      setTitle(value);
      if (value.trim() !== '') setTitleError(null);
    },
    titleError,
    description,
    setDescription,
    minutes,
    setMinutes,
    minutesError,
    busy,
    dirty,
    save,
    discard: () => {
      setTitle(lesson.title);
      setTitleError(null);
      setDescription(lesson.description);
      setMinutes(savedMinutes);
      setMinutesError(null);
    },
  };
}

export type LessonDraft = ReturnType<typeof useLessonData>;
