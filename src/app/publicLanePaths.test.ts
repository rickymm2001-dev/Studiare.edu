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
