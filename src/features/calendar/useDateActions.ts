// Guardar, mover, pintar, marcar y borrar en el calendario nuevo. Lo que se hace sobre una fecha que ya existe se pinta de
// inmediato y, si el servidor no lo acepta, regresa a como estaba y lo dice. Lo del formulario espera la respuesta, porque ahí
// se corrige. Los cambios van en fila, uno después de otro, y al terminar la fila se vuelve a leer. Cada cambio deja un aviso
// con Deshacer, y deshacer también pasa por el servidor
import { useCallback, useEffect, useRef } from 'react';
import {
  deleteStudentDate,
  saveCalendarDate,
  setCalendarDateDone,
  withdrawNameConsent,
  type CalendarDate,
  type CalendarDateInput,
  type CalendarDateSaveResult,
} from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';
import { isExamKind } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { dismissToast, showToast } from '@/ui/components/toastStore';
import { inputOf } from './dateDraft';
import { failureText, type SaveFailure } from './dateFailure';
import { nameOf } from './dateMarks';
import type { CalendarDatesState } from './useStudentDates';

const text = calendarDatesText.toast;
type Cloud = NonNullable<Awaited<ReturnType<typeof loadCloud>>>;
type Entries = readonly CalendarDate[];
const NO_CLOUD: SaveFailure = { ok: false, reason: 'unavailable' };

/** Lo que se cambia de una fecha sin abrir el formulario */
export type DatePatch = Partial<
  Pick<CalendarDate, 'day' | 'startsAt' | 'endsAt' | 'color' | 'isPrivate'>
>;

export interface DateActions {
  /** Guarda lo del formulario. before es la fecha como estaba, o null si es nueva */
  save: (
    input: CalendarDateInput,
    subjectTitle: string | null,
    before: CalendarDate | null,
  ) => Promise<CalendarDateSaveResult>;
  /** Cambia una fecha en su lugar. said es lo que dice el aviso */
  change: (date: CalendarDate, patch: DatePatch, said: string) => void;
  setDone: (date: CalendarDate, done: boolean) => void;
  remove: (date: CalendarDate) => void;
  /** Deshace lo último, desde el teclado */
  undo: () => void;
  /** Quita el aviso de lo último. Z lo sigue deshaciendo */
  quiet: () => void;
  withdraw: () => Promise<boolean>;
}

/** Por día y, en el mismo día, primero lo de todo el día y luego por hora. Así las manda el servidor */
const inOrder = (entries: Entries): Entries =>
  [...entries].sort(
    (a, b) => a.day.localeCompare(b.day) || (a.startsAt ?? '').localeCompare(b.startsAt ?? ''),
  );
const withEntry =
  (date: CalendarDate) =>
  (entries: Entries): Entries =>
    inOrder([...entries.filter((entry) => entry.id !== date.id), date]);
const withoutEntry =
  (id: string) =>
  (entries: Entries): Entries =>
    entries.filter((entry) => entry.id !== id);

export function useDateActions(
  state: Pick<CalendarDatesState, 'apply' | 'reload'>,
  /** Abre la edición, para aceptar lo que falta */
  onFix: (date: CalendarDate) => void,
): DateActions {
  const { apply, reload } = state;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const toast = useRef<number | null>(null);
  const lastUndo = useRef<(() => void) | null>(null);
  const quiet = useCallback(() => {
    if (toast.current !== null) dismissToast(toast.current);
    toast.current = null;
  }, []);
  // Un aviso de esta pantalla no se queda con Deshacer en otra, donde ya no se vería qué cambió
  useEffect(() => quiet, [quiet]);

  const enqueue = <T>(work: (cloud: Cloud | null) => Promise<T>): Promise<T> => {
    waiting.current += 1;
    const next = queue.current.then(async () => {
      try {
        return await work(await loadCloud().catch(() => null));
      } finally {
        waiting.current -= 1;
        // Con más en la fila, leer ahora traería algo de antes de esos cambios
        if (waiting.current === 0) reload();
      }
    });
    queue.current = next.catch(() => undefined);
    return next;
  };

  const say = (message: string, action?: { label: string; onSelect: () => void }) => {
    quiet();
    toast.current = showToast(action ? { text: message, action } : { text: message });
  };
  const undo = () => {
    const last = lastUndo.current;
    lastUndo.current = null;
    if (last) last();
    else say(text.nothingToUndo);
  };
  const tell = (message: string, back: (() => void) | null) => {
    lastUndo.current = back;
    say(message, back ? { label: text.undo, onSelect: undo } : undefined);
  };
  const fail = (result: SaveFailure, date: CalendarDate) => {
    const fixable = result.problem === 'consent_required' || result.problem === 'notice_required';
    say(
      failureText(result, date.kind),
      fixable
        ? {
            label: calendarDatesText.detail.edit,
            onSelect: () => {
              onFix(date);
            },
          }
        : undefined,
    );
  };

  /** Manda next y, si no se pudo, regresa a before */
  const replace = (before: CalendarDate, next: CalendarDate, said: string, back: boolean) => {
    apply(withEntry(next));
    void enqueue(async (cloud) => {
      const result = cloud ? await saveCalendarDate(cloud, inputOf(next)) : NO_CLOUD;
      if (result.ok) {
        // Un pendiente hecho que pasó por otro tipo perdió la marca en la base
        if (cloud && next.doneAt !== null && before.doneAt === null) {
          await setCalendarDateDone(cloud, next.id, true);
        }
        tell(
          said,
          back
            ? () => {
                replace(next, before, text.undone, false);
              }
            : null,
        );
        return;
      }
      apply(withEntry(before));
      fail(result, before);
    });
  };

  const check = (date: CalendarDate, done: boolean, said: string, back: boolean) => {
    const next = { ...date, doneAt: done ? new Date().toISOString() : null };
    apply(withEntry(next));
    void enqueue(async (cloud) => {
      const result = cloud ? await setCalendarDateDone(cloud, date.id, done) : NO_CLOUD;
      if (result.ok) {
        tell(
          said,
          back
            ? () => {
                check(next, !done, text.undone, false);
              }
            : null,
        );
        return;
      }
      apply(withEntry(date));
      fail(result, date);
    });
  };

  /** Borra. Con back también se puede deshacer */
  const erase = (date: CalendarDate, said: string, back: boolean) => {
    apply(withoutEntry(date.id));
    void enqueue(async (cloud) => {
      const result = cloud ? await deleteStudentDate(cloud, date.id) : NO_CLOUD;
      // Si ya no estaba, quedó como se quería
      if (result.ok || result.reason === 'not_found') {
        tell(
          said,
          back
            ? () => {
                restore(date);
              }
            : null,
        );
        return;
      }
      apply(withEntry(date));
      fail(result, date);
    });
  };

  /** Vuelve a crear una borrada. Regresa con otro id, porque la anterior ya no existe */
  const restore = (date: CalendarDate) => {
    void enqueue(async (cloud) => {
      const input = { ...inputOf(date), id: null };
      let result = cloud ? await saveCalendarDate(cloud, input) : NO_CLOUD;
      const unshared =
        cloud !== null &&
        !result.ok &&
        (result.problem === 'consent_required' || result.problem === 'notice_required');
      // Ya no se puede compartir. Se regresa solo para él, porque lo peor sería perderla
      if (cloud && unshared) result = await saveCalendarDate(cloud, { ...input, share: false });
      if (!result.ok) {
        fail(result, date);
        return;
      }
      if (cloud && result.id !== null && date.doneAt !== null) {
        await setCalendarDateDone(cloud, result.id, true);
      }
      if (result.id !== null) {
        apply(withEntry({ ...date, id: result.id, isPrivate: date.isPrivate || unshared }));
      }
      const name = nameOf(date);
      tell(unshared ? text.restoredPrivate(name) : text.restored(name), null);
    });
  };

  return {
    save: (input, subjectTitle, before) =>
      enqueue(async (cloud) => {
        const result = cloud ? await saveCalendarDate(cloud, input) : NO_CLOUD;
        if (!result.ok || result.id === null) return result;
        const { share, acceptName: _accepted, ...fields } = input;
        const saved: CalendarDate = {
          ...fields,
          id: result.id,
          subjectTitle,
          isPrivate: !(share && isExamKind(input.kind)),
          doneAt: input.kind === 'pending' ? (before?.doneAt ?? null) : null,
        };
        apply(withEntry(saved));
        const name = nameOf(saved);
        tell(
          before ? text.saved(name) : text.created(name),
          before
            ? () => {
                replace(saved, before, text.undone, false);
              }
            : () => {
                erase(saved, text.undone, false);
              },
        );
        return result;
      }),
    change: (date, patch, said) => {
      replace(date, { ...date, ...patch }, said, true);
    },
    setDone: (date, done) => {
      const name = nameOf(date);
      check(date, done, done ? text.markedDone(name) : text.markedOpen(name), true);
    },
    remove: (date) => {
      erase(date, text.removed(nameOf(date)), true);
    },
    undo,
    quiet,
    withdraw: () =>
      enqueue(async (cloud) => {
        const result = cloud ? await withdrawNameConsent(cloud) : NO_CLOUD;
        say(result.ok ? studentDatesText.calendar.consent.withdrawn : failureText(result));
        return result.ok;
      }),
  };
}
