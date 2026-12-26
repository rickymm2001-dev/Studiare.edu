import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CART_MAX_LINES } from '@/data/commerce/cartStore';
import {
  EMAIL_SENDING_RULES,
  LIMIT_PAIR_KEYS,
  MONEY_SETTING_KEYS,
  RULE_FALLBACKS,
  RULE_KEYS,
  SETTING_RULES,
  VIDEO_FALLBACK_RULE,
  ruleFields,
  ruleValueProblem,
} from './rules';

const DEFINITION = 'create or replace function public.admin_setting_rules()';
const MIGRATIONS_DIR = resolve(process.cwd(), 'supabase/migrations');

/** La última migración que define admin_setting_rules, que es la que queda en la base */
function lastDefinition(): { name: string; text: string } {
  for (const name of readdirSync(MIGRATIONS_DIR).sort().reverse()) {
    if (!name.endsWith('.sql')) continue;
    const text = readFileSync(resolve(MIGRATIONS_DIR, name), 'utf8');
    if (text.includes(DEFINITION)) return { name, text };
  }
  throw new Error('Ninguna migración define admin_setting_rules');
}

const MIGRATION = lastDefinition().text;

/** El objeto que la base tiene en admin_setting_rules, leído del texto de la migración */
function serverRules(): unknown {
  const start = MIGRATION.indexOf(DEFINITION);
  const open = MIGRATION.indexOf("select '{", start);
  const close = MIGRATION.indexOf("}'::jsonb", open);
  return JSON.parse(MIGRATION.slice(open + "select '".length, close + 1));
}

describe('las reglas que el panel cambia', () => {
  it('son las mismas que valida la base, campo por campo y rango por rango', () => {
    expect(serverRules()).toEqual(SETTING_RULES);
  });

  it('no incluyen ninguna clave de dinero', () => {
    for (const key of MONEY_SETTING_KEYS) {
      expect(RULE_KEYS as string[]).not.toContain(key);
    }
  });

  it('cada valor de respaldo cabe en su campo', () => {
    for (const key of RULE_KEYS) {
      const fallback = RULE_FALLBACKS[key];
      if (fallback === null) continue;
      const fields = ruleFields(key);
      expect(Object.keys(fallback).sort()).toEqual(Object.keys(fields).sort());
      for (const [name, value] of Object.entries(fallback)) {
        const field = fields[name];
        if (!field) throw new Error(`Falta el campo ${key}.${name}`);
        expect(ruleValueProblem(field, value), `${key}.${name}`).toBeNull();
      }
    }
  });

  it('del carrito solo se cambia cuántas cosas caben, hasta lo que la página deja juntar', () => {
    expect(Object.keys(ruleFields('course_cart'))).toEqual(['maxItems']);
    expect(SETTING_RULES.course_cart.maxItems.max).toBe(CART_MAX_LINES);
    expect(RULE_FALLBACKS.course_cart).toEqual({ maxItems: CART_MAX_LINES });
  });

  it('el aviso de vencimiento nace apagado y está marcado como regla que manda correos', () => {
    expect(RULE_FALLBACKS.course_expiry_emails).toEqual({
      enabled: false,
      includeMigration: false,
    });
    const rule = EMAIL_SENDING_RULES.course_expiry_emails;
    expect(rule?.switch).toBe('enabled');
    const fields = Object.keys(ruleFields('course_expiry_emails'));
    for (const name of [rule?.switch ?? '', ...(rule?.widen ?? [])]) expect(fields).toContain(name);
  });

  it('la lee de la última migración que la define', () => {
    expect(lastDefinition().name).toBe('20270209000004_video_youtube_fallback.sql');
  });

  it('el respaldo con YouTube nace apagado, con un solo campo de sí o no', () => {
    expect(ruleFields(VIDEO_FALLBACK_RULE.key)).toEqual({
      [VIDEO_FALLBACK_RULE.switch]: { type: 'boolean' },
    });
    expect(RULE_FALLBACKS[VIDEO_FALLBACK_RULE.key]).toEqual({
      [VIDEO_FALLBACK_RULE.switch]: false,
    });
    // No manda correos
    expect(EMAIL_SENDING_RULES[VIDEO_FALLBACK_RULE.key]).toBeUndefined();
  });

  it('la devolución no tiene respaldo, porque sin su fila no hay política', () => {
    expect(RULE_FALLBACKS.course_refunds).toBeNull();
  });

  it('las reglas de topes por hora tienen los dos campos de la regla cruzada', () => {
    for (const key of LIMIT_PAIR_KEYS) {
      expect(Object.keys(ruleFields(key)).sort()).toEqual(['globalPerHour', 'perIpPerHour']);
    }
  });
});

describe('ruleValueProblem', () => {
  const hours = SETTING_RULES.device_policy.windowHours;

  it('acepta un entero dentro del rango, con sus dos orillas', () => {
    expect(ruleValueProblem(hours, 1)).toBeNull();
    expect(ruleValueProblem(hours, 168)).toBeNull();
  });

  it('rechaza lo que se sale del rango', () => {
    expect(ruleValueProblem(hours, 0)).toBe('range');
    expect(ruleValueProblem(hours, 169)).toBe('range');
  });

  it('rechaza decimales, textos y vacíos en un campo de número', () => {
    expect(ruleValueProblem(hours, 24.5)).toBe('type');
    expect(ruleValueProblem(hours, '24')).toBe('type');
    expect(ruleValueProblem(hours, null)).toBe('type');
    expect(ruleValueProblem(hours, Number.NaN)).toBe('type');
    expect(ruleValueProblem(hours, true)).toBe('type');
  });

  it('en un campo de sí o no solo acepta true o false', () => {
    const flag = SETTING_RULES.device_policy.requireCode;
    expect(ruleValueProblem(flag, false)).toBeNull();
    expect(ruleValueProblem(flag, 1)).toBe('type');
    expect(ruleValueProblem(flag, 'true')).toBe('type');
  });
});
