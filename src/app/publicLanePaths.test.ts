import { describe, expect, it } from 'vitest';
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

describe('enlace de invitación (E1)', () => {
  it('/i/<token> se abre sin cuenta, y /i/ solo no', () => {
    expect(isPublicScreenPath('/i/0123456789abcdef0123456789abcdef')).toBe(true);
    expect(isPublicScreenPath('/i/')).toBe(false);
    expect(isPublicScreenPath('/invitar')).toBe(false);
  });
});

describe('registro anticipado de un curso próximo', () => {
  it('/proximamente/<curso> se abre sin cuenta, y /proximamente/ solo no', () => {
    expect(isPublicScreenPath('/proximamente/investigacion')).toBe(true);
    expect(isPublicScreenPath('/proximamente/')).toBe(false);
    expect(isPublicScreenPath('/proximamente')).toBe(false);
  });
});
