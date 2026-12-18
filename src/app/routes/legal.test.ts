// Rutas del carril Legal. La política de devoluciones y la página de Ayuda, las dos públicas y con carga diferida
import { describe, expect, it } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { isPublicScreenPath } from '../screens';
import { HELP_PATH, LEGAL_REFUNDS_PATH, helpRoutes, legalRoutes } from './legal';

describe('rutas del carril Legal', () => {
  it('registra la política de devoluciones con carga diferida', () => {
    const refunds = legalRoutes.find((route) => route.path === LEGAL_REFUNDS_PATH);
    expect(typeof refunds?.lazy).toBe('function');
  });

  it('la Ayuda vive en /ayuda, la misma dirección que usa el menú de Cuenta, y es pública', () => {
    expect(HELP_PATH).toBe('/ayuda');
    expect(HELP_PATH).toBe(shellNavText.paths.help);
    expect(helpRoutes.map((route) => route.path)).toEqual(['/ayuda']);
    expect(typeof helpRoutes[0]?.lazy).toBe('function');
    expect(isPublicScreenPath(HELP_PATH)).toBe(true);
  });

  it.runIf(isPregradoBuild())('la construcción de pregrado incluye la Ayuda', () => {
    for (const route of helpRoutes) expect(legalRoutes).toContain(route);
  });
});
