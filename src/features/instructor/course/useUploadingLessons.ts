// Qué clases están subiendo su video desde su editor en esta página. Mientras sube, el servidor todavía no sabe de ese video y
// dice que falta. Con esto el renglón y el resumen dicen que se está subiendo. El editor no avisa al curso cuando empieza, así
// que se sabe por la función con la que sube, y por eso las clases reciben la api que sale de aquí
import { useMemo, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { SubjectTree } from '@/data/instructor/instructorApi';

/** sent es que ya llegó completo y falta volver a leer el curso para saber en qué va */
type Step = 'sending' | 'sent';

export function useUploadingLessons(api: InstructorApi, tree: SubjectTree) {
  const [steps, setSteps] = useState<ReadonlyMap<string, Step>>(new Map());
  // El curso recién leído ya trae lo que llegó. Lo que sigue subiendo se queda
  const [read, setRead] = useState(tree);
  if (read !== tree) {
    setRead(tree);
    setSteps(new Map([...steps].filter(([, step]) => step === 'sending')));
  }
  const watched = useMemo<InstructorApi>(() => {
    const mark = (lessonId: string, step: Step | null) => {
      setSteps((before) => {
        const next = new Map(before);
        if (step === null) next.delete(lessonId);
        else next.set(lessonId, step);
        return next;
      });
    };
    return {
      ...api,
      uploadLessonVideo: async (input) => {
        mark(input.lessonId, 'sending');
        try {
          const result = await api.uploadLessonVideo(input);
          mark(input.lessonId, result.ok ? 'sent' : null);
          return result;
        } catch (error) {
          mark(input.lessonId, null);
          throw error;
        }
      },
    };
  }, [api]);
  return { api: watched, uploading: new Set(steps.keys()) as ReadonlySet<string> };
}
