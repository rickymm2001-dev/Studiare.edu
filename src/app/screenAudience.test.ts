import { describe, expect, it } from 'vitest';
import { ENARM_ONLY_SCREEN_KEYS, isScreenAvailable } from './screenAudience';
import { SCREEN_KEYS, SCREENS, screenPath } from './screens';
import { LANE_ROUTES, laneRoutes } from './routes';
import { t } from '@/i18n/es-MX';

describe('pantallas por audiencia', () => {
  it('con audiencia ENARM existen todas', () => {
    expect(SCREEN_KEYS.every((key) => isScreenAvailable(key, 'enarm'))).toBe(true);
  });

  it('con audiencia pregrado se esconden solo las del ENARM', () => {
    for (const key of ENARM_ONLY_SCREEN_KEYS)
      expect(isScreenAvailable(key, 'pregrado')).toBe(false);
    for (const key of ['home', 'review', 'decks', 'outlines', 'settings'] as const) {
      expect(isScreenAvailable(key, 'pregrado')).toBe(true);
    }
  });

  it('en pregrado no existen la suscripción, la encuesta ni las pantallas sueltas de administración', () => {
    for (const key of [
      'subscription',
      'survey',
      'adminUsers',
      'adminBilling',
      'aiCosts',
      'adminSettings',
      'deckCatalogAdmin',
    ] as const) {
      expect(isScreenAvailable(key, 'pregrado'), key).toBe(false);
      expect(isScreenAvailable(key, 'enarm'), key).toBe(true);
    }
    // De administración solo queda aparte Datos de demostración, que no existe en producción
    expect(
      SCREEN_KEYS.filter(
        (key) => SCREENS[key].area === 'admin' && isScreenAvailable(key, 'pregrado'),
      ),
    ).toEqual(['demoData']);
  });

  it('en pregrado la dirección de cada pantalla escondida de administración y de dinero lleva a lo suyo', () => {
    const registered = laneRoutes.map((route) => route.path);
    for (const key of [
      'subscription',
      'survey',
      'adminUsers',
      'adminBilling',
      'aiCosts',
      'adminSettings',
      'deckCatalogAdmin',
    ] as const) {
      const route = laneRoutes.find((candidate) => candidate.path === screenPath(key));
      expect(registered, key).toContain(screenPath(key));
      expect(typeof route?.loader, key).toBe('function');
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
    // Los carriles de textos del replanteo no tienen archivo de rutas propio. Las rutas del catálogo viven en
    // landing, las del carrito en commerce y las de la clase y el Inicio en content
    const textOnlyLanes = [
      'catalog',
      'cart',
      'homeStudent',
      'lesson',
      'lessonStudy',
      'instructors',
      'exam',
      'blog',
      'fileCards',
      'transcriptEditor',
    ];
    expect(Object.keys(t.lanes).sort()).toEqual([...lanes, ...textOnlyLanes].sort());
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
