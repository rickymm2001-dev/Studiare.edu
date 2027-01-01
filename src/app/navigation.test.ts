// Menú de cada rol (B3 del plan del cambio). En computadora las secciones arriba y Configuración fija
// abajo, sola y con el engrane (comentario 3). En el teléfono la barra con lo marcado para ella y Más
// con lo demás (4.28). Plan, Logros y Perfil ya no están (comentarios 6, 13 y 14).
import { Settings } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import type { Audience } from '@/config/audience';
import { RoleSchema, type Role } from '@/data/schemas/common';
import { t } from '@/i18n/es-MX';
import {
  accountSections,
  isAccountActive,
  focusExitOf,
  navForRole,
  HOME_BY_ROLE,
  NAV_BY_ROLE,
  isMoreActive,
  isNavItemActive,
  moreSections,
  phoneBarItems,
  type NavItem,
  type RoleNav,
} from './navigation';
import { SCREENS, screenPath } from './screens';
import { quizGradesPath } from '@/features/quiz/paths';
import { contentLaneText } from '@/i18n/lanes/content';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { shellNavText } from '@/i18n/lanes/shellNav';

/** El menú tal como lo ve cada construcción. Desarrollo, para que Datos de demostración también cuente */
const flagsFor =
  (audience: Audience) =>
  (flag: FeatureFlag): boolean =>
    isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience });
const navFor = (role: Role, audience: Audience): RoleNav => navForRole(role, flagsFor(audience));
/** El menú de pregrado como sale publicado, sin las herramientas de desarrollo */
const published = (role: Role): RoleNav =>
  navForRole(role, (flag) =>
    isFeatureEnabled(flag, { appEnv: 'production', stored: null, audience: 'pregrado' }),
  );
/** La construcción del ENARM, que no debe cambiar con la tienda */
const ENARM = (role: Role): RoleNav => navFor(role, 'enarm');

const ROLES = RoleSchema.options;
const labels = (items: readonly NavItem[]) => items.map((item) => item.label);
const allItems = (nav: RoleNav): NavItem[] => [
  ...nav.main,
  ...nav.groups.flatMap((group) => group.items),
  ...nav.pinned,
];
const item = (role: Role, path: string): NavItem => {
  const found = allItems(NAV_BY_ROLE[role]).find((entry) => entry.path === path);
  if (!found) throw new Error(`No hay ${path} en el menú de ${role}`);
  return found;
};

const STUDENT_MAIN = [
  t.navItems.home,
  t.navItems.review,
  t.navItems.outlines,
  t.navItems.simulate,
  t.navItems.progress,
  t.navItems.calendar,
  t.navItems.tutor,
  t.navItems.party,
];
const ADMIN_GROUP = [
  t.navItems.users,
  // Pagos, facturas y códigos de influencer (B10)
  t.navItems.billing,
  t.navItems.costs,
  // Auditoría de la IA (B12). Es la misma pantalla del médico y la usa el administrador para abrir los motores
  t.navItems.audit,
  // Calibración nocturna del modelo del alumno (B14), después de la Auditoría de la IA
  t.screens.calibrationAdmin.title,
  t.navItems.platform,
  t.navItems.bank,
  // Banco en la nube (B11). Banco y Sheet, Revisiones y Catálogo de mazos
  t.screens.bankAdmin.title,
  t.screens.physicianReviews.title,
  t.screens.deckCatalogAdmin.title,
  t.screens.demoData.title,
];
const STUDENT_BAR = [t.navItems.home, t.navItems.review, t.navItems.simulate, t.navItems.progress];
const PHYSICIAN_BAR = [
  t.navItems.bank,
  t.navItems.agreement,
  t.navItems.drafts,
  t.navItems.reports,
];

// Lo que el médico ve arriba en el riel. Su cuarta sección es Reportes y la Auditoría de la IA va
// después, fuera de la barra del teléfono
const PHYSICIAN_MAIN = [...PHYSICIAN_BAR, t.navItems.audit];

describe('menú en computadora', () => {
  it('alumno. Arriba sus ocho secciones y abajo solo Configuración, con el engrane', () => {
    const nav = ENARM('student');
    expect(labels(nav.main)).toEqual(STUDENT_MAIN);
    expect(nav.groups).toEqual([]);
    expect(labels(nav.pinned)).toEqual([t.navItems.settings]);
    expect(nav.pinned[0]?.path).toBe(screenPath('settings'));
    expect(nav.pinned[0]?.icon).toBe(Settings);
  });

  it.each(['admin', 'owner'] as const)(
    '%s. Lo del alumno, su grupo de administración y Configuración abajo',
    (role) => {
      const nav = ENARM(role);
      expect(labels(nav.main)).toEqual(STUDENT_MAIN);
      expect(nav.groups.map((group) => group.label)).toEqual([t.navItems.admin]);
      expect(labels(nav.groups[0]?.items ?? [])).toEqual(ADMIN_GROUP);
      expect(labels(nav.pinned)).toEqual([t.navItems.settings]);
    },
  );

  it('médico. Banco, Acuerdo, Borradores, Reportes y Auditoría de la IA, y Configuración abajo sin Perfil', () => {
    const nav = ENARM('physician');
    expect(labels(nav.main)).toEqual(PHYSICIAN_MAIN);
    expect(nav.groups).toEqual([]);
    expect(labels(nav.pinned)).toEqual([t.navItems.settings]);
  });

  it.each(ROLES)(
    '%s. Sin Plan, Logros ni Perfil, y solo Configuración lleva el engrane',
    (role) => {
      const items = allItems(ENARM(role));
      for (const gone of ['Plan', 'Logros', 'Perfil']) expect(labels(items)).not.toContain(gone);
      for (const path of ['/planificador', '/logros', '/perfil']) {
        expect(items.map((entry) => entry.path)).not.toContain(path);
      }
      expect(labels(items.filter((entry) => entry.icon === Settings))).toEqual([
        t.navItems.settings,
      ]);
    },
  );

  it.each(ROLES)('%s. Cada entrada abre una pantalla registrada, sin repetir', (role) => {
    const paths = allItems(ENARM(role)).map((entry) => entry.path);
    const known = new Set(Object.values(SCREENS).map((screen) => screen.path));
    expect(paths.every((path) => known.has(path))).toBe(true);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain(HOME_BY_ROLE[role]);
  });
});

describe('menú en el teléfono', () => {
  it('alumno. Inicio, Repasar, Simular y Progreso en la barra, y Más con Apuntes, Calendario, Tutor, Party y Configuración', () => {
    const nav = ENARM('student');
    expect(labels(phoneBarItems(nav))).toEqual(STUDENT_BAR);
    const more = moreSections(nav);
    expect(more.map((section) => labels(section.items))).toEqual([
      [t.navItems.outlines, t.navItems.calendar, t.navItems.tutor, t.navItems.party],
      [t.navItems.settings],
    ]);
    expect(more.map((section) => section.label)).toEqual([undefined, undefined]);
  });

  it.each(['admin', 'owner'] as const)(
    '%s. La misma barra y en Más su grupo de administración con nombre, antes de Configuración',
    (role) => {
      const nav = ENARM(role);
      expect(labels(phoneBarItems(nav))).toEqual(STUDENT_BAR);
      const more = moreSections(nav);
      expect(more.map((section) => section.label)).toEqual([
        undefined,
        t.navItems.admin,
        undefined,
      ]);
      expect(more.map((section) => labels(section.items))).toEqual([
        [t.navItems.outlines, t.navItems.calendar, t.navItems.tutor, t.navItems.party],
        ADMIN_GROUP,
        [t.navItems.settings],
      ]);
    },
  );

  it('médico. Sus cuatro secciones en la barra y en Más la Auditoría de la IA y Configuración', () => {
    const nav = ENARM('physician');
    expect(labels(phoneBarItems(nav))).toEqual(PHYSICIAN_BAR);
    expect(moreSections(nav).map((section) => labels(section.items))).toEqual([
      [t.navItems.audit],
      [t.navItems.settings],
    ]);
  });

  it.each(ROLES)('%s. La barra cabe en cinco lugares contando Más', (role) => {
    expect(phoneBarItems(ENARM(role)).length + 1).toBeLessThanOrEqual(5);
  });

  it.each(ROLES)('%s. Lo que no va en la barra está en Más, una sola vez', (role) => {
    const nav = ENARM(role);
    const phone = [
      ...phoneBarItems(nav),
      ...moreSections(nav).flatMap((section) => section.items),
    ].map((entry) => entry.path);
    expect(new Set(phone).size).toBe(phone.length);
    expect([...phone].sort()).toEqual(
      allItems(nav)
        .map((entry) => entry.path)
        .sort(),
    );
  });

  it('una sección sin nada fuera de la barra no deja bloques vacíos en Más', () => {
    const nav: RoleNav = {
      main: [{ ...item('student', screenPath('home')), bar: true }],
      groups: [{ label: t.navItems.admin, items: [] }],
      pinned: [],
    };
    expect(moreSections(nav)).toEqual([]);
    expect(isMoreActive(nav, screenPath('home'))).toBe(false);
  });
});

describe('sección activa', () => {
  const review = item('student', screenPath('review'));

  it('Repasar se marca en Mazos y en Explorar, pero ya no en Apuntes (comentario 12)', () => {
    expect(isNavItemActive(review, screenPath('review'))).toBe(true);
    expect(isNavItemActive(review, screenPath('decks'))).toBe(true);
    expect(isNavItemActive(review, screenPath('explore'))).toBe(true);
    expect(isNavItemActive(review, screenPath('outlines'))).toBe(false);
    expect(isNavItemActive(item('student', screenPath('outlines')), '/apuntes')).toBe(true);
  });

  it('Inicio solo en su ruta exacta y Simular también en sus pantallas internas', () => {
    const home = item('student', screenPath('home'));
    expect(isNavItemActive(home, '/')).toBe(true);
    expect(isNavItemActive(home, screenPath('progress'))).toBe(false);
    const simulate = item('student', screenPath('simulatorSetup'));
    expect(isNavItemActive(simulate, screenPath('exam'))).toBe(true);
    // Una ruta que solo empieza igual no cuenta
    expect(isNavItemActive(simulate, '/simulaciones')).toBe(false);
  });

  it('Plataforma del admin no deja activa Configuración', () => {
    const settings = item('admin', screenPath('settings'));
    expect(isNavItemActive(settings, screenPath('adminSettings'))).toBe(false);
    expect(
      isNavItemActive(item('admin', screenPath('adminSettings')), '/admin/configuracion'),
    ).toBe(true);
  });

  it('Más se marca cuando la pantalla abierta es una de las suyas', () => {
    const student = ENARM('student');
    for (const key of ['outlines', 'tutor', 'party', 'settings'] as const) {
      expect(isMoreActive(student, screenPath(key)), key).toBe(true);
    }
    for (const key of ['home', 'review', 'decks', 'simulatorSetup', 'progress'] as const) {
      expect(isMoreActive(student, screenPath(key)), key).toBe(false);
    }
    expect(isMoreActive(ENARM('admin'), screenPath('adminUsers'))).toBe(true);
    expect(isMoreActive(ENARM('physician'), screenPath('settings'))).toBe(true);
    expect(isMoreActive(ENARM('physician'), screenPath('questionBank'))).toBe(false);
  });
});

describe('banderas en el menú (5.4)', () => {
  const demoPath = screenPath('demoData');
  const paths = (role: Role, on: boolean) =>
    navForRole(role, () => on).groups.flatMap((group) => group.items.map((item) => item.path));

  it('Datos de demostración solo aparece para el admin con demoTools prendida', () => {
    expect(paths('admin', true)).toContain(demoPath);
    expect(paths('owner', true)).toContain(demoPath);
    expect(paths('admin', false)).not.toContain(demoPath);
    expect(paths('student', true)).not.toContain(demoPath);
  });

  it('con todas las banderas prendidas el menú es el declarado, salvo lo que esconde courseArea', () => {
    for (const role of RoleSchema.options) {
      const nav = navForRole(role, () => true);
      const shown = (items: readonly NavItem[]) =>
        items
          .filter((item) => item.hiddenBy === undefined)
          // El nombre que va con su bandera, como Invitar cuando da créditos
          .map((item) => ({ ...item, label: item.labelWith?.label ?? item.label }));
      expect(nav.main).toEqual(shown(NAV_BY_ROLE[role].main));
      expect(nav.pinned).toEqual(shown(NAV_BY_ROLE[role].pinned));
    }
  });
});

describe('el instructor ve la app del alumno', () => {
  it('tiene el mismo menú y la misma pantalla de inicio que el alumno, sin áreas de equipo', () => {
    expect(ENARM('instructor')).toEqual(ENARM('student'));
    expect(HOME_BY_ROLE.instructor).toBe(HOME_BY_ROLE.student);
    expect(ENARM('instructor').groups).toEqual([]);
  });
});

describe('menú de pregrado, replanteo', () => {
  const nav = contentLaneText.nav;
  const catalog = shellNavText.nav.catalog;

  it('el menú principal es Inicio, Tienda, Mis cursos, Estudio, Progreso y Calendario, y las cuatro primeras van en la barra del teléfono', () => {
    const student = navFor('student', 'pregrado');
    const expected = [t.navItems.home, catalog, nav.myCourses, shellNavText.nav.study];
    expect(labels(student.main)).toEqual([...expected, t.navItems.progress, t.navItems.calendar]);
    expect(labels(phoneBarItems(student))).toEqual(expected);
    expect(student.accountMenu).toBe(true);
  });

  it('Invitar, Configuración y Ayuda van en Cuenta. En el teléfono van antes Progreso y Calendario, que no caben en la barra', () => {
    const student = navFor('student', 'pregrado');
    const pinned = [shellNavText.account.inviteRewards, t.navItems.settings, shellNavText.nav.help];
    expect(accountSections(student, true).map((section) => labels(section.items))).toEqual([
      pinned,
    ]);
    expect(accountSections(student).map((section) => labels(section.items))).toEqual([
      [t.navItems.progress, t.navItems.calendar],
      pinned,
    ]);
    // Ayuda lleva a su página y deja Cuenta marcada cuando está abierta
    const help = student.pinned.at(-1);
    expect(help?.path).toBe('/ayuda');
    expect(isAccountActive(student, '/ayuda')).toBe(true);
    // En el ENARM la página de Ayuda no existe y el menú no la ofrece
    expect(labels(allItems(navFor('student', 'enarm')))).not.toContain(shellNavText.nav.help);
    const everything = allItems(student);
    // La tienda de antes ya no existe. Tienda es ahora el nombre de /cursos
    expect(everything.map((entry) => entry.path)).not.toContain('/tienda');
    // Las compras son una pestaña de Mis cursos y no otra entrada
    expect(everything.map((entry) => entry.path)).not.toContain(shellNavText.paths.purchases);
    const mine = student.main.find((entry) => entry.label === nav.myCourses);
    expect(mine && isNavItemActive(mine, shellNavText.paths.purchases)).toBe(true);
    expect(mine && isNavItemActive(mine, quizGradesPath('unidad-1'))).toBe(true);
  });

  it('sin los créditos prendidos, Invitar no promete créditos', () => {
    const nav = navForRole('student', (flag) => flag !== 'referralRewards');
    expect(nav.pinned.map((entry) => entry.label)).toContain(referralsLaneText.nav.invite);
    expect(nav.pinned.map((entry) => entry.label)).not.toContain(
      shellNavText.account.inviteRewards,
    );
  });

  it.each(ROLES)('%s. El blog no sale en el menú mientras su bandera esté apagada', (role) => {
    expect(labels(allItems(published(role)))).not.toContain(shellNavText.nav.blog);
  });

  it('las pantallas de una sola tarea tienen una salida fija, y las demás conservan el menú', () => {
    const at = (path: string) => focusExitOf(path)?.to ?? null;
    expect(at('/repasar/sesion')).toBe(screenPath('review'));
    expect(at('/repasar/tarjeta')).toBe(screenPath('review'));
    expect(at('/simulador/bloque-1')).toBe('/simulador');
    expect(at('/clase/clase-1')).toBe('/mis-cursos');
    expect(at('/cuestionario/cuestionario-1')).toBe('/mis-cursos');
    // El cuestionario que se abrió desde una clase regresa a esa clase
    expect(focusExitOf('/cuestionario/cuestionario-1', '?clase=clase-1')).toEqual({
      to: '/clase/clase-1',
      place: shellNavText.focus.lesson,
    });
    expect(focusExitOf('/clase/clase-2', '?clase=clase-1')?.to).toBe('/mis-cursos');
    // La dirección sin su identificador no es una clase ni un cuestionario
    expect(at('/clase/')).toBeNull();
    expect(at('/cuestionario/')).toBeNull();
    for (const path of [
      '/',
      '/simulador',
      '/repasar',
      '/mis-cursos',
      '/cursos',
      '/calificaciones/bloque-1',
      '/administracion',
    ]) {
      expect(at(path), path).toBeNull();
    }
  });

  it('el Panel del instructor vive en Cuenta, en una sola entrada y sin decir dos veces su nombre', () => {
    const sections = accountSections(navFor('instructor', 'pregrado'), true);
    expect(sections).toHaveLength(2);
    expect(sections[1]?.label).toBeUndefined();
    expect(sections[1]?.items.map(({ label, path }) => [label, path])).toEqual([
      [panelsNav.instructor.nav, panelsNav.paths.instructor],
    ]);
  });

  it.each(['admin', 'owner'] as const)(
    '%s. En Cuenta van Administración y el Panel del instructor, cada uno en una sola entrada',
    (role) => {
      const sections = accountSections(published(role), true);
      expect(sections.slice(1).map((section) => section.label)).toEqual([undefined, undefined]);
      expect(
        sections.slice(1).map((section) => section.items.map(({ label, path }) => [label, path])),
      ).toEqual([
        [[panelsNav.admin.nav, panelsNav.paths.admin]],
        [[panelsNav.instructor.nav, panelsNav.paths.instructor]],
      ]);
      expect(isAccountActive(published(role), panelsNav.paths.instructor)).toBe(true);
    },
  );

  it('con Datos de demostración, que no existe en producción, el grupo sí lleva su nombre', () => {
    const [, admin] = accountSections(navFor('admin', 'pregrado'), true);
    expect(admin?.label).toBe(t.navItems.admin);
    expect(labels(admin?.items ?? [])).toEqual([panelsNav.admin.nav, t.screens.demoData.title]);
  });

  it.each(ROLES)('%s. Ninguna entrada lleva a una dirección que ya se movió a un panel', (role) => {
    const paths = allItems(navFor(role, 'pregrado')).map((entry) => entry.path);
    expect(paths.filter((path) => path in MOVED_PANELS)).toEqual([]);
  });

  it('cada panel sigue activo en sus apartados, y Administración no en Datos de demostración', () => {
    const course = panelsLaneText.instructor.subjectPath('curso-uno');
    const instructor = navFor('instructor', 'pregrado');
    expect(isAccountActive(instructor, panelsNav.paths.instructor)).toBe(true);
    expect(isAccountActive(instructor, course)).toBe(true);
    const admin = published('admin');
    expect(isAccountActive(admin, panelsNav.paths.admin)).toBe(true);
    expect(isAccountActive(admin, panelsNav.paths.adminCourses)).toBe(true);
    expect(isAccountActive(admin, panelsNav.paths.adminSettings)).toBe(true);
    expect(isAccountActive(admin, screenPath('demoData'))).toBe(false);
  });

  it('Tienda apunta a /cursos y Estudio a Repasar, activa también en mazos, buscar y apuntes', () => {
    const student = navFor('student', 'pregrado');
    const cursos = student.main.find((entry) => entry.label === catalog);
    const study = student.main.find((entry) => entry.label === shellNavText.nav.study);
    expect(cursos?.path).toBe('/cursos');
    expect(cursos && isNavItemActive(cursos, '/cursos/anatomia/bloque-1')).toBe(true);
    expect(study?.path).toBe(screenPath('review'));
    for (const key of ['review', 'decks', 'explore', 'outlines'] as const) {
      expect(study && isNavItemActive(study, screenPath(key)), key).toBe(true);
    }
    expect(study && isNavItemActive(study, screenPath('progress'))).toBe(false);
  });

  it('Cuenta se marca en sus pantallas', () => {
    const student = navFor('student', 'pregrado');
    expect(isAccountActive(student, screenPath('progress'))).toBe(true);
    // Con el menú lateral Progreso ya se marca ahí
    expect(isAccountActive(student, screenPath('progress'), true)).toBe(false);
    expect(isAccountActive(student, screenPath('settings'))).toBe(true);
    expect(isAccountActive(student, screenPath('review'))).toBe(false);
  });

  it.each(ROLES)('%s. En pregrado la barra cabe en cinco lugares contando Cuenta', (role) => {
    expect(phoneBarItems(navFor(role, 'pregrado')).length + 1).toBeLessThanOrEqual(5);
  });

  it.each(ROLES)(
    '%s. En la construcción del ENARM no hay Cursos, Mis cursos, Estudio ni Cuenta',
    (role) => {
      const enarm = ENARM(role);
      const items = allItems(enarm).map((entry) => entry.path);
      expect(items).not.toContain(contentLaneText.paths.store);
      expect(items).not.toContain(contentLaneText.paths.myCourses);
      expect(items).not.toContain(referralsLaneText.paths.invite);
      expect(labels(allItems(enarm))).not.toContain(shellNavText.nav.study);
      expect(enarm.accountMenu).toBe(false);
    },
  );

  it('las rutas del menú de pregrado no se repiten, salvo Estudio y el resto de lo suyo', () => {
    const paths = allItems(navFor('student', 'pregrado')).map((entry) => entry.path);
    expect(paths).toContain('/mis-cursos');
    expect(new Set(paths).size).toBe(paths.length);
  });
});
