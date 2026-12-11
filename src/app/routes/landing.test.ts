// Rutas del catálogo público de cursos y de la ficha de curso. Se leen sin sesión y son de la construcción de pregrado
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { isPublicScreenPath } from '../screens';
import { WAITLIST_ROUTE_PATH, catalogRoutes, landingRoutes, waitlistRoutes } from './landing';

describe('rutas del catálogo de cursos', () => {
  it('registra el catálogo, la redirección de la materia y la ficha de curso', () => {
    expect(catalogRoutes.map((route) => route.path)).toEqual([
      '/cursos',
      '/cursos/:subjectSlug',
      '/cursos/:subjectSlug/:blockSlug',
      '/instructores/:slug',
    ]);
    expect(typeof catalogRoutes[0]?.lazy).toBe('function');
    expect(typeof catalogRoutes[2]?.lazy).toBe('function');
  });

  it('la construcción de pregrado las incluye', () => {
    // Las pruebas corren con la audiencia de pregrado por omisión
    for (const route of catalogRoutes) expect(landingRoutes).toContain(route);
  });

  it('las tres son públicas, sin sesión', () => {
    expect(isPublicScreenPath('/cursos')).toBe(true);
    expect(isPublicScreenPath('/cursos/anatomia')).toBe(true);
    expect(isPublicScreenPath('/cursos/anatomia/bloque-1')).toBe(true);
    expect(isPublicScreenPath('/cursos/')).toBe(false);
  });

  it('/cursos/:materia redirige a /cursos?materia=', async () => {
    const router = createMemoryRouter(catalogRoutes, { initialEntries: ['/cursos'] });
    await router.navigate('/cursos/anatomia');
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
      '/cursos?materia=anatomia',
    );
  });

  it('cargan su pantalla', async () => {
    for (const [index, name] of [
      [0, 'CatalogScreen'],
      [2, 'CourseDetailScreen'],
    ] as const) {
      const loaded = await (
        catalogRoutes[index]?.lazy as () => Promise<{ Component: { name: string } }>
      )();
      expect(loaded.Component.name).toBe(name);
    }
  }, 30_000);
});

describe('ruta del registro anticipado', () => {
  it('registra /proximamente/:slug con carga diferida', async () => {
    expect(waitlistRoutes.map((route) => route.path)).toEqual(['/proximamente/:slug']);
    expect(WAITLIST_ROUTE_PATH).toBe(`${waitlistLaneText.paths.prefix}:slug`);
    const loaded = await (
      waitlistRoutes[0]?.lazy as () => Promise<{ Component: { name: string } }>
    )();
    expect(loaded.Component.name).toBe('WaitlistRoute');
  }, 30_000);

  it('la construcción de pregrado la trae', () => {
    expect(landingRoutes.map((route) => route.path)).toContain(WAITLIST_ROUTE_PATH);
  });

  it('es pública, para abrirla sin sesión y sin la compuerta de acceso', () => {
    expect(isPublicScreenPath('/proximamente/investigacion')).toBe(true);
  });
});
