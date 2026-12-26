// La bandera courseWaitlist. Apagada en desarrollo y demo y prendida en producción como en el servidor, que es el que
// manda. Solo existe en pregrado
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('courseWaitlist', () => {
  it('nace apagada en desarrollo y demo, y prendida en producción como en el servidor', () => {
    for (const appEnv of APP_ENVS) {
      expect(
        isFeatureEnabled('courseWaitlist', { appEnv, stored: null, audience: 'pregrado' }),
      ).toBe(appEnv === 'production');
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.courseWaitlist.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.courseWaitlist, 'development', true, 'enarm')).toBe(false);
  });

  it('el servidor la prende y la apaga con la copia de banderas', () => {
    expect(
      isFeatureEnabled('courseWaitlist', {
        appEnv: 'demo',
        stored: { courseWaitlist: true },
        audience: 'pregrado',
      }),
    ).toBe(true);
    expect(
      isFeatureEnabled('courseWaitlist', {
        appEnv: 'production',
        stored: { courseWaitlist: false },
        audience: 'pregrado',
      }),
    ).toBe(false);
  });
});
