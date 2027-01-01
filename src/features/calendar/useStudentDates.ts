// Las fechas importantes del alumno para el Calendario. Con conexión se leen del servidor. Sin conexión, o mientras llegan,
// se queda lo último que este equipo conoce de la cuenta. dates trae los cuatro tipos de siempre, que es lo que leen Inicio y
// la sección de antes, y entries trae todo, también los pendientes
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { acceptNoticeEverywhere } from '@/app/acceptNotice';
import { useCloud } from '@/app/cloudState';
import {
  isStudentDate,
  loadCalendarDates,
  loadNameConsent,
  loadNoticeAccepted,
  readCachedDates,
  writeCachedDates,
  type CachedDates,
  type CalendarDate,
  type CalendarDatesResult,
  type NameConsentResult,
  type NoticeAcceptedResult,
  type StudentDate,
  type StudentDatesFailure,
} from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';
import { useDataApi } from '@/data/context';
import type { User } from '@/data/schemas/people';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';

export interface StudentDatesState {
  dates: readonly StudentDate[];
  /** Desde cuándo aceptó que el instructor vea su nombre completo. null si no lo ha aceptado, o si no se sabe */
  consentedAt: string | null;
  /** Aceptó el aviso de privacidad vigente. false también mientras no se sabe */
  noticeAccepted: boolean;
  /** Acepta el aviso vigente. true si el servidor ya lo tiene */
  acceptNotice: () => Promise<boolean>;
  online: boolean;
  /** Todavía no contesta el servidor por primera vez */
  loading: boolean;
  /** Por qué no se pudo leer la última vez. Las fechas son las últimas conocidas */
  failure: StudentDatesFailure | null;
  reload: () => void;
}

type Entries = readonly CalendarDate[];

export interface CalendarDatesState extends StudentDatesState {
  /** Todas las fechas, también los pendientes, con título, horas, color y hecho */
  entries: Entries;
  /** La base ya guarda lo del calendario nuevo. null mientras no se sabe */
  details: boolean | null;
  /** Pinta un cambio sin esperar al servidor. Quien lo usa vuelve a leer al terminar */
  apply: (change: (entries: Entries) => Entries) => void;
}

/** Si ahora se puede guardar. Sin conexión, sin las funciones en el servidor, sin sesión o en otro equipo no hay cómo */
export const canSaveDates = ({
  online,
  loading,
  failure,
}: Pick<StudentDatesState, 'online' | 'loading' | 'failure'>): boolean =>
  online && !loading && (failure === null || failure === 'failed');

interface Loaded {
  viewerId: string;
  entries: Entries;
  details: boolean | null;
  consentedAt: string | null;
  noticeAccepted: boolean;
  failure: StudentDatesFailure | null;
}

const NOTHING: CachedDates = { dates: [], details: null };

/** Las fechas, la aceptación del nombre y la del aviso, juntas. Sin nube no hay ninguna */
async function loadAll(): Promise<[CalendarDatesResult, NameConsentResult, NoticeAcceptedResult]> {
  const cloud = await loadCloud();
  if (!cloud) {
    return [
      { ok: false, reason: 'unavailable' },
      { ok: false, reason: 'unavailable' },
      { ok: false },
    ];
  }
  return Promise.all([loadCalendarDates(cloud), loadNameConsent(cloud), loadNoticeAccepted(cloud)]);
}

/** Con enabled en false no lee nada, ni del servidor ni de este equipo */
export function useStudentDates(viewer: User, enabled: boolean): CalendarDatesState {
  const viewerId = viewer.id;
  const api = useDataApi();
  const cloudState = useCloud((store) => store.state);
  const online = useOnlineStatus();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  /** La lectura que vale. Un cambio pintado deja sin efecto la que venga en camino, que es de antes del cambio */
  const reading = useRef(0);
  const cached = useMemo(
    () => (enabled ? readCachedDates(viewerId) : NOTHING),
    [enabled, viewerId],
  );
  useEffect(() => {
    if (!enabled || !online) return undefined;
    let stopped = false;
    reading.current += 1;
    const own = reading.current;
    void loadAll().then(([result, consent, notice]) => {
      if (stopped || reading.current !== own) return;
      if (result.ok) {
        writeCachedDates(viewerId, result.dates, result.details);
        setLoaded({
          viewerId,
          entries: result.dates,
          details: result.details,
          consentedAt: consent.ok ? consent.acceptedAt : null,
          noticeAccepted: notice.ok && notice.accepted,
          failure: !consent.ok ? consent.reason : notice.ok ? null : 'failed',
        });
        return;
      }
      setLoaded((before) => {
        const known = before?.viewerId === viewerId ? before : null;
        const last = known ? null : readCachedDates(viewerId);
        return {
          viewerId,
          entries: known?.entries ?? last?.dates ?? [],
          details: known?.details ?? last?.details ?? null,
          consentedAt: known?.consentedAt ?? null,
          noticeAccepted: known?.noticeAccepted ?? false,
          failure: result.reason,
        };
      });
    });
    return () => {
      stopped = true;
    };
  }, [enabled, online, tick, viewerId]);
  // Lo leído de otra cuenta nunca se muestra
  const current = loaded?.viewerId === viewerId ? loaded : null;
  const isLoaded = current !== null;
  const apply = useCallback(
    (change: (entries: Entries) => Entries) => {
      // Antes de la primera respuesta no hay qué cambiar, y esa lectura tiene que llegar
      if (!isLoaded) return;
      reading.current += 1;
      setLoaded((before) =>
        before?.viewerId === viewerId ? { ...before, entries: change(before.entries) } : before,
      );
    },
    [isLoaded, viewerId],
  );
  const entries = current?.entries ?? cached.dates;
  const dates = useMemo(() => entries.filter(isStudentDate), [entries]);
  const acceptNotice = async (): Promise<boolean> => {
    try {
      await acceptNoticeEverywhere(api, viewer, cloudState);
      // Se vuelve a leer, porque quien decide es lo que quedó en el servidor
      const cloud = await loadCloud();
      const notice = cloud ? await loadNoticeAccepted(cloud) : null;
      if (!notice?.ok || !notice.accepted) return false;
      setLoaded((before) =>
        before?.viewerId === viewerId ? { ...before, noticeAccepted: true } : before,
      );
      return true;
    } catch {
      return false;
    }
  };
  return {
    dates,
    entries,
    details: current?.details ?? cached.details,
    apply,
    consentedAt: current?.consentedAt ?? null,
    noticeAccepted: current?.noticeAccepted ?? false,
    acceptNotice,
    online,
    loading: enabled && online && current === null,
    failure: current?.failure ?? null,
    reload: () => {
      setTick((value) => value + 1);
    },
  };
}
