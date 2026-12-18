import { describe, expect, it } from 'vitest';
import { RULE_KEYS, ruleFields } from '@/data/admin/settings/rules';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import {
  checkDraft,
  currentValues,
  describePatch,
  draftOf,
  ruleText,
  showSettingValue,
} from './rulesForm';

const errors = adminSettingsText.rules.errors;

describe('ruleText', () => {
  it('cada campo de cada regla tiene su etiqueta y su ayuda', () => {
    for (const key of RULE_KEYS) {
      const text = ruleText(key);
      expect(text.title.length, key).toBeGreaterThan(3);
      expect(Object.keys(text.fields).sort(), key).toEqual(Object.keys(ruleFields(key)).sort());
    }
  });
});

describe('currentValues', () => {
  it('usa lo guardado y completa con el respaldo lo que falta', () => {
    expect(currentValues('device_policy', { windowHours: 48, blockSwitching: true })).toEqual({
      requireCode: true,
      blockSwitching: true,
      releaseAlertAfter: 3,
      windowHours: 48,
      sessionChurnAfter: 10,
      manyDevicesAfter: 4,
    });
  });

  it('sin fila en el servidor vale el respaldo', () => {
    expect(currentValues('waitlist_limits', null)).toEqual({
      perIpPerHour: 5,
      globalPerHour: 5000,
    });
  });

  it('un valor guardado del tipo equivocado no se usa', () => {
    expect(currentValues('waitlist_limits', { perIpPerHour: '9', globalPerHour: 4.5 })).toEqual({
      perIpPerHour: 5,
      globalPerHour: 5000,
    });
  });

  it('la devolución sin fila no inventa valores', () => {
    expect(currentValues('course_refunds', null)).toEqual({
      windowDays: null,
      maxWatchedPercent: null,
      refundingStaleDays: null,
    });
  });

  it('de la devolución solo toma los tres campos que el panel cambia', () => {
    const stored = {
      windowDays: 7,
      maxWatchedPercent: 10,
      refundingStaleDays: 3,
      timezone: 'America/Mexico_City',
      manualTransferMethods: ['oxxo'],
    };
    expect(Object.keys(currentValues('course_refunds', stored)).sort()).toEqual([
      'maxWatchedPercent',
      'refundingStaleDays',
      'windowDays',
    ]);
  });
});

describe('checkDraft', () => {
  const values = currentValues('device_policy', null);

  it('sin tocar nada no hay cambios ni errores', () => {
    expect(checkDraft('device_policy', values, draftOf(values))).toEqual({ patch: {}, errors: {} });
  });

  it('manda solo lo que cambió, ya como número', () => {
    const draft = { ...draftOf(values), windowHours: ' 48 ', blockSwitching: true };
    expect(checkDraft('device_policy', values, draft)).toEqual({
      patch: { windowHours: 48, blockSwitching: true },
      errors: {},
    });
  });

  it('dice junto a su campo lo que no sirve y no lo manda', () => {
    const draft = {
      ...draftOf(values),
      windowHours: '',
      releaseAlertAfter: '2.5',
      manyDevicesAfter: '1',
      sessionChurnAfter: '-3',
    };
    const result = checkDraft('device_policy', values, draft);
    expect(result.errors).toEqual({
      windowHours: errors.empty,
      releaseAlertAfter: errors.whole,
      manyDevicesAfter: errors.range(2, 50),
      sessionChurnAfter: errors.whole,
    });
    expect(result.patch).toEqual({});
  });

  it('el tope total no puede quedar debajo del tope por persona', () => {
    const limits = currentValues('waitlist_limits', { perIpPerHour: 5, globalPerHour: 5000 });
    const result = checkDraft('waitlist_limits', limits, {
      perIpPerHour: '500',
      globalPerHour: '100',
    });
    expect(result.errors).toEqual({ globalPerHour: errors.pair });
  });

  it('la regla cruzada mira también el campo que no se tocó', () => {
    const limits = currentValues('alumni_review_limits', { perIpPerHour: 60, globalPerHour: 100 });
    const result = checkDraft('alumni_review_limits', limits, {
      perIpPerHour: '101',
      globalPerHour: '100',
    });
    expect(result.errors).toEqual({ globalPerHour: errors.pair });
  });

  it('con la devolución sin valores todo campo vacío es un error', () => {
    const refunds = currentValues('course_refunds', null);
    expect(
      Object.keys(checkDraft('course_refunds', refunds, draftOf(refunds)).errors),
    ).toHaveLength(3);
  });
});

describe('describePatch', () => {
  it('pone cada cambio en una línea, con su etiqueta, de qué valor a cuál', () => {
    const values = currentValues('device_policy', null);
    const fields = adminSettingsText.rules.items.device_policy.fields;
    expect(
      describePatch('device_policy', values, { windowHours: 48, blockSwitching: true }),
    ).toEqual([
      `${fields.windowHours.label}, de 24 a 48`,
      `${fields.blockSwitching.label}, de No a Sí`,
    ]);
  });
});

describe('showSettingValue', () => {
  it('muestra números, textos y sí o no, y lo demás como está guardado', () => {
    expect(showSettingValue(8)).toBe('8');
    expect(showSettingValue('America/Mexico_City')).toBe('America/Mexico_City');
    expect(showSettingValue(false)).toBe('No');
    expect(showSettingValue(null)).toBe(adminSettingsText.rules.notSet);
    expect(showSettingValue(['oxxo'])).toBe('["oxxo"]');
  });
});
