// La bandera coursePlans (B3). Apagada por omisión en los tres entornos, solo existe en pregrado y solo el servidor
// la prende, con la copia que llega de platform_settings
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('coursePlans (B3)', () => {
  it('nace apagada en desarrollo, demo y producción', () => {
    for (const appEnv of APP_ENVS) {
      expect(isFeatureEnabled('coursePlans', { appEnv, stored: null, audience: 'pregrado' })).toBe(
        false,
      );
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.coursePlans.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.coursePlans, 'development', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende con la copia de banderas', () => {
    expect(
      isFeatureEnabled('coursePlans', {
        appEnv: 'production',
        stored: { coursePlans: true },
        audience: 'pregrado',
      }),
    ).toBe(true);
    expect(
      isFeatureEnabled('coursePlans', {
        appEnv: 'production',
        stored: { coursePlans: false },
        audience: 'pregrado',
      }),
    ).toBe(false);
  });
});
