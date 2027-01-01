// @vitest-environment jsdom
// Las rutas de los dos tableros, Administración y Panel del instructor, y las direcciones de antes. Cada pantalla se baja
// aparte, y una dirección vieja lleva al apartado donde quedó lo suyo. Las direcciones viejas se prueban con el router
// completo, para que ninguna otra ruta les gane
import { createMemoryRouter, matchRoutes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_PLACES, INSTRUCTOR_PLACES } from '@/features/shared/panels/panelMap';
import { searchOfTab, sectionPath, type PanelPlace } from '@/features/shared/panels/panelSections';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';
import { routes } from '../router';
import { screenPath } from '../screens';
import { adminSectionRoutes, panelsRoutes } from './panels';

vi.setConfig({ testTimeout: 60_000 });

const { paths } = panelsNav;
const addresses = (base: string, places: readonly PanelPlace[]) =>
  places.flatMap((place) => [
    sectionPath(base, place.id),
    ...(place.tabs ?? []).map(
      (tab) => `${sectionPath(base, place.id)}${searchOfTab(place, tab.id)}`,
    ),
  ]);
type Loaded = () => Promise<{ Component: { name: string } }>;

/** Abre la app en una dirección guardada y dice en cuál se queda */
async function land(to: string) {
  const before = screenPath('terms');
  const router = createMemoryRouter(routes, { initialEntries: [before, to], initialIndex: 1 });
  await vi.waitFor(
    () => {
      expect(router.state.initialized).toBe(true);
      expect(router.state.navigation.state).toBe('idle');
    },
    { timeout: 50_000 },
  );
  const { pathname, search, hash } = router.state.location;
  return { router, before, at: `${pathname}${search}${hash}` };
}

describe('rutas de los tableros', () => {
  it('el panel del instructor lleva Inicio, sus apartados y la página de un curso', async () => {
    const root = panelsRoutes.find((route) => route.path === paths.instructor);
    expect((await (root?.lazy as Loaded)()).Component.name).toBe('InstructorArea');
    const children = root?.children ?? [];
    expect(children.filter((child) => child.index)).toHaveLength(1);
    const own = children.map((child) => child.path);
    for (const id of Object.values(panelsNav.instructorPanels)) expect(own).toContain(id);
    const screens = children.filter((child) => child.lazy !== undefined);
    const names = await Promise.all(
      screens.map(async (child) => [child.path, (await (child.lazy as Loaded)()).Component.name]),
    );
    expect(names).toEqual([
      ['materias/:subjectId', 'SubjectEditorScreen'],
      ['materias/:subjectId/unidades/:blockId/subir', 'BulkUploadScreen'],
      ['materias/:subjectId/clases/:lessonId', 'LessonEditorScreen'],
      ['materias/:subjectId/cuestionarios/:quizId', 'QuizEditorScreen'],
    ]);
  });

  it('cada apartado de administración tiene su ruta dentro de /admin, e Inicio es la de /admin', () => {
    expect(adminSectionRoutes[0]?.index).toBe(true);
    expect(adminSectionRoutes.slice(1).map((route) => route.path)).toEqual([
      ...Object.values(panelsNav.adminPanels),
      ...Object.values(panelsNav.adminDrawers),
    ]);
    const admin = routes[0]?.children?.find((route) => route.path === paths.admin);
    expect(admin?.children).toEqual(expect.arrayContaining(adminSectionRoutes));
  });

  it.each([
    paths.admin,
    paths.adminSales,
    paths.adminSettings,
    paths.instructor,
    paths.instructorCourses,
  ])('%s se abre directo y se queda en su dirección', async (path) => {
    expect((await land(path)).at).toBe(path);
  });
});

describe('las direcciones de antes', () => {
  it('siguen todas las que un instructor o un administrador pudo guardar', () => {
    // /admin/cursos, /admin/personas y /instructor/{alumnos,ventas,citas,perfil} volvieron a ser direcciones de verdad
    const tabs = [
      'productos',
      'instructores',
      'accesos',
      'compras',
      'devoluciones',
      'invitaciones',
      'comisiones',
      'avisos',
      'resenas',
      'cupones',
      'perfiles',
      'blog',
      'registro-anticipado',
    ].map((tab) => `/admin/cursos/${tab}`);
    const screens = (
      ['adminUsers', 'adminBilling', 'adminSettings', 'aiCosts', 'deckCatalogAdmin'] as const
    ).map(screenPath);
    expect(Object.keys(MOVED_PANELS).sort()).toEqual(
      [...tabs, ...screens, '/instructor/materias'].sort(),
    );
  });

  it('cada una apunta a un apartado que existe en su panel, o a su Inicio', () => {
    const known = [
      ...addresses(paths.admin, ADMIN_PLACES),
      ...addresses(paths.instructor, INSTRUCTOR_PLACES),
      // El lado de los promotores en Pagos
      paths.adminPromoters,
    ];
    for (const [from, to] of Object.entries(MOVED_PANELS)) {
      expect(known, from).toContain(to);
      // Quien entraba al panel del instructor se queda en él, y lo mismo el de administración
      expect(to.split('/')[1], from).toBe(from.split('/')[1]);
    }
  });

  it.each(Object.entries(MOVED_PANELS))('%s lleva a %s', async (from, to) => {
    expect((await land(from)).at).toBe(to);
  });

  it('no dejan rastro en el historial, así que atrás no regresa a la dirección vieja', async () => {
    const { router, before } = await land('/admin/cursos/compras');
    await router.navigate(-1);
    await vi.waitFor(
      () => {
        expect(router.state.location.pathname).toBe(before);
      },
      { timeout: 30_000 },
    );
  });

  // A dónde lleva cada archivo se prueba en src/features/instructor/entryScreens.test.tsx
  it('las direcciones de una clase, un cuestionario y una subida tienen su archivo de entrada', () => {
    for (const end of ['clases/clase-dos', 'cuestionarios/uno', 'unidades/uno/subir']) {
      const children = panelsRoutes.find((route) => route.path === paths.instructor)?.children;
      const match = matchRoutes(children ?? [], `/materias/curso-uno/${end}`);
      expect(match?.[0]?.route.lazy, end).toBeDefined();
    }
  });

  it('la página de un curso no redirige', async () => {
    const path = panelsLaneText.instructor.subjectPath('curso-uno');
    expect((await land(path)).at).toBe(path);
  });
});
