// Las fechas importantes del alumno para el Calendario. Con conexión se leen del servidor. Sin conexión, o mientras llegan,
// se queda lo último que este equipo conoce de la cuenta
import { useEffect, useMemo, useState } from 'react';
import { acceptNoticeEverywhere } from '@/app/acceptNotice';
import { useCloud } from '@/app/cloudState';
import {
  loadMyStudentDates,
  loadNameConsent,
  loadNoticeAccepted,
  readCachedDates,
  writeCachedDates,
  type NameConsentResult,
  type NoticeAcceptedResult,
  type StudentDate,
  type StudentDatesFailure,
  type StudentDatesResult,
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

/** Si ahora se puede guardar. Sin conexión, sin las funciones en el servidor, sin sesión o en otro equipo no hay cómo */
export const canSaveDates = ({
  online,
  loading,
  failure,
}: Pick<StudentDatesState, 'online' | 'loading' | 'failure'>): boolean =>
  online && !loading && (failure === null || failure === 'failed');

interface Loaded {
  viewerId: string;
  dates: readonly StudentDate[];
  consentedAt: string | null;
  noticeAccepted: boolean;
  failure: StudentDatesFailure | null;
}

/** Las fechas, la aceptación del nombre y la del aviso, juntas. Sin nube no hay ninguna */
async function loadAll(): Promise<[StudentDatesResult, NameConsentResult, NoticeAcceptedResult]> {
  const cloud = await loadCloud();
  if (!cloud) {
    return [
      { ok: false, reason: 'unavailable' },
      { ok: false, reason: 'unavailable' },
      { ok: false },
    ];
  }
  return Promise.all([
    loadMyStudentDates(cloud),
    loadNameConsent(cloud),
    loadNoticeAccepted(cloud),
  ]);
}

/** Con enabled en false no lee nada, ni del servidor ni de este equipo */
export function useStudentDates(viewer: User, enabled: boolean): StudentDatesState {
  const viewerId = viewer.id;
  const api = useDataApi();
  const cloudState = useCloud((store) => store.state);
  const online = useOnlineStatus();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  const cached = useMemo(() => (enabled ? readCachedDates(viewerId) : []), [enabled, viewerId]);
  useEffect(() => {
    if (!enabled || !online) return undefined;
    let stopped = false;
    void loadAll().then(([result, consent, notice]) => {
      if (stopped) return;
      if (result.ok) {
        writeCachedDates(viewerId, result.dates);
        setLoaded({
          viewerId,
          dates: result.dates,
          consentedAt: consent.ok ? consent.acceptedAt : null,
          noticeAccepted: notice.ok && notice.accepted,
          failure: !consent.ok ? consent.reason : notice.ok ? null : 'failed',
        });
        return;
      }
      setLoaded((before) => ({
        viewerId,
        dates: before?.viewerId === viewerId ? before.dates : readCachedDates(viewerId),
        consentedAt: before?.viewerId === viewerId ? before.consentedAt : null,
        noticeAccepted: before?.viewerId === viewerId && before.noticeAccepted,
        failure: result.reason,
      }));
    });
    return () => {
      stopped = true;
    };
  }, [enabled, online, tick, viewerId]);
  // Lo leído de otra cuenta nunca se muestra
  const current = loaded?.viewerId === viewerId ? loaded : null;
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
    dates: current?.dates ?? cached,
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
