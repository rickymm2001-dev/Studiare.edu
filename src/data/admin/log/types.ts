// Contrato de la bitácora global del administrador (migración 20270121000005_admin_settings_panel.sql). Solo lectura.
// La bitácora solo se agrega, aquí nada la edita ni la borra
import type { CourseAdminFailure, Page } from '@/data/admin/courses/courseAdminApi';

/** Los tipos por los que se filtra. Son los de admin_action_group en la base */
export const ACTION_GROUPS = [
  'prices',
  'coupons',
  'royalty',
  'commissions',
  'settings',
  'access',
  'roles',
  'accounts',
  'content',
  'other',
] as const;
export type ActionGroup = (typeof ACTION_GROUPS)[number];

/** De dónde sale el renglón. La bitácora del panel, los cambios de rol o los de promotores */
export type ActionSource = 'panel' | 'role' | 'promoter';

/**
 * unavailable es que el servidor todavía no tiene la función (la migración no se ha aplicado). La pantalla lo dice claro,
 * sin romper el tablero
 */
export type ActionLogResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: CourseAdminFailure; message?: string }
  | { ok: false; reason: 'unavailable' };

/** Los filtros como los escribe el admin. null y un texto vacío son sin filtro. Las fechas van como AAAA-MM-DD */
export interface ActionLogFilters {
  group: ActionGroup | null;
  from: string;
  to: string;
}

export const NO_LOG_FILTERS: ActionLogFilters = { group: null, from: '', to: '' };

export interface ActionLogEntry {
  at: string;
  source: ActionSource;
  action: string;
  group: ActionGroup;
  /** Quién lo hizo, por su alias. null si la cuenta ya no existe o lo hizo el sistema */
  actorAlias: string | null;
  actorRole: string | null;
  /** Sobre qué persona, por su alias */
  targetAlias: string | null;
  /** Sobre qué cosa, con nombre. El código de un cupón, el título de un curso, el nombre de una función */
  targetLabel: string | null;
  targetId: string | null;
  detail: Record<string, unknown>;
}

export interface ActionLogApi {
  list: (
    filters: ActionLogFilters,
    page: { limit: number; offset: number },
  ) => Promise<ActionLogResult<Page<ActionLogEntry>>>;
}
