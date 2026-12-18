// Contrato de las funciones y las reglas del administrador (migración 20270121000005_admin_settings_panel.sql). Leer va
// directo a platform_settings, que todos leen. Escribir va por dos funciones acotadas de la base, que piden admin y dejan
// su renglón en la bitácora
import type { StoredFlags } from '@/config/featureFlags';
import type { CourseAdminFailure, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { RuleKey, RuleValue } from './rules';

/**
 * El resultado de una escritura. unavailable es que el servidor todavía no tiene la función (la migración no se ha
 * aplicado). La pantalla lo dice claro y deja todo en lectura, sin romperse. Leer no pasa por esas funciones
 */
export type SettingsResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: CourseAdminFailure; message?: string }
  | { ok: false; reason: 'unavailable' };

/** El valor guardado de cada clave pedida. null es que la base no tiene esa clave */
export type SettingValues = Record<string, unknown>;

export type RulePatch = Record<string, RuleValue>;

export interface AdminSettingsApi {
  /** Las banderas que el servidor tiene guardadas. null es que no hay ninguna y valen las de fábrica */
  readFlags: () => Promise<CourseAdminResult<StoredFlags | null>>;
  /** Prende o apaga una bandera. Devuelve las banderas como quedaron */
  setFlag: (flag: string, enabled: boolean) => Promise<SettingsResult<StoredFlags>>;
  readSettings: (keys: readonly string[]) => Promise<CourseAdminResult<SettingValues>>;
  /** Cambia campos de una regla. Devuelve la regla como quedó */
  updateSetting: (
    key: RuleKey,
    patch: RulePatch,
  ) => Promise<SettingsResult<Record<string, unknown>>>;
}
