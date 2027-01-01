// Las acciones de estudio de una clase, en un solo lugar. El panel de Tarjetas y el de Apuntes las usan hoy, y la
// transcripción las usará después (docs/CLASE_COMO_CENTRO.md). Son funciones sueltas sobre los casos de uso de
// lessonStudy, sin React, para que quien las llame no necesite saber de mazos ni de apuntes.
//
// addNoteLine escribe en el apunte guardado. Si el editor de Apuntes está abierto, él conserva su propia copia de
// las líneas y la siguiente vez que guarde pisaría la línea nueva. Quien llame con el editor abierto debe volver a
// montarlo, o escribir por el editor
import { useMemo } from 'react';
import type { DataApi } from '@/data/context';
import { newId } from '@/data/ids';
import type { User } from '@/data/schemas/people';
import {
  ensureLessonOutline,
  saveLessonCard,
  setMoment,
  type LessonContext,
  type LessonMoment,
  type SaveResult,
} from '@/data/usecases/lessonStudy';
import { OutlineConflictError, saveOutline } from '@/data/usecases/outlines';
import type { NoteDraft } from '@/data/usecases/manualDecks';
import { OUTLINE_LIMITS } from '@/engines/outline';

type Api = Pick<DataApi, 'repos'>;
type Actor = Pick<User, 'id'>;

export type AddLineResult = { ok: true; nodeId: string } | { ok: false };

export interface LessonStudyActions {
  /** Una tarjeta nueva en el mazo de la clase, con el minuto si lo hay */
  addCard: (draft: NoteDraft, at: LessonMoment | null) => Promise<SaveResult>;
  /** Una línea nueva al final del apunte de la clase, con su minuto si lo hay */
  addNoteLine: (text: string, at: LessonMoment | null) => Promise<AddLineResult>;
}

export function createLessonStudyActions(
  api: Api,
  user: Actor,
  context: LessonContext,
): LessonStudyActions {
  return {
    addCard: (draft, at) => saveLessonCard(api, user, context, draft, at),
    addNoteLine: async (text, at) => {
      const clean = text.trim().slice(0, OUTLINE_LIMITS.maxFieldLength);
      if (clean === '') return { ok: false };
      const nodeId = newId();
      // Dos intentos. Si otra ventana guardó entre la lectura y la escritura, el segundo parte de lo nuevo
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const outline = await ensureLessonOutline(api, user, context);
          await saveOutline(api, user, {
            outlineId: outline.id,
            nodes: [...outline.nodes, { id: nodeId, text: clean, children: [] }],
            expectedUpdatedAt: outline.updatedAt,
          });
          if (at) await setMoment(api, user, outline.id, nodeId, at);
          return { ok: true, nodeId };
        } catch (error) {
          if (!(error instanceof OutlineConflictError)) return { ok: false };
        }
      }
      return { ok: false };
    },
  };
}

/** Las acciones de la clase. Cambian solo si cambia la base, el alumno o la clase */
export function useLessonStudyActions(
  repos: DataApi['repos'],
  user: Actor,
  context: LessonContext,
): LessonStudyActions {
  const { lessonId, blockId, courseTitle, lessonTitle, subjectName } = context;
  return useMemo(
    () =>
      createLessonStudyActions(
        { repos },
        { id: user.id },
        {
          lessonId,
          blockId,
          courseTitle,
          lessonTitle,
          subjectName,
        },
      ),
    [repos, user.id, lessonId, blockId, courseTitle, lessonTitle, subjectName],
  );
}
