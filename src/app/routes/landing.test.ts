// Rutas del catálogo público de cursos y de la ficha de curso. Se leen sin sesión y son de la construcción de pregrado
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { isPublicScreenPath } from '../screens';
import {
  WAITLIST_ROUTE_PATH,
  alumniRoutes,
  catalogRoutes,
  landingRoutes,
  waitlistRoutes,
} from './landing';

describe('rutas del catálogo de cursos', () => {
  it('registra el catálogo, la ficha del curso (la materia) y la ficha por bloque', () => {
    expect(catalogRoutes.map((route) => route.path)).toEqual([
      '/cursos',
      '/cursos/:subjectSlug',
      '/cursos/:subjectSlug/:blockSlug',
      '/instructores/:slug',
    ]);
    for (const index of [0, 1, 2]) expect(typeof catalogRoutes[index]?.lazy).toBe('function');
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

  // /cursos/:materia depende de la bandera courseCart. Apagada lleva a /cursos?materia= y prendida pinta la ficha
  // nueva. Eso lo decide y lo prueba su pantalla (CourseScreenRoute.test.tsx), no un loader de este archivo
  it('/cursos/:materia no decide aquí, deja la bandera a su pantalla', () => {
    expect(catalogRoutes[1]?.loader).toBeUndefined();
  });

  it('el archivo de rutas solo importa direcciones, las pantallas van con carga diferida', () => {
    const code = readFileSync(join(import.meta.dirname, 'landing.ts'), 'utf8');
    const statics = [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map(
      (match) => match[1],
    );
    expect(statics.length).toBeGreaterThan(0);
    expect(statics.filter((source) => /\/(features|data)\//.test(source ?? ''))).toEqual([]);
    expect(code).toContain("import('@/features/catalog/next/CourseScreenRoute')");
  });

  it('cargan su pantalla', async () => {
    for (const [index, name] of [
      [0, 'CatalogScreen'],
      [1, 'CourseScreenRoute'],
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

describe('rutas de la encuesta de exalumnos', () => {
  it('registra /resena, la de Noé y su recorrido, públicas y con carga diferida', async () => {
    expect(alumniRoutes.map((route) => route.path)).toEqual([
      '/resena',
      '/resena/noe',
      '/resena/prototipo',
    ]);
    const names = ['AlumniSurveyRoute', 'AlumniNoeSurveyRoute', 'AlumniPrototypeRoute'];
    for (const [index, route] of alumniRoutes.entries()) {
      expect(landingRoutes).toContain(route);
      expect(isPublicScreenPath(route.path ?? '')).toBe(true);
      const loaded = await (route.lazy as () => Promise<{ Component: { name: string } }>)();
      expect(loaded.Component.name).toBe(names[index]);
    }
  }, 30_000);
});
