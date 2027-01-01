// El plazo y lo más que se puede haber visto para pedir una devolución, como están hoy en Configuración. Si no se pueden
// leer no se inventan, y quien los usa enseña los datos sin comparar
import { useEffect, useState } from 'react';
import { adminSettingsApi } from '@/data/admin/settings/api';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { currentValues } from '../settings/rulesForm';

const KEY = 'course_refunds';

export interface RefundRule {
  windowDays: number | null;
  /** El avance tiene que ser menor que esto */
  maxWatchedPercent: number | null;
}

export const NO_RULE: RefundRule = { windowDays: null, maxWatchedPercent: null };
export type ReadSettings = AdminSettingsApi['readSettings'];
const readFromBase: ReadSettings = (keys) => adminSettingsApi.readSettings(keys);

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
        });
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [readSettings]);
  return rule;
}
