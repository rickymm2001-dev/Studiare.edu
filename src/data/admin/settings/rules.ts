// Las reglas que el panel cambia, con el tipo y el rango de cada campo. Es la misma lista cerrada que la base tiene en
// admin_setting_rules (migración 20270121000005_admin_settings_panel.sql), que es quien manda y quien rechaza lo que se
// salga. rules.test.ts lee esa migración y avisa si esta copia deja de coincidir. Sumar un campo es sumarlo en las dos
export type RuleField = { type: 'boolean' } | { type: 'integer'; min: number; max: number };

export const SETTING_RULES = {
  device_policy: {
    requireCode: { type: 'boolean' },
    blockSwitching: { type: 'boolean' },
    releaseAlertAfter: { type: 'integer', min: 1, max: 50 },
    windowHours: { type: 'integer', min: 1, max: 168 },
    sessionChurnAfter: { type: 'integer', min: 2, max: 200 },
    manyDevicesAfter: { type: 'integer', min: 2, max: 50 },
  },
  playback_binge_policy: {
    enabled: { type: 'boolean' },
    windowHours: { type: 'integer', min: 1, max: 168 },
    minCourseLessons: { type: 'integer', min: 3, max: 500 },
    ratioPercent: { type: 'integer', min: 20, max: 100 },
    absoluteLessons: { type: 'integer', min: 5, max: 5000 },
    cooldownDays: { type: 'integer', min: 1, max: 90 },
  },
  course_refunds: {
    windowDays: { type: 'integer', min: 0, max: 60 },
    maxWatchedPercent: { type: 'integer', min: 1, max: 100 },
    refundingStaleDays: { type: 'integer', min: 1, max: 30 },
  },
  waitlist_limits: {
    perIpPerHour: { type: 'integer', min: 1, max: 1000 },
    globalPerHour: { type: 'integer', min: 100, max: 100000 },
  },
  alumni_review_limits: {
    perIpPerHour: { type: 'integer', min: 1, max: 1000 },
    globalPerHour: { type: 'integer', min: 100, max: 100000 },
  },
} as const satisfies Record<string, Record<string, RuleField>>;

export type RuleKey = keyof typeof SETTING_RULES;
export const RULE_KEYS = Object.keys(SETTING_RULES) as RuleKey[];

/**
 * Lo que vale un campo cuando la base no lo tiene guardado. Son los valores de respaldo de las funciones que leen cada
 * regla (device_rules, playback_binge_rules, course_waitlist_limits y alumni_review_limits). La devolución no tiene
 * respaldo, sin su fila no hay política y el panel no la inventa
 */
export const RULE_FALLBACKS: Record<RuleKey, Record<string, boolean | number> | null> = {
  device_policy: {
    requireCode: true,
    blockSwitching: false,
    releaseAlertAfter: 3,
    windowHours: 24,
    sessionChurnAfter: 10,
    manyDevicesAfter: 4,
  },
  playback_binge_policy: {
    enabled: true,
    windowHours: 24,
    minCourseLessons: 8,
    ratioPercent: 60,
    absoluteLessons: 25,
    cooldownDays: 7,
  },
  course_refunds: null,
  waitlist_limits: { perIpPerHour: 5, globalPerHour: 5000 },
  alumni_review_limits: { perIpPerHour: 60, globalPerHour: 2000 },
};

/** Las dos reglas donde el tope total no puede quedar debajo del tope por persona. La base lo revisa igual */
export const LIMIT_PAIR_KEYS: readonly RuleKey[] = ['waitlist_limits', 'alumni_review_limits'];

/** Las claves de dinero. El panel solo las muestra. Se cambian con Ricardo */
export const MONEY_SETTING_KEYS = [
  'commissions',
  'credits',
  'billing_rules',
  'course_checkout',
  'plans',
] as const;
export type MoneySettingKey = (typeof MONEY_SETTING_KEYS)[number];

export type RuleValue = boolean | number;

export function ruleFields(key: RuleKey): Record<string, RuleField> {
  return SETTING_RULES[key];
}

/** Por qué un valor no sirve para su campo, o null si sirve */
export function ruleValueProblem(field: RuleField, value: unknown): 'type' | 'range' | null {
  if (field.type === 'boolean') return typeof value === 'boolean' ? null : 'type';
  if (typeof value !== 'number' || !Number.isInteger(value)) return 'type';
  return value < field.min || value > field.max ? 'range' : null;
}
