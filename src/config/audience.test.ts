import { describe, expect, it } from 'vitest';
import {
  AUDIENCES,
  buildEnv,
  DEFAULT_AUDIENCE,
  isEnarmBuild,
  isPregradoBuild,
  readAudience,
} from './audience';

describe('readAudience', () => {
  it('sin variable la audiencia es pregrado', () => {
    expect(readAudience({})).toBe('pregrado');
    expect(DEFAULT_AUDIENCE).toBe('pregrado');
  });

  it('acepta las dos audiencias, sin importar mayúsculas ni espacios', () => {
    expect(readAudience({ VITE_AUDIENCE: 'enarm' })).toBe('enarm');
    expect(readAudience({ VITE_AUDIENCE: '  ENARM ' })).toBe('enarm');
    expect(readAudience({ VITE_AUDIENCE: 'pregrado' })).toBe('pregrado');
  });

  it('un valor desconocido o que no es texto cae en pregrado, nunca en ENARM', () => {
    expect(readAudience({ VITE_AUDIENCE: 'enarmm' })).toBe('pregrado');
    expect(readAudience({ VITE_AUDIENCE: '' })).toBe('pregrado');
    expect(readAudience({ VITE_AUDIENCE: true })).toBe('pregrado');
    expect(readAudience({ VITE_AUDIENCE: 1 })).toBe('pregrado');
  });

  it('la lista de audiencias incluye la por defecto', () => {
    expect(AUDIENCES).toContain(DEFAULT_AUDIENCE);
  });
});

describe('isPregradoBuild e isEnarmBuild', () => {
  it('son opuestas para cada audiencia', () => {
    expect(isPregradoBuild('pregrado')).toBe(true);
    expect(isEnarmBuild('pregrado')).toBe(false);
    expect(isPregradoBuild('enarm')).toBe(false);
    expect(isEnarmBuild('enarm')).toBe(true);
  });
});

describe('buildEnv', () => {
  it('dentro de Vite devuelve import.meta.env', () => {
    const viteEnv = { VITE_AUDIENCE: 'enarm' };
    expect(buildEnv(viteEnv)).toBe(viteEnv);
  });

  it('sin Vite, como en Playwright y los scripts de Node, toma la variable del proceso', () => {
    const previous = process.env.VITE_AUDIENCE;
    process.env.VITE_AUDIENCE = 'enarm';
    try {
      expect(readAudience(buildEnv(undefined))).toBe('enarm');
    } finally {
      if (previous === undefined) delete process.env.VITE_AUDIENCE;
      else process.env.VITE_AUDIENCE = previous;
    }
  });
});
