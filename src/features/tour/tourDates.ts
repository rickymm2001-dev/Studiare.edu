// Cómo están las fechas del alumno, para que el capítulo del Calendario solo enseñe lo que de verdad puede hacer. Con la
// bandera studentDates apagada no se pregunta nada. Encendida, arranca con lo último que este equipo supo de la cuenta y
// lo confirma con el servidor, que es quien dice si ya guarda título y color. Solo lee
import { useEffect, useState } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import { loadCalendarDates, readCachedDates } from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';
import type { TourDates } from './chapters';

const datesOf = (details: boolean | null): TourDates =>
  details === null ? 'off' : details ? 'rich' : 'basic';

export function useTourDates(userId: string): TourDates {
  const enabled = isFeatureEnabled('studentDates');
  const [dates, setDates] = useState<TourDates>(() =>
    enabled ? datesOf(readCachedDates(userId).details) : 'off',
  );
  useEffect(() => {
    if (!enabled) return undefined;
    const stop = new AbortController();
    void (async () => {
      const cloud = await loadCloud();
      if (!cloud) return;
      const result = await loadCalendarDates(cloud);
      if (stop.signal.aborted) return;
      if (result.ok) setDates(datesOf(result.details));
      // Sin las funciones en el servidor no hay cómo guardar. Con otra falla se queda lo último conocido
      else if (result.reason === 'unavailable') setDates('off');
    })().catch(() => {
      // Sin conexión se queda lo último conocido
    });
    return () => {
      stop.abort();
    };
  }, [enabled]);
  return dates;
}
