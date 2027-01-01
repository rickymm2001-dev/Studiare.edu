// Lo que el contenido de un curso no trae y solo lo acompaña. Su slug, para pintar su portada y abrir su página de la tienda, y
// cuántos alumnos tienen acceso. Llega después y si falla no se dice nada, la página sirve igual sin eso. El slug sale de los
// cursos propios, así que el de otro instructor, que abre el administrador, solo se sabe si la lista de donde vino lo manda
import { useEffect, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { studentsOf } from '../home/homeData';

export interface CourseExtras {
  /** null si no se sabe */
  slug: string | null;
  students: { count: number; more: boolean } | null;
}

/** El slug que trae la navegación desde una lista de cursos (state.slug), o null si no trae uno que sirva para una dirección */
function slugOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('slug' in state)) return null;
  const { slug } = state;
  return typeof slug === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? slug : null;
}

export function useCourseExtras(
  api: InstructorApi,
  subjectId: string,
  withStudents: boolean,
  navState: unknown,
): CourseExtras {
  const [found, setSlug] = useState<string | null>(null);
  const [students, setStudents] = useState<CourseExtras['students']>(null);
  useEffect(() => {
    let alive = true;
    void api
      .listSubjects()
      .then((list) => {
        if (alive && list.ok)
          setSlug(list.value.find((course) => course.id === subjectId)?.slug ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, subjectId]);
  useEffect(() => {
    if (!withStudents) return;
    let alive = true;
    void api
      .listAllStudents(subjectId)
      .then((list) => {
        if (!alive || !list.ok) return;
        const { total, more } = studentsOf(list.value.rows, list.value.truncated, new Date());
        setStudents({ count: total, more });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, subjectId, withStudents]);
  return { slug: found ?? slugOf(navState), students };
}
