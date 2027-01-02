import { describe, expect, it } from 'vitest';
import { landingRoutes, portadaRoute } from './routes/landing';
import { LEGAL_REFUNDS_PATH } from './routes/legal';
import { isPublicScreenPath, PUBLIC_LANE_PATHS, screenPath } from './screens';

describe('rutas públicas de los carriles', () => {
  it('la política de devoluciones se lee sin sesión, igual que el aviso y los términos', () => {
    expect(PUBLIC_LANE_PATHS).toContain(LEGAL_REFUNDS_PATH);
    expect(isPublicScreenPath(LEGAL_REFUNDS_PATH)).toBe(true);
    expect(isPublicScreenPath(screenPath('privacyNotice'))).toBe(true);
  });

  it('el resto de la app no es pública', () => {
    expect(isPublicScreenPath(screenPath('settings'))).toBe(false);
    expect(isPublicScreenPath('/acceso/dispositivos')).toBe(false);
  });
});

describe('portada con su propia dirección', () => {
  it('/portada se abre sin cuenta y coincide con la ruta que se registra', () => {
    expect(portadaRoute.path).toBe('/portada');
    expect(landingRoutes).toContain(portadaRoute);
    expect(isPublicScreenPath('/portada')).toBe(true);
    expect(isPublicScreenPath('/portada/algo')).toBe(false);
  });
});

describe('enlace de invitación (E1)', () => {
  it('/i/<token> se abre sin cuenta, y /i/ solo no', () => {
    expect(isPublicScreenPath('/i/0123456789abcdef0123456789abcdef')).toBe(true);
    expect(isPublicScreenPath('/i/')).toBe(false);
    expect(isPublicScreenPath('/invitar')).toBe(false);
  });
});

describe('catálogo de cursos', () => {
  it('el catálogo y la ficha de curso se leen sin cuenta, y lo demás de /cursos no existe', () => {
    expect(PUBLIC_LANE_PATHS).toContain('/cursos');
    expect(isPublicScreenPath('/cursos')).toBe(true);
    expect(isPublicScreenPath('/cursos/anatomia/bloque-1')).toBe(true);
    expect(isPublicScreenPath('/instructores/ana-perez')).toBe(true);
    expect(isPublicScreenPath('/cursosx')).toBe(false);
    expect(isPublicScreenPath('/mis-cursos')).toBe(false);
  });
});

describe('registro anticipado de un curso próximo', () => {
  it('/proximamente/<curso> se abre sin cuenta, y /proximamente/ solo no', () => {
    expect(isPublicScreenPath('/proximamente/investigacion')).toBe(true);
    expect(isPublicScreenPath('/proximamente/')).toBe(false);
    expect(isPublicScreenPath('/proximamente')).toBe(false);
  });
});
