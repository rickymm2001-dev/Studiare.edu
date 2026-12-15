// La bandera courseMercadoPago. Apagada por omisión en los tres entornos, solo existe en pregrado y el servidor la prende
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('courseMercadoPago', () => {
  it('nace apagada en desarrollo, demo y producción', () => {
    expect(FEATURE_FLAGS.courseMercadoPago.description).toBe('Cobro de cursos con Mercado Pago');
    for (const appEnv of APP_ENVS) {
      expect(FEATURE_FLAGS.courseMercadoPago.defaults[appEnv], appEnv).toBe(false);
      expect(
        isFeatureEnabled('courseMercadoPago', { appEnv, stored: null, audience: 'pregrado' }),
        appEnv,
      ).toBe(false);
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.courseMercadoPago.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseMercadoPago, 'production', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende y la apaga con la copia de banderas, sin depender de courseCart', () => {
    const on = {
      appEnv: 'production',
      audience: 'pregrado',
      stored: { courseMercadoPago: true },
    } as const;
    expect(isFeatureEnabled('courseMercadoPago', on)).toBe(true);
    expect(isFeatureEnabled('courseCart', on)).toBe(false);
    expect(
      isFeatureEnabled('courseMercadoPago', { ...on, stored: { courseMercadoPago: false } }),
    ).toBe(false);
  });
});
