// Lo que se lee de cada renglón de la bitácora, sin React. La acción en palabras, sobre qué fue y un resumen armado solo
// con los números y los sí o no que la bitácora guardó. Una acción que esta versión no conoce sale con su nombre
import { formatMxn } from '@/data/admin/courses/money';
import type { ActionLogEntry } from '@/data/admin/log/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { monthLabel } from '../commissionMonths';
import { showDate } from '../courseAdminDates';

const copy = adminSettingsText.log;
const flagItems: Readonly<Record<string, { name: string }>> = adminSettingsText.flags.items;
const ruleItems: Readonly<
  Record<string, { title: string; fields: Readonly<Record<string, { label: string }>> }>
> = adminSettingsText.rules.items;
type Labels = Readonly<Record<string, string>>;
const moneyItems: Labels = adminSettingsText.money.items;
const actions: Labels = copy.actions;
const roles: Labels = copy.roles;
const settingNames: Labels = copy.settings;
const settingFields: Labels = copy.settingFields;

const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? value
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))
      ? Number(value)
      : null;
const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;
/** Un día escrito AAAA-MM-DD, como guarda la base un mes */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Lo que se hizo, en palabras */
export function actionLabel(entry: ActionLogEntry): string {
  if (entry.action === 'feature_flag_set') {
    return entry.detail.enabled === true ? copy.flagOn : copy.flagOff;
  }
  return actions[entry.action] ?? copy.unknownAction(entry.action);
}

const settingTitle = (key: string): string =>
  ruleItems[key]?.title ?? settingNames[key] ?? moneyItems[key] ?? key;

/** Sobre qué cosa fue. null si la acción era solo sobre una persona o no guardó sobre qué */
export function targetLabel(entry: ActionLogEntry): string | null {
  if (entry.action === 'feature_flag_set') {
    const flag = entry.targetLabel ?? entry.targetId ?? '';
    return flagItems[flag]?.name ?? (flag === '' ? null : flag);
  }
  if (entry.action === 'setting_updated') {
    const key = entry.targetLabel ?? entry.targetId ?? '';
    return key === '' ? null : settingTitle(key);
  }
  return entry.targetLabel;
}

const roleName = (role: string): string => roles[role] ?? role;

const shown = (value: unknown): string =>
  typeof value === 'boolean'
    ? value
      ? adminSettingsText.rules.yes
      : adminSettingsText.rules.no
    : typeof value === 'number'
      ? String(value)
      : adminSettingsText.rules.notSet;

function settingSummary(entry: ActionLogEntry): string | null {
  const key = entry.targetLabel ?? entry.targetId ?? '';
  const fieldLabel = (name: string): string =>
    ruleItems[key]?.fields[name]?.label ?? settingFields[name] ?? name;
  const lines: string[] = [];
  for (const [name, change] of Object.entries(recordOf(entry.detail.changes))) {
    const pair = recordOf(change);
    lines.push(copy.settingChange(fieldLabel(name), shown(pair.from), shown(pair.to)));
  }
  if (Array.isArray(entry.detail.fields)) {
    for (const name of entry.detail.fields) {
      if (typeof name === 'string') lines.push(copy.settingField(fieldLabel(name)));
    }
  }
  // Solo las tasas de la regalía llevan un mes desde el que valen
  const from = textOf(entry.detail.effective_from);
  if (from !== null && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    lines.push(copy.settingFrom(monthLabel(from)));
  }
  if (lines.length > 0) return lines.join('. ');
  if (entry.detail.removed === true) return copy.settingRemoved;
  const changed = numberOf(entry.detail.changed);
  return changed === null ? null : copy.settingMany(changed);
}

/** Una línea con el detalle que la bitácora guardó, o null si esa acción no guarda nada que valga la pena leer */
export function actionSummary(entry: ActionLogEntry): string | null {
  const detail = entry.detail;
  switch (entry.action) {
    case 'setting_updated':
      return settingSummary(entry);
    case 'price_added': {
      const to = numberOf(detail.amount_mxn);
      if (to === null) return null;
      const from = numberOf(detail.before_amount_mxn);
      return from === null
        ? copy.priceFirst(formatMxn(to))
        : copy.priceChange(formatMxn(from), formatMxn(to));
    }
    case 'role_changed': {
      const to = textOf(detail.new_role);
      if (to === null) return null;
      const from = textOf(detail.old_role);
      return from === null
        ? copy.roleFirst(roleName(to))
        : copy.roleChange(roleName(from), roleName(to));
    }
    case 'promoter_add':
    case 'promoter_update': {
      const direct = numberOf(detail.direct_pct);
      const second = numberOf(detail.second_pct);
      return direct === null || second === null
        ? null
        : copy.promoterRates(String(direct), String(second));
    }
    case 'access_granted': {
      const until = textOf(detail.ends_at);
      return until === null || Number.isNaN(new Date(until).getTime())
        ? null
        : copy.accessUntil(showDate(until));
    }
    case 'access_batch_given': {
      const given = numberOf(detail.given);
      const already = numberOf(detail.already);
      const missing = numberOf(detail.missing);
      if (given === null || already === null || missing === null) return null;
      const until = textOf(detail.ends_at);
      const day =
        until === null || Number.isNaN(new Date(until).getTime()) ? null : showDate(until);
      return copy.batchGiven(given, already, missing, day);
    }
    case 'royalty_month_closed': {
      const month = textOf(detail.month);
      return month === null || !DAY.test(month) ? null : copy.monthClosed(monthLabel(month));
    }
    case 'royalty_payout_recorded':
    case 'royalty_payout_voided': {
      const amount = numberOf(detail.amount_mxn);
      const month = textOf(detail.month);
      return amount === null || month === null || !DAY.test(month)
        ? null
        : copy.payoutOf(formatMxn(amount), monthLabel(month));
    }
    case 'royalty_updated': {
      const parts = numberOf(detail.parts);
      const total = numberOf(detail.total_pct);
      return parts === null || total === null ? null : copy.royaltyParts(parts, String(total));
    }
    default:
      return null;
  }
}

/** Quién lo hizo. Sin autor fue el servidor. Con autor y sin alias, la cuenta ya no existe */
export function actorName(entry: ActionLogEntry): string {
  if (entry.actorAlias) return entry.actorAlias;
  return entry.actorRole === null ? copy.system : copy.noActor;
}

export const actorRole = (entry: ActionLogEntry): string | null =>
  entry.actorAlias && entry.actorRole ? roleName(entry.actorRole) : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El producto cuyo historial de precios se puede abrir desde este renglón, o null */
export function priceProductOf(entry: ActionLogEntry): string | null {
  const id =
    entry.action === 'price_added'
      ? textOf(entry.detail.product)
      : entry.action === 'product_created' || entry.action === 'product_updated'
        ? entry.targetId
        : null;
  return id !== null && UUID.test(id) ? id : null;
}
