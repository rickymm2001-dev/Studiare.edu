// Las fechas importantes del alumno para el Calendario. Con conexión se leen del servidor. Sin conexión, o mientras llegan,
// se queda lo último que este equipo conoce de la cuenta
import { useEffect, useMemo, useState } from 'react';
import {
  loadMyStudentDates,
  loadNameConsent,
  readCachedDates,
  writeCachedDates,
  type NameConsentResult,
  type StudentDate,
  type StudentDatesFailure,
  type StudentDatesResult,
} from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';

export interface StudentDatesState {
  dates: readonly StudentDate[];
  /** Desde cuándo aceptó que el instructor vea su nombre completo. null si no lo ha aceptado, o si no se sabe */
  consentedAt: string | null;
  online: boolean;
  /** Todavía no contesta el servidor por primera vez */
  loading: boolean;
  /** Por qué no se pudo leer la última vez. Las fechas son las últimas conocidas */
  failure: StudentDatesFailure | null;
  reload: () => void;
}

interface Loaded {
  viewerId: string;
  dates: readonly StudentDate[];
  consentedAt: string | null;
  failure: StudentDatesFailure | null;
}

/** Las fechas y la aceptación del nombre, juntas. Sin nube no hay ninguna de las dos */
async function loadBoth(): Promise<[StudentDatesResult, NameConsentResult]> {
  const cloud = await loadCloud();
  if (!cloud) {
    return [
      { ok: false, reason: 'unavailable' },
      { ok: false, reason: 'unavailable' },
    ];
  }
  return Promise.all([loadMyStudentDates(cloud), loadNameConsent(cloud)]);
}

/** Con enabled en false no lee nada, ni del servidor ni de este equipo */
export function useStudentDates(viewerId: string, enabled: boolean): StudentDatesState {
  const online = useOnlineStatus();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  const cached = useMemo(() => (enabled ? readCachedDates(viewerId) : []), [enabled, viewerId]);
  useEffect(() => {
    if (!enabled || !online) return undefined;
    let stopped = false;
    void loadBoth().then(([result, consent]) => {
      if (stopped) return;
      if (result.ok) {
        writeCachedDates(viewerId, result.dates);
        setLoaded({
          viewerId,
          dates: result.dates,
          consentedAt: consent.ok ? consent.acceptedAt : null,
          failure: consent.ok ? null : consent.reason,
        });
        return;
      }
      setLoaded((before) => ({
        viewerId,
        dates: before?.viewerId === viewerId ? before.dates : readCachedDates(viewerId),
        consentedAt: before?.viewerId === viewerId ? before.consentedAt : null,
        failure: result.reason,
      }));
    });
    return () => {
      stopped = true;
    };
  }, [enabled, online, tick, viewerId]);
  // Lo leído de otra cuenta nunca se muestra
  const current = loaded?.viewerId === viewerId ? loaded : null;
  return {
    dates: current?.dates ?? cached,
    consentedAt: current?.consentedAt ?? null,
    online,
    loading: enabled && online && current === null,
    failure: current?.failure ?? null,
    reload: () => {
      setTick((value) => value + 1);
    },
  };
}
