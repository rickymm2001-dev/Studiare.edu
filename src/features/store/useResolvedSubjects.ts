// El avance que se muestra en Mis cursos y en Inicio. Sale del servidor, y lo que guardó este dispositivo
// (localWatch) lo completa donde el servidor tiene menos o no tiene nada. Así la pantalla sirve igual cuando el
// servidor todavía no cuenta los videos de YouTube, y el avance que el alumno ya veía en el temario no retrocede
import { useMemo } from 'react';
import { usePreferences } from '@/app/preferences';
import type { MySubject } from '@/data/catalog/myCourses';
import { useLocalWatched } from '@/features/video/localWatch';
import { lessonIdsOf, withLocalProgress } from './myCoursesView';

/** Las materias del alumno con el porcentaje visto ya resuelto entre el servidor y este dispositivo */
export function useResolvedSubjects(subjects: readonly MySubject[]): readonly MySubject[] {
  // El perfil abierto en este navegador. Es el mismo id con el que el reproductor guarda lo visto
  const viewerId = usePreferences((state) => state.sessionUserId) ?? '';
  const ids = useMemo(() => lessonIdsOf(subjects), [subjects]);
  const local = useLocalWatched(viewerId, ids);
  return useMemo(() => withLocalProgress(subjects, local), [subjects, local]);
}
