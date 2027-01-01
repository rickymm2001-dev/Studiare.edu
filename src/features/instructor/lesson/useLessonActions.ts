// Lo que se hace con una clase desde su propia pantalla. Son las mismas acciones de la página del curso (course/courseActions.ts),
// para usar sus mismas preguntas antes de esconder, borrar o mover. Avisa, y vuelve a leer la clase y el curso
import { useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import {
  SERVER_UPDATE_NEEDED,
  type InstructorResult,
  type SubjectTree,
} from '@/data/instructor/instructorApi';
import {
  keepFocus,
  screenName,
  type Act,
  type Attempt,
  type CourseActions,
} from '../course/courseActions';
import { statusSaid } from '../course/statusSaid';
import { failureOf, failureText, text, type Failure } from '../instructorState';
import type { ScreenSaid } from './ScreenNote';

export function useLessonActions({
  api,
  tree,
  needsApproval,
  onSaid,
  reload,
  onRemoved,
}: {
  api: InstructorApi;
  /** null si el curso no se pudo leer */
  tree: SubjectTree | null;
  needsApproval: boolean;
  onSaid: (said: ScreenSaid) => void;
  reload: () => void;
  /** La clase se borró y esta pantalla ya no tiene qué mostrar */
  onRemoved: () => void;
}): CourseActions {
  const [busy, setBusy] = useState(false);

  const attemptWith = async <T>(
    run: () => Promise<InstructorResult<T>>,
    okText: string | ((value: T) => string),
    explain: (failure: Failure) => string,
  ): Promise<string | null> => {
    const before = document.activeElement;
    setBusy(true);
    const result = await run();
    setBusy(false);
    if (!result.ok) {
      // Como no cambió nada, el foco regresa a donde estaba. Si era el botón de una pregunta que ya se cerró, ella lo regresó a lo
      // que la abrió, y si eso tampoco está, pasa al nombre de la clase
      keepFocus(before, screenName);
      return explain(failureOf(result));
    }
    onSaid({ kind: 'ok', text: typeof okText === 'string' ? okText : okText(result.value) });
    reload();
    return null;
  };
  const attempt: Attempt = (run, okText) => attemptWith(run, okText, failureText);
  const saying = (message: string | null): boolean => {
    if (message !== null) onSaid({ kind: 'error', text: message });
    return message === null;
  };
  const act: Act = async (run, okText) => saying(await attempt(run, okText));
  /** Algo que el servidor de hoy todavía no sabe hacer se dice claro */
  const orUpdate = (needed: string) => (failure: Failure) =>
    failure.hint === SERVER_UPDATE_NEEDED ? needed : failureText(failure);

  return {
    busy,
    needsApproval,
    act,
    attempt,
    setStatus: (kind, id, status) =>
      act(
        () => api.setStatus(kind, id, status),
        (now) => statusSaid(kind, now),
      ),
    withdraw: (kind, id) => {
      void attemptWith(
        () => api.withdrawFromApproval(kind, id),
        text.statusSaid[kind].withdrawn,
        orUpdate(text.withdrawUpdateNeeded),
      ).then(saying);
    },
    remove: async (kind, id) => {
      const result = await api.deleteItem(kind, id);
      if (!result.ok) return failureText(failureOf(result));
      // Los archivos de lo borrado salen del cubo. Si falla, quedan pendientes y salen en el próximo
      void api.sweepLessonFiles();
      onRemoved();
      return null;
    },
    moveLesson: (lessonId, unitId) =>
      attemptWith(
        () => api.moveLesson(lessonId, unitId),
        text.move.lessonMoved(tree?.blocks.find((block) => block.id === unitId)?.title ?? ''),
        orUpdate(text.move.updateNeeded),
      ),
    // Varias a la vez solo se pasan desde la página del curso
    moveLessons: () => Promise.resolve({ moved: 0, said: '', good: false }),
    reload,
  };
}
