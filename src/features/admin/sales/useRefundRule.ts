// El plazo y lo más que se puede haber visto para pedir una devolución, como están hoy en Configuración. Si no se pueden
// leer no se inventan, y quien los usa enseña los datos sin comparar
import { useEffect, useState } from 'react';
import { adminSettingsApi } from '@/data/admin/settings/api';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { currentValues } from '../settings/rulesForm';

const KEY = 'course_refunds';

export interface RefundRule {
  windowDays: number | null;
  /** El avance tiene que ser menor que esto */
  maxWatchedPercent: number | null;
  /** Con qué reloj se cuentan los días naturales del plazo */
  timeZone: string;
}

/** La que trae la regla al instalarse (20261221000001_course_refunds.sql) */
export const USUAL_ZONE = 'America/Mexico_City';
export const NO_RULE: RefundRule = {
  windowDays: null,
  maxWatchedPercent: null,
  timeZone: USUAL_ZONE,
};

/**
 * Hoy ya vio de más. El servidor revisa el plazo antes que lo visto y contesta solo el primer motivo, así que con el plazo
 * vencido lo visto se compara aquí. Aprobar así pide una nota, y el servidor la rechaza sin ella
 */
export function watchedTooMuchToday(
  row: Pick<RefundQueueRow, 'currentEligible' | 'currentReason' | 'currentWatchedPercent'>,
  { maxWatchedPercent }: RefundRule,
): boolean {
  if (row.currentEligible !== false) return false;
  if (row.currentReason === 'too_much_watched') return true;
  return (
    row.currentReason === 'outside_window' &&
    row.currentWatchedPercent !== null &&
    maxWatchedPercent !== null &&
    row.currentWatchedPercent >= maxWatchedPercent
  );
}

export type ReadSettings = AdminSettingsApi['readSettings'];
const readFromBase: ReadSettings = (keys) => adminSettingsApi.readSettings(keys);

/** La zona guardada, si el navegador la conoce. No es un campo de Configuración, así que se lee de lo guardado */
function zoneOf(stored: unknown): string {
  const zone =
    typeof stored === 'object' && stored !== null
      ? (stored as { timezone?: unknown }).timezone
      : null;
  if (typeof zone !== 'string') return USUAL_ZONE;
  try {
    return new Intl.DateTimeFormat('es-MX', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return USUAL_ZONE;
  }
}

const numberOr = (value: unknown): number | null => (typeof value === 'number' ? value : null);

export function useRefundRule(readSettings: ReadSettings = readFromBase): RefundRule {
  const [rule, setRule] = useState<RefundRule>(NO_RULE);
  useEffect(() => {
    let stopped = false;
    void readSettings([KEY])
      .then((result) => {
        if (stopped || !result.ok) return;
        const values = currentValues(KEY, result.value[KEY]);
        setRule({
          windowDays: numberOr(values.windowDays),
          maxWatchedPercent: numberOr(values.maxWatchedPercent),
          timeZone: zoneOf(result.value[KEY]),
        });
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [readSettings]);
  return rule;
}
