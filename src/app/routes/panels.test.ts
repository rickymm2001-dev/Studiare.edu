// Las rutas del panel de cursos del administrador (D2). Cada una carga su pantalla y la construcción de
// pregrado las trae. Las rutas hijas coinciden con las de los textos
import { describe, expect, it } from 'vitest';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { COURSE_ADMIN_CHILDREN, INSTRUCTOR_CHILDREN, panelsRoutes } from './panels';

const { paths } = panelsLaneText;

describe('rutas del carril de paneles', () => {
  it('el panel de cursos cuelga de /admin/cursos con una ruta por sección y su índice', () => {
    const root = panelsRoutes.find((route) => route.path === paths.courseAdmin);
    expect(root).toBeDefined();
    expect(typeof root?.lazy).toBe('function');
    const children = root?.children ?? [];
    expect(children.filter((c) => c.index).length).toBe(1);
    expect(children.filter((c) => !c.index).map((c) => c.path)).toEqual([...COURSE_ADMIN_CHILDREN]);
    for (const child of children) expect(typeof child.lazy).toBe('function');
  });

  it('las secciones de los textos son las rutas hijas', () => {
    const prefix = `${paths.courseAdmin}/`;
    const fromTexts = [
      paths.courseAdminAccess,
      paths.courseAdminOrders,
      paths.courseAdminRefunds,
      paths.courseAdminProducts,
      paths.courseAdminInstructors,
      paths.courseAdminInvites,
      paths.courseAdminCommissions,
      paths.courseAdminAlerts,
      paths.courseAdminReviews,
      paths.courseAdminCoupons,
      paths.courseAdminProfiles,
      paths.courseAdminBlog,
      paths.courseAdminWaitlist,
    ].map((path) => path.slice(prefix.length));
    expect(fromTexts).toEqual([...COURSE_ADMIN_CHILDREN]);
  });

  it.each([
    ['accesos', 'CourseAccessAdminScreen'],
    ['compras', 'CourseOrdersAdminScreen'],
    ['productos', 'CourseProductsAdminScreen'],
    ['instructores', 'CourseInstructorsAdminScreen'],
    ['invitaciones', 'AttributionAdminCard'],
    ['comisiones', 'CommissionsAdminScreen'],
    ['avisos', 'CourseAlertsAdminScreen'],
    ['resenas', 'ReviewsAdminScreen'],
    ['cupones', 'CouponsAdminScreen'],
    ['perfiles', 'InstructorProfilesAdminScreen'],
    ['blog', 'BlogAdminScreen'],
    ['registro-anticipado', 'WaitlistAdminScreen'],
  ])(
    '%s carga %s',
    async (path, name) => {
      const root = panelsRoutes.find((route) => route.path === paths.courseAdmin);
      const child = root?.children?.find((candidate) => candidate.path === path);
      const loaded = await (child?.lazy as () => Promise<{ Component: { name: string } }>)();
      expect(loaded.Component.name).toBe(name);
    },
    30_000,
  );

  it('el marco carga el área del panel', async () => {
    const root = panelsRoutes.find((route) => route.path === paths.courseAdmin);
    const loaded = await (root?.lazy as () => Promise<{ Component: { name: string } }>)();
    expect(loaded.Component.name).toBe('CourseAdminArea');
  }, 30_000);

  it('el panel del instructor cuelga de /instructor con una ruta por pantalla y su índice', () => {
    const root = panelsRoutes.find((route) => route.path === paths.instructor);
    expect(root).toBeDefined();
    const children = root?.children ?? [];
    expect(children.filter((c) => c.index).length).toBe(1);
    expect(children.filter((c) => !c.index).map((c) => c.path)).toEqual([...INSTRUCTOR_CHILDREN]);
    for (const child of children) expect(typeof child.lazy).toBe('function');
  });

  it.each([
    ['materias', 'SubjectsScreen'],
    ['materias/:subjectId', 'SubjectEditorScreen'],
    ['materias/:subjectId/clases/:lessonId', 'LessonEditorScreen'],
    ['alumnos', 'StudentsScreen'],
    ['ventas', 'SalesScreen'],
    ['citas', 'BookingScreen'],
    ['perfil', 'InstructorProfileScreen'],
  ])(
    'instructor %s carga %s',
    async (path, name) => {
      const root = panelsRoutes.find((route) => route.path === paths.instructor);
      const child = root?.children?.find((candidate) => candidate.path === path);
      const loaded = await (child?.lazy as () => Promise<{ Component: { name: string } }>)();
      expect(loaded.Component.name).toBe(name);
    },
    30_000,
  );
});
