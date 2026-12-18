// La bandera accountEmailChange. Cambiar el correo de la cuenta nace apagado en los tres entornos y solo existe en
// pregrado, hasta resolver lo que en el servidor depende del correo
import { describe, expect, it } from 'vitest';
import { APP_ENVS, FEATURE_FLAGS, isFeatureEnabled, resolveFlag } from './featureFlags';

describe('accountEmailChange', () => {
  it('nace apagada en desarrollo, demo y producción', () => {
    for (const appEnv of APP_ENVS) {
      expect(
        isFeatureEnabled('accountEmailChange', { appEnv, stored: null, audience: 'pregrado' }),
      ).toBe(false);
    }
  });

  it('es de pregrado. En la construcción del ENARM no se prende ni con la copia del servidor', () => {
    expect(FEATURE_FLAGS.accountEmailChange.audience).toBe('pregrado');
    expect(resolveFlag(FEATURE_FLAGS.accountEmailChange, 'development', true, 'enarm')).toBe(false);
  });

  it('se prende con la copia de banderas del servidor', () => {
    expect(
      isFeatureEnabled('accountEmailChange', {
        appEnv: 'production',
        stored: { accountEmailChange: true },
        audience: 'pregrado',
      }),
    ).toBe(true);
  });
});
