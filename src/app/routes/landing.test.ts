// La ruta del registro anticipado (carril Interfaz). Carga su pantalla y es pública
import { describe, expect, it } from 'vitest';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { isPublicScreenPath } from '../screens';
import { WAITLIST_ROUTE_PATH, landingRoutes, waitlistRoutes } from './landing';

describe('rutas del carril de interfaz', () => {
  it('registra /proximamente/:slug con carga diferida', async () => {
    expect(waitlistRoutes.map((route) => route.path)).toEqual(['/proximamente/:slug']);
    expect(WAITLIST_ROUTE_PATH).toBe(`${waitlistLaneText.paths.prefix}:slug`);
    const loaded = await (
      waitlistRoutes[0]?.lazy as () => Promise<{ Component: { name: string } }>
    )();
    expect(loaded.Component.name).toBe('WaitlistRoute');
  }, 30_000);

  it('la construcción de pregrado la trae', () => {
    expect(landingRoutes.map((route) => route.path)).toEqual([WAITLIST_ROUTE_PATH]);
  });

  it('es pública, para abrirla sin sesión y sin la compuerta de acceso', () => {
    expect(isPublicScreenPath('/proximamente/investigacion')).toBe(true);
  });
});
