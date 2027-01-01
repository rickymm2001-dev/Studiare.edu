// Navegación de cada rol (10.4, D-076 y B3 del plan del cambio). En computadora un riel lateral con
// las secciones arriba y Configuración fija abajo a la izquierda, separada y con el engrane
// (comentario 3). En el teléfono una barra abajo con las secciones marcadas para la barra y Más,
// que abre las demás en una hoja (4.28). Administrador y dueño también estudian, así que ven lo del
// alumno y su grupo de administración (D-076). Aquí solo hay datos y funciones puras. Lo que se pinta
// vive en layout/BottomNav.tsx.
import {
  Award,
  CalendarDays,
  FlaskConical,
  BookOpenCheck,
  ChartLine,
  ClipboardList,
  Coins,
  Database,
  FileText,
  Flag,
  GraduationCap,
  House,
  Info,
  LibraryBig,
  Newspaper,
  NotebookPen,
  PartyPopper,
  Receipt,
  RefreshCw,
  Scale,
  Settings,
  SlidersHorizontal,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import type { Role } from '@/data/schemas/common';
import { t } from '@/i18n/core';
import { commercePaths } from '@/i18n/lanes/commercePaths';
import { contentLaneText } from '@/i18n/lanes/content';
import { examPaths } from '@/i18n/lanes/examPaths';
import { fileCardsPaths } from '@/i18n/lanes/fileCardsPaths';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { screenPath } from './screens';

const courseNav = contentLaneText.nav;

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Solo marca activa la ruta exacta, para que Inicio no quede activo en todas */
  end?: boolean;
  /** Otras rutas que también dejan activa esta sección, como Mazos dentro de Repasar (D-087) */
  alsoActive?: readonly string[];
  /** Solo aparece con esta bandera prendida, como Datos de demostración (5.4) */
  flag?: FeatureFlag;
  /** Se esconde cuando esta bandera está prendida. Repasar y Apuntes dan su lugar a Estudio en pregrado */
  hiddenBy?: FeatureFlag;
  /** Con esa bandera prendida lleva este otro nombre */
  labelWith?: { flag: FeatureFlag; label: string };
}

/** Sección de arriba del riel. Solo estas pueden ir en la barra del teléfono */
export interface MainNavItem extends NavItem {
  /** Va en la barra de abajo del teléfono. Lo demás se abre desde Más (4.28) */
  bar?: boolean;
}

/** Grupo extra del riel, con su línea divisoria y su nombre, como Administración (D-076) */
export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

export interface RoleNav {
  /** Secciones de arriba del riel, en orden */
  main: readonly MainNavItem[];
  /** Grupos que siguen a las secciones, cada uno separado con una línea */
  groups: readonly NavGroup[];
  /** Fijo abajo a la izquierda del riel y al final de Más. Solo Configuración (comentario 3) */
  pinned: readonly NavItem[];
  /**
   * En pregrado el quinto lugar es Cuenta y no Más. Su menú junta lo fijo, con Invitar, Configuración y
   * Ayuda, y los grupos de rol. Lo prende navForRole según la bandera courseArea
   */
  accountMenu?: boolean;
}

/** Un bloque de la hoja Más. Los grupos extra llevan su nombre */
export interface MoreSection {
  label?: string;
  items: readonly NavItem[];
}

const settings: NavItem = {
  path: screenPath('settings'),
  label: t.navItems.settings,
  icon: Settings,
};

/**
 * Lo que pasa al menú de Cuenta en pregrado, antes de Configuración. Progreso y Calendario regresaron al menú principal y
 * las compras son una pestaña de Mis cursos (rediseño de Ricardo del 28 de diciembre de 2026, lámina 4). En la
 * construcción del ENARM la bandera lo esconde
 */
const invite: NavItem = {
  path: shellNavText.paths.invite,
  label: shellNavText.side.invite,
  icon: UserPlus,
  flag: 'inviteArea',
};

/**
 * Ayuda, al final del menú de Cuenta, después de Configuración. Las preguntas frecuentes y el contacto. Solo en
 * pregrado, que es de donde habla la página. Lleva un ícono que el marco ya carga, por el presupuesto del
 * JavaScript inicial
 */
const help: NavItem = {
  path: shellNavText.paths.help,
  label: shellNavText.nav.help,
  icon: Info,
  flag: 'courseArea',
};

/** Lo fijo del alumno. Si invitar da créditos, el renglón lo dice. En el ENARM las banderas dejan solo Configuración */
const studentPinned: readonly NavItem[] = [
  {
    ...invite,
    labelWith: { flag: 'referralRewards', label: shellNavText.account.inviteRewards },
  },
  settings,
  help,
];
/** Lo fijo del instructor y del admin, que tienen Invitar sin la promesa de créditos */
const staffPinned: readonly NavItem[] = [invite, settings, help];

const bank: NavItem = {
  path: screenPath('questionBank'),
  label: t.navItems.bank,
  icon: Database,
  flag: 'enarmArea',
};

const catalogPath = shellNavText.paths.catalog;

/** Si la ruta es el catálogo público o cuelga de él. El carril de contenido registra sus pantallas */
export function isCatalogPath(pathname: string): boolean {
  return (
    pathname === catalogPath ||
    pathname.startsWith(`${catalogPath}/`) ||
    // El carrito, visto sin sesión, lleva la misma barra que el catálogo
    pathname === shellNavText.paths.cart ||
    // El perfil público de un instructor lleva la misma barra
    pathname.startsWith(`${shellNavText.paths.instructors}/`) ||
    // El blog público, la lista y cada entrada, también
    pathname === shellNavText.paths.blog ||
    pathname.startsWith(`${shellNavText.paths.blog}/`)
  );
}

const lessonPrefix = contentLaneText.paths.lesson.replace(':lessonId', '');

/** Si la ruta es la de una clase */
export function isLessonPath(pathname: string): boolean {
  return pathname.startsWith(lessonPrefix);
}

/** A dónde se sale de una pantalla en el marco de enfoque */
export interface FocusExit {
  to: string;
  /** El nombre del lugar, para el texto de la flecha */
  place: string;
}

const toMyCourses: FocusExit = { to: contentLaneText.paths.myCourses, place: courseNav.myCourses };
const toStudy: FocusExit = { to: screenPath('review'), place: shellNavText.nav.study };
const FOCUS_EXITS: readonly (readonly [prefix: string, exit: FocusExit])[] = [
  [contentLaneText.paths.lesson, toMyCourses],
  [contentLaneText.paths.quiz, toMyCourses],
  [examPaths.block, { to: examPaths.index, place: shellNavText.focus.exam }],
  [shellNavText.paths.reviewSession, toStudy],
  [shellNavText.paths.cardEditor, toStudy],
];

/** El cuestionario que se abrió desde una clase lleva su identificador, para regresar a ella y no a Mis cursos */
const LESSON_PARAM = 'clase';
const quizPrefix = contentLaneText.paths.quiz.split(':')[0] ?? contentLaneText.paths.quiz;

/**
 * Las pantallas donde se estudia sin distracciones, la clase, el cuestionario, el examen, la sesión de repaso y el editor
 * de tarjeta. Van sin menú lateral ni dock, con una flecha para salir. Null en las demás. Solo en pregrado
 */
export function focusExitOf(pathname: string, search = ''): FocusExit | null {
  const match = FOCUS_EXITS.find(([pattern]) => {
    const start = pattern.split(':')[0] ?? pattern;
    return pattern.includes(':')
      ? pathname.startsWith(start) && pathname.length > start.length
      : pathname === pattern;
  });
  if (!match) return null;
  const lessonId = pathname.startsWith(quizPrefix)
    ? new URLSearchParams(search).get(LESSON_PARAM)
    : null;
  if (lessonId) {
    return {
      to: contentLaneText.paths.lesson.replace(':lessonId', encodeURIComponent(lessonId)),
      place: shellNavText.focus.lesson,
    };
  }
  return match[1];
}

const studentMain: readonly MainNavItem[] = [
  { path: screenPath('home'), label: t.navItems.home, icon: House, end: true, bar: true },
  // Tienda, el catálogo público, y Mis cursos. Solo en pregrado, en la barra del teléfono (replanteo)
  {
    path: catalogPath,
    label: shellNavText.nav.catalog,
    icon: LibraryBig,
    bar: true,
    // El carrito, el resultado del pago y el perfil de un instructor son parte de la compra
    alsoActive: [
      shellNavText.paths.cart,
      commercePaths.purchaseResult,
      shellNavText.paths.instructors,
    ],
    flag: 'courseArea',
  },
  {
    path: contentLaneText.paths.myCourses,
    label: courseNav.myCourses,
    icon: GraduationCap,
    bar: true,
    // El historial de compras es la segunda pestaña de Mis cursos, y las calificaciones se abren desde cada curso
    alsoActive: [
      shellNavText.paths.purchases,
      contentLaneText.paths.quizGrades.replace('/:blockId', ''),
    ],
    flag: 'courseArea',
  },
  // Repasar y Mazos son una sola sección con pestañas (D-087). Apuntes ya tiene su lugar en el menú
  // (comentario 12), así que Repasar no queda activa en /apuntes
  {
    path: screenPath('review'),
    label: t.navItems.review,
    icon: BookOpenCheck,
    bar: true,
    alsoActive: [screenPath('decks'), screenPath('explore')],
    hiddenBy: 'courseArea',
  },
  // Estudio, la misma pantalla con las pestañas Repasar, Mazos, Buscar y Apuntes. Solo en pregrado
  {
    path: screenPath('review'),
    label: shellNavText.nav.study,
    icon: BookOpenCheck,
    bar: true,
    // El simulador de parcial y Tarjetas desde tus archivos son pestañas de Estudio
    alsoActive: [
      screenPath('decks'),
      screenPath('explore'),
      screenPath('outlines'),
      examPaths.index,
      fileCardsPaths.index,
    ],
    flag: 'courseArea',
  },
  {
    path: screenPath('outlines'),
    label: t.navItems.outlines,
    icon: NotebookPen,
    hiddenBy: 'courseArea',
  },
  {
    path: screenPath('simulatorSetup'),
    label: t.navItems.simulate,
    icon: ClipboardList,
    bar: true,
    flag: 'enarmArea',
  },
  {
    path: screenPath('progress'),
    label: t.navItems.progress,
    icon: ChartLine,
    bar: true,
    hiddenBy: 'courseArea',
  },
  // En pregrado Progreso y Calendario van después de Estudio. En el teléfono se abren desde Cuenta, porque la barra de
  // abajo se queda en cinco lugares
  {
    path: screenPath('progress'),
    label: t.navItems.progress,
    icon: ChartLine,
    flag: 'courseArea',
  },
  {
    path: screenPath('calendar'),
    label: t.navItems.calendar,
    icon: CalendarDays,
  },
  // Blog, la lista y sus entradas. Solo con la bandera blog. En el teléfono también se abre desde Cuenta
  {
    path: shellNavText.paths.blog,
    label: shellNavText.nav.blog,
    icon: Newspaper,
    flag: 'blog',
  },
  {
    path: screenPath('tutor'),
    label: t.navItems.tutor,
    icon: GraduationCap,
    flag: 'enarmArea',
  },
  { path: screenPath('party'), label: t.navItems.party, icon: PartyPopper, flag: 'enarmArea' },
];

const adminGroup: NavGroup = {
  label: t.navItems.admin,
  items: [
    // En pregrado toda la administración es una entrada y sus apartados van en el menú de adentro. Las entradas sueltas
    // son las del ENARM. Lleva end porque Datos de demostración también cuelga de /admin y tiene la suya
    {
      path: panelsNav.paths.admin,
      label: panelsNav.admin.nav,
      icon: SlidersHorizontal,
      flag: 'courseArea',
      end: true,
      alsoActive: [
        ...Object.values(panelsNav.adminPanels),
        ...Object.values(panelsNav.adminDrawers),
      ].map((id) => `${panelsNav.paths.admin}/${id}`),
    },
    {
      path: screenPath('adminUsers'),
      label: t.navItems.users,
      icon: Users,
      hiddenBy: 'courseArea',
    },
    // Pagos, facturas y códigos de influencer (B10)
    {
      path: screenPath('adminBilling'),
      label: t.navItems.billing,
      icon: Receipt,
      hiddenBy: 'courseArea',
    },
    {
      path: screenPath('aiCosts'),
      label: t.navItems.costs,
      icon: Coins,
      hiddenBy: 'courseArea',
    },
    // Auditoría de la IA (B12), la compuerta 1 de los motores de IA
    {
      path: screenPath('aiAudit'),
      label: t.navItems.audit,
      icon: ClipboardList,
      flag: 'enarmArea',
    },
    // Calibración nocturna del modelo del alumno (B14). Con un ícono que ya carga la app
    {
      path: screenPath('calibrationAdmin'),
      label: t.screens.calibrationAdmin.title,
      icon: Scale,
      flag: 'enarmArea',
    },
    // Sin engrane, que es solo de Configuración (comentario 3)
    {
      path: screenPath('adminSettings'),
      label: t.navItems.platform,
      icon: SlidersHorizontal,
      hiddenBy: 'courseArea',
    },
    bank,
    // Banco en la nube (B11). Con íconos que ya carga la app, por el presupuesto del JavaScript inicial.
    // Database ya es del Banco del médico y los mazos comparten el de Repasar y Mazos
    {
      path: screenPath('bankAdmin'),
      label: t.screens.bankAdmin.title,
      icon: RefreshCw,
      flag: 'enarmArea',
    },
    {
      path: screenPath('physicianReviews'),
      label: t.screens.physicianReviews.title,
      icon: Award,
      flag: 'enarmArea',
    },
    {
      path: screenPath('deckCatalogAdmin'),
      label: t.screens.deckCatalogAdmin.title,
      icon: BookOpenCheck,
      hiddenBy: 'courseArea',
    },
    // Único lugar para cambiar de base y generar alumnos simulados. En producción se esconde (5.4)
    {
      path: screenPath('demoData'),
      label: t.screens.demoData.title,
      icon: FlaskConical,
      flag: 'demoTools',
    },
  ],
};

// Panel del instructor. Una sola pantalla con paneles. Solo en pregrado
const instructorGroup: NavGroup = {
  label: panelsNav.instructor.nav,
  items: [
    {
      path: panelsNav.paths.instructor,
      label: panelsNav.instructor.nav,
      icon: GraduationCap,
      flag: 'courseArea',
    },
  ],
};

const studentNav: RoleNav = { main: studentMain, groups: [], pinned: studentPinned };
const instructorNav: RoleNav = {
  main: studentMain,
  groups: [instructorGroup],
  pinned: staffPinned,
};
const adminNav: RoleNav = {
  main: studentMain,
  // Un administrador y el dueño también dan cursos, sin cambiar de rol (20270112000001_admin_as_instructor.sql)
  groups: [adminGroup, instructorGroup],
  pinned: staffPinned,
};

export const NAV_BY_ROLE: Record<Role, RoleNav> = {
  student: studentNav,
  // El instructor ve la app del alumno y, aparte, su panel (D1)
  instructor: instructorNav,
  physician: {
    main: [
      { ...bank, bar: true },
      {
        path: screenPath('agreement'),
        label: t.navItems.agreement,
        icon: Scale,
        bar: true,
        flag: 'enarmArea',
      },
      {
        path: screenPath('aiDrafts'),
        label: t.navItems.drafts,
        icon: FileText,
        bar: true,
        flag: 'enarmArea',
      },
      {
        path: screenPath('contentReports'),
        label: t.navItems.reports,
        icon: Flag,
        bar: true,
        flag: 'enarmArea',
      },
      // Fuera de la barra del teléfono, que ya trae cuatro. Se abre desde Más
      {
        path: screenPath('aiAudit'),
        label: t.navItems.audit,
        icon: ClipboardList,
        flag: 'enarmArea',
      },
    ],
    groups: [],
    pinned: [settings],
  },
  admin: adminNav,
  owner: adminNav,
};

/** Pantalla de entrada de cada rol */
export const HOME_BY_ROLE: Record<Role, string> = {
  student: screenPath('home'),
  instructor: screenPath('home'),
  physician: screenPath('questionBank'),
  admin: screenPath('home'),
  owner: screenPath('home'),
};

/** Lo que va en la barra del teléfono, en el orden del menú */
export function phoneBarItems(nav: RoleNav): MainNavItem[] {
  return nav.main.filter((item) => item.bar === true);
}

/** Cuántas secciones caben en línea en la barra superior de computadora. Las demás van en Más (D-150) */
export const TOP_BAR_MAX = 6;

/** Lo que va en línea en la barra superior de computadora */
export function topBarItems(nav: RoleNav): MainNavItem[] {
  return nav.main.slice(0, TOP_BAR_MAX);
}

/**
 * Lo que abre Más en computadora. Las secciones que no caben en la barra, luego cada grupo con su
 * nombre y al final Configuración. Sin bloques vacíos
 */
export function topMoreSections(nav: RoleNav): MoreSection[] {
  const sections: MoreSection[] = [
    { items: nav.main.slice(TOP_BAR_MAX) },
    ...nav.groups,
    { items: nav.pinned },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/** Más de computadora queda activa cuando la pantalla abierta es una de las suyas */
export function isTopMoreActive(nav: RoleNav, pathname: string): boolean {
  return topMoreSections(nav).some((section) =>
    section.items.some((item) => isNavItemActive(item, pathname)),
  );
}

/**
 * Lo que abre Más en el teléfono. Primero las secciones que no caben en la barra, luego cada grupo
 * con su nombre y al final lo fijo, igual que en el riel. Sin bloques vacíos
 */
export function moreSections(nav: RoleNav): MoreSection[] {
  const sections: MoreSection[] = [
    { items: nav.main.filter((item) => item.bar !== true) },
    ...nav.groups,
    { items: nav.pinned },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/**
 * Lo que abre Cuenta en pregrado. Lo fijo, con Invitar, Configuración y Ayuda, y luego cada grupo de rol, Instructor y
 * Administración, con su nombre. Sin el menú lateral, como en el teléfono, trae primero las secciones que no caben en la
 * barra de abajo, Progreso y Calendario. Sin bloques vacíos
 */
export function accountSections(nav: RoleNav, sideMenu = false): MoreSection[] {
  // Un grupo con una sola entrada que se llama igual va sin su nombre, para no decir dos veces Administración
  const groups = nav.groups.map(({ label, items }): MoreSection =>
    items.length === 1 && items[0]?.label === label ? { items } : { label, items },
  );
  const rest = sideMenu ? [] : nav.main.filter((item) => item.bar !== true);
  return [{ items: rest }, { items: nav.pinned }, ...groups].filter(
    (section) => section.items.length > 0,
  );
}

/** Cuenta queda activa cuando la pantalla abierta es una de las suyas */
export function isAccountActive(nav: RoleNav, pathname: string, sideMenu = false): boolean {
  return accountSections(nav, sideMenu).some((section) =>
    section.items.some((item) => isNavItemActive(item, pathname)),
  );
}

/**
 * La sección está activa en su ruta, en las que cuelgan de ella y en las que declara, como Mazos
 * dentro de Repasar. Con end de la suya solo cuenta la ruta exacta
 */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  const within = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const own = item.end ? pathname === item.path : within(item.path);
  return own || (item.alsoActive ?? []).some(within);
}

/** Más queda activa cuando la pantalla abierta es una de las suyas */
export function isMoreActive(nav: RoleNav, pathname: string): boolean {
  return moreSections(nav).some((section) =>
    section.items.some((item) => isNavItemActive(item, pathname)),
  );
}

/**
 * El menú de un rol sin lo que esconden las banderas apagadas. Lo usa el marco de la app. Las
 * pruebas pueden pasar cómo leer cada bandera
 */
export function navForRole(
  role: Role,
  enabled: (flag: FeatureFlag) => boolean = (flag) => isFeatureEnabled(flag),
): RoleNav {
  const visible = <T extends NavItem>(items: readonly T[]) =>
    items
      .filter(
        (item) =>
          (item.flag === undefined || enabled(item.flag)) &&
          (item.hiddenBy === undefined || !enabled(item.hiddenBy)),
      )
      .map((item) =>
        item.labelWith && enabled(item.labelWith.flag)
          ? { ...item, label: item.labelWith.label }
          : item,
      );
  const nav = NAV_BY_ROLE[role];
  return {
    main: visible(nav.main),
    groups: nav.groups
      .map((group) => ({ ...group, items: visible(group.items) }))
      .filter((group) => group.items.length > 0),
    pinned: visible(nav.pinned),
    accountMenu: enabled('courseArea') && role !== 'physician',
  };
}
