// La lógica del formulario de una regla, sin React. De lo guardado en el servidor saca lo que vale cada campo, de lo que
// teclea el admin saca solo lo que cambió y, antes de mandar nada, dice junto a cada campo lo que la base rechazaría
import {
  LIMIT_PAIR_KEYS,
  RULE_FALLBACKS,
  ruleFields,
  ruleValueProblem,
  type RuleField,
  type RuleKey,
  type RuleValue,
} from '@/data/admin/settings/rules';
import type { RulePatch } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';

const copy = adminSettingsText.rules;

/** Lo que vale cada campo de una regla. null es que no hay valor guardado ni de respaldo */
export type RuleValues = Record<string, RuleValue | null>;
/** Lo que hay en el formulario. Los números van como texto mientras se teclean */
export type RuleDraft = Record<string, string | boolean>;

interface FieldText {
  label: string;
  hint: string;
}

export function ruleText(key: RuleKey): {
  title: string;
  hint: string;
  fields: Record<string, FieldText>;
} {
  return copy.items[key];
}

/**
 * Lo que vale hoy cada campo. Lo guardado, si es del tipo y del rango que el servidor acepta al leer, y si no el valor
 * de respaldo, que es el que el servidor está usando
 */
export function currentValues(key: RuleKey, stored: unknown): RuleValues {
  const saved =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  const fallback = RULE_FALLBACKS[key];
  const values: RuleValues = {};
  for (const [name, field] of Object.entries(ruleFields(key))) {
    const raw = saved[name];
    const usable =
      field.type === 'boolean'
        ? typeof raw === 'boolean'
        : typeof raw === 'number' && Number.isInteger(raw);
    values[name] = usable ? (raw as RuleValue) : (fallback?.[name] ?? null);
  }
  return values;
}

export function draftOf(values: RuleValues): RuleDraft {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      typeof value === 'boolean' ? value : value === null ? '' : String(value),
    ]),
  );
}

function parseField(field: RuleField, raw: string | boolean | undefined): RuleValue | string {
  if (field.type === 'boolean') return raw === true;
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (clean === '') return copy.errors.empty;
  if (!/^\d+$/.test(clean)) return copy.errors.whole;
  const value = Number(clean);
  return ruleValueProblem(field, value) === null ? value : copy.errors.range(field.min, field.max);
}

export interface RuleCheck {
  /** Solo los campos que cambiaron, listos para mandar */
  patch: RulePatch;
  /** El error de cada campo que no sirve */
  errors: Record<string, string>;
}

/** Lo que cambió entre lo que vale hoy y el formulario, y lo que no se puede guardar */
export function checkDraft(key: RuleKey, values: RuleValues, draft: RuleDraft): RuleCheck {
  const patch: RulePatch = {};
  const errors: Record<string, string> = {};
  const next: RuleValues = { ...values };
  for (const [name, field] of Object.entries(ruleFields(key))) {
    const parsed = parseField(field, draft[name]);
    if (typeof parsed === 'string') {
      errors[name] = parsed;
      continue;
    }
    next[name] = parsed;
    if (parsed !== values[name]) patch[name] = parsed;
  }
  if (LIMIT_PAIR_KEYS.includes(key) && !errors.perIpPerHour && !errors.globalPerHour) {
    const perIp = next.perIpPerHour;
    const global = next.globalPerHour;
    if (typeof perIp === 'number' && typeof global === 'number' && global < perIp) {
      errors.globalPerHour = copy.errors.pair;
    }
  }
  return { patch, errors };
}

const shown = (value: RuleValue | null): string =>
  value === null
    ? copy.notSet
    : typeof value === 'boolean'
      ? value
        ? copy.yes
        : copy.no
      : String(value);

/** Cada cambio en una línea, para que el admin lo lea antes de confirmar */
export function describePatch(key: RuleKey, values: RuleValues, patch: RulePatch): string[] {
  const fields = ruleText(key).fields;
  return Object.entries(patch).map(([name, to]) =>
    copy.change(fields[name]?.label ?? name, shown(values[name] ?? null), shown(to)),
  );
}

/** El valor de un ajuste de solo lectura, en una línea */
export function showSettingValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? copy.yes : copy.no;
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  if (value === null || value === undefined) return copy.notSet;
  return JSON.stringify(value);
}
