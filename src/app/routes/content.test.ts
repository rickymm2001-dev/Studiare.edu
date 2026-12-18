// Las rutas de la página de clase y de Mis cursos (C2) y las redirecciones de la tienda de antes. Cada ruta carga su
// pantalla, y la lista de la construcción de pregrado las trae. El catálogo y la ficha de curso se prueban en landing.test.ts
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { contentLaneText } from '@/i18n/lanes/content';
import { contentRoutes, legacyStoreRoutes, storeRoutes } from './content';

const { paths } = contentLaneText;

describe('rutas del carril de contenido', () => {
  it('registra la clase, Mis cursos, la invitación a un grupo, el cuestionario y Mis calificaciones, cada una con carga diferida', () => {
    expect(storeRoutes.map((route) => route.path)).toEqual([
      '/clase/:lessonId',
      '/mis-cursos',
      '/grupo/:code',
      '/cuestionario/:quizId',
      '/calificaciones/:blockId',
    ]);
    for (const route of storeRoutes) {
      expect(typeof route.lazy).toBe('function');
    }
  });

  it.each([
    [paths.lesson, 'LessonScreen'],
    [paths.myCourses, 'MyCoursesScreen'],
    [paths.quiz, 'QuizScreen'],
    [paths.quizGrades, 'QuizGradesScreen'],
    ['/grupo/:code', 'JoinGroupScreen'],
  ])(
    '%s carga su componente',
    async (path, name) => {
      const route = storeRoutes.find((candidate) => candidate.path === path);
      const loaded = await (route?.lazy as () => Promise<{ Component: { name: string } }>)();
      expect(loaded.Component.name).toBe(name);
      // La primera carga de cada pantalla importa su árbol de componentes y tarda bajo carga
    },
    30_000,
  );

  it('la construcción de pregrado las incluye, con las redirecciones de la tienda de antes', () => {
    // Las pruebas corren con la audiencia de pregrado por omisión
    for (const route of [...legacyStoreRoutes, ...storeRoutes]) {
      expect(contentRoutes).toContain(route);
    }
  });
});

describe('la tienda de antes redirige al catálogo nuevo', () => {
  const go = async (to: string) => {
    // Los destinos son rutas vacías, solo importa a dónde llega la redirección
    const router = createMemoryRouter(
      [...legacyStoreRoutes, { path: '/cursos' }, { path: '/cursos/:subjectSlug/:blockSlug' }],
      { initialEntries: ['/'] },
    );
    await router.navigate(to);
    const { pathname, search } = router.state.location;
    return `${pathname}${search}`;
  };

  it('registra las tres direcciones viejas', () => {
    expect(legacyStoreRoutes.map((route) => route.path)).toEqual([
      '/tienda',
      '/tienda/:subjectSlug',
      '/tienda/:subjectSlug/:blockSlug',
    ]);
  });

  it('/tienda va a /cursos', async () => {
    expect(await go('/tienda')).toBe('/cursos');
  });

  it('/tienda/:materia va al catálogo con la materia elegida', async () => {
    expect(await go('/tienda/anatomia')).toBe('/cursos?materia=anatomia');
  });

  it('/tienda/:materia/:bloque va a la ficha del curso', async () => {
    expect(await go('/tienda/anatomia/bloque-1')).toBe('/cursos/anatomia/bloque-1');
  });
});
