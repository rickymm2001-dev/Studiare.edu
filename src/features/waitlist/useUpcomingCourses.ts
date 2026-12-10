// Lee los cursos próximos una vez. Sin servidor o con un fallo, una lista vacía
import { useEffect, useState } from 'react';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { defaultLoadUpcoming, type LoadUpcoming } from './loaders';

export function useUpcomingCourses(load: LoadUpcoming = defaultLoadUpcoming): UpcomingCourse[] {
  const [courses, setCourses] = useState<UpcomingCourse[]>([]);
  useEffect(() => {
    let stopped = false;
    load().then(
      (found) => {
        if (!stopped) setCourses(found);
      },
      () => undefined,
    );
    return () => {
      stopped = true;
    };
  }, [load]);
  return courses;
}
