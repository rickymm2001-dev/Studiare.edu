// Las rutas de la tienda y de Mis cursos (C2). Cada una carga su pantalla, y la lista de la construcción de
// pregrado las trae
import { describe, expect, it } from 'vitest';
import { contentLaneText } from '@/i18n/lanes/content';
import { contentRoutes, storeRoutes } from './content';

const { paths } = contentLaneText;

describe('rutas del carril de contenido', () => {
  it('registra la tienda, las fichas, la clase, Mis cursos y el cuestionario, cada una con carga diferida', () => {
    expect(storeRoutes.map((route) => route.path)).toEqual([
      '/tienda',
      '/tienda/:subjectSlug',
      '/tienda/:subjectSlug/:blockSlug',
      '/clase/:lessonId',
      '/mis-cursos',
      '/cuestionario/:quizId',
    ]);
    for (const route of storeRoutes) {
      expect(typeof route.lazy).toBe('function');
    }
  });

  it.each([
    [paths.store, 'StoreScreen'],
    [paths.subject, 'SubjectScreen'],
    [paths.block, 'BlockScreen'],
    [paths.lesson, 'LessonScreen'],
    [paths.myCourses, 'MyCoursesScreen'],
    [paths.quiz, 'QuizScreen'],
  ])('%s carga su componente', async (path, name) => {
    const route = storeRoutes.find((candidate) => candidate.path === path);
    const loaded = await (route?.lazy as () => Promise<{ Component: { name: string } }>)();
    expect(loaded.Component.name).toBe(name);
    // La primera carga de cada pantalla importa su árbol de componentes y tarda bajo carga
  }, 30_000);

  it('la construcción de pregrado las incluye', () => {
    // Las pruebas corren con la audiencia de pregrado por omisión
    for (const route of storeRoutes) expect(contentRoutes).toContain(route);
  });
});
