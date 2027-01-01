// Las materias del catálogo para el formulario de una fecha
import { useEffect, useState } from 'react';
import { loadDateSubjects, type DateSubject } from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';

export interface DateSubjects {
  /** null mientras llegan */
  subjects: DateSubject[] | null;
  /** No se pudieron leer */
  failed: boolean;
  retry: () => void;
}

export function useDateSubjects(online: boolean): DateSubjects {
  const [state, setState] = useState<{ subjects: DateSubject[] | null; failed: boolean }>({
    subjects: null,
    failed: false,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!online) return undefined;
    let stopped = false;
    void loadCloud()
      .then((cloud) => (cloud ? loadDateSubjects(cloud) : ({ ok: false } as const)))
      .then((result) => {
        if (stopped) return;
        setState((before) =>
          result.ok
            ? { subjects: result.subjects, failed: false }
            : { subjects: before.subjects, failed: before.subjects === null },
        );
      });
    return () => {
      stopped = true;
    };
  }, [online, tick]);
  return {
    ...state,
    retry: () => {
      setTick((value) => value + 1);
    },
  };
}
