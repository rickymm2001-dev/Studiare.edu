import { describe, expect, it } from 'vitest';
import { ENARM_ONLY_SCREEN_KEYS, isScreenAvailable } from './screenAudience';
import { SCREEN_KEYS } from './screens';
import { LANE_ROUTES, laneRoutes } from './routes';
import { t } from '@/i18n/es-MX';

describe('pantallas por audiencia', () => {
  it('con audiencia ENARM existen todas', () => {
    expect(SCREEN_KEYS.every((key) => isScreenAvailable(key, 'enarm'))).toBe(true);
  });

  it('con audiencia pregrado se esconden solo las del ENARM', () => {
    for (const key of ENARM_ONLY_SCREEN_KEYS)
      expect(isScreenAvailable(key, 'pregrado')).toBe(false);
    for (const key of [
      'home',
      'review',
      'decks',
      'outlines',
      'settings',
      'subscription',
    ] as const) {
      expect(isScreenAvailable(key, 'pregrado')).toBe(true);
    }
  });

  it('la lista del ENARM no repite pantallas', () => {
    expect(new Set(ENARM_ONLY_SCREEN_KEYS).size).toBe(ENARM_ONLY_SCREEN_KEYS.length);
  });
});

describe('esqueleto por carril (F0)', () => {
  const lanes = [
    'access',
    'commerce',
    'content',
    'panels',
    'referrals',
    'migration',
    'landing',
    'legal',
  ];

  it('cada carril tiene su archivo de rutas y su módulo de textos registrados', () => {
    expect(Object.keys(LANE_ROUTES).sort()).toEqual([...lanes].sort());
    // El carril de textos del catálogo (catalog) no tiene archivo de rutas propio, sus rutas viven en landing
    expect(Object.keys(t.lanes).sort()).toEqual([...lanes, 'catalog'].sort());
  });

  it('cada carril entrega su lista de rutas y su objeto de textos, vacíos o con lo suyo', () => {
    // Nacieron vacíos en F0. Cada bloque llena el suyo, así que aquí solo se cuida la forma
    expect(Array.isArray(laneRoutes)).toBe(true);
    for (const lane of lanes) {
      expect(Array.isArray(LANE_ROUTES[lane as keyof typeof LANE_ROUTES])).toBe(true);
      expect(typeof t.lanes[lane as keyof typeof t.lanes]).toBe('object');
    }
  });
});
