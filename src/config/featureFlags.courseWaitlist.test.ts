// La bandera courseWaitlist. Apagada por omisión en los tres entornos, solo existe en pregrado y solo el servidor la prende
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('courseWaitlist', () => {
  it('nace apagada en desarrollo, demo y producción', () => {
    for (const appEnv of APP_ENVS) {
      expect(
        isFeatureEnabled('courseWaitlist', { appEnv, stored: null, audience: 'pregrado' }),
      ).toBe(false);
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.courseWaitlist.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseWaitlist, 'development', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende con la copia de banderas', () => {
    expect(
      isFeatureEnabled('courseWaitlist', {
        appEnv: 'production',
        stored: { courseWaitlist: true },
        audience: 'pregrado',
      }),
    ).toBe(true);
  });
});
