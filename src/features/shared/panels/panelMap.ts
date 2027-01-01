// El mapa de los dos paneles, Administración y el del instructor. Qué apartados trae el menú, en qué orden, qué pestañas
// lleva cada uno y qué bandera los prende. Sin sus pantallas, que las ponen AdminBoardScreen e InstructorBoardScreen, para
// que el buscador también lo lea sin bajar un panel entero (src/features/admin/panelSearch.ts)
import {
  Bell,
  BookOpen,
  DollarSign,
  House,
  IdCard,
  MessageCircle,
  Newspaper,
  Receipt,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { boardsText } from '@/i18n/lanes/boards';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import {
  HOME_SECTION,
  searchOfTab,
  sectionPath,
  visiblePlaces,
  type PanelGroup,
  type PanelPlace,
  type PanelSection,
} from './panelSections';

const { admin, instructor } = boardsText;
const { adminPanels, adminDrawers, adminTabs, instructorPanels, instructorTabs } = panelsNav;

export const ADMIN_PLACES: readonly PanelPlace[] = [
  { id: HOME_SECTION, title: panelFrameText.home, heading: admin.title, icon: House, bare: true },
  {
    id: adminPanels.courses,
    ...admin.sections.courses,
    icon: BookOpen,
    tabs: [
      {
        id: adminTabs.courses.prices,
        label: admin.tabs.prices,
        ...admin.panels.courses,
        was: adminPanels.courses,
      },
      // En estas tres la tarjeta ya la lleva la tabla
      {
        id: adminTabs.courses.approvals,
        label: admin.tabs.approvals,
        ...admin.panels.approvals,
        bare: true,
      },
      {
        id: adminTabs.courses.waitlist,
        label: admin.tabs.waitlist,
        phoneOmits: admin.tabs.waitlistOmits,
        ...admin.panels.waitlist,
        bare: true,
      },
      {
        id: adminTabs.courses.coupons,
        label: admin.tabs.coupons,
        ...admin.panels.coupons,
        flag: 'courseCart',
        bare: true,
      },
    ],
  },
  {
    id: adminPanels.sales,
    ...admin.sections.sales,
    icon: DollarSign,
    tabs: [
      {
        id: adminTabs.sales.orders,
        label: admin.tabs.orders,
        ...admin.panels.sales,
        was: adminPanels.sales,
      },
      {
        id: adminTabs.sales.payments,
        label: admin.tabs.payments,
        ...admin.payments,
        was: adminPanels.commissions,
      },
    ],
  },
  {
    id: adminPanels.people,
    ...admin.sections.people,
    icon: Users,
    bare: true,
    // Las cifras de arriba de la tabla ya dicen cuántos hay
    alertOnly: true,
  },
  {
    id: adminPanels.community,
    ...admin.sections.community,
    icon: MessageCircle,
    tabs: [
      {
        id: adminTabs.community.support,
        label: admin.tabs.support,
        ...admin.panels.support,
        flag: 'courseSupport',
      },
      {
        id: adminTabs.community.reviews,
        label: admin.tabs.reviews,
        ...admin.panels.reviews,
        flag: 'courseReviews',
      },
      {
        id: adminTabs.community.alumni,
        label: admin.tabs.alumni,
        ...admin.panels.alumni,
        flag: 'alumniReviews',
      },
    ],
  },
  {
    id: adminDrawers.alerts,
    ...admin.sections.review,
    screen: adminBoardText.alerts.title,
    hint: adminBoardText.alerts.hint,
    icon: Bell,
    // Trae sus propias pestañas, y la de avisos ya dice cuántos hay
    quiet: true,
    bare: true,
  },
  {
    id: adminPanels.blog,
    ...admin.sections.blog,
    icon: Newspaper,
    flag: 'blog',
    quiet: true,
    bare: true,
  },
  {
    id: adminDrawers.settings,
    ...admin.sections.settings,
    icon: SlidersHorizontal,
    // Configuración va primero, porque /admin/ajustes ya la abría y así está en los enlaces guardados
    tabs: [
      {
        id: adminTabs.settings.general,
        label: admin.tabs.general,
        title: adminBoardText.settings.title,
        hint: adminBoardText.settings.hint,
        was: adminDrawers.settings,
      },
      {
        id: adminTabs.settings.features,
        label: admin.tabs.features,
        ...adminSettingsText.panels.settings,
      },
      {
        id: adminTabs.settings.rules,
        label: admin.tabs.rules,
        ...adminSettingsText.panels.rules,
      },
      {
        id: adminTabs.settings.log,
        label: admin.tabs.log,
        ...adminSettingsText.panels.log,
        bare: true,
      },
      { id: adminTabs.settings.site, label: admin.tabs.site, ...admin.panels.site },
    ],
  },
];

export const INSTRUCTOR_PLACES: readonly PanelPlace[] = [
  {
    id: HOME_SECTION,
    title: instructor.sections.home,
    heading: instructor.title,
    icon: House,
    bare: true,
  },
  {
    id: instructorPanels.courses,
    ...instructor.sections.courses,
    icon: BookOpen,
    also: ['materias'],
    quiet: true,
    bare: true,
  },
  {
    id: instructorPanels.students,
    ...instructor.sections.students,
    icon: Users,
    tabs: [
      {
        id: instructorTabs.students.list,
        label: instructor.tabs.list,
        ...instructor.panels.students,
        was: instructorPanels.students,
        quiet: true,
        bare: true,
      },
      // Solo agregados del grupo. Depende de la migración de resultados, y sin ella la pestaña lo dice adentro
      {
        id: instructorTabs.students.results,
        label: instructor.tabs.results,
        ...instructor.panels.results,
        quiet: true,
        bare: true,
      },
      // Las fechas que los alumnos no marcaron como privadas. Depende de la migración de fechas del alumno
      {
        id: instructorTabs.students.dates,
        label: instructor.tabs.dates,
        ...instructor.panels.dates,
        flag: 'studentDates',
        quiet: true,
        bare: true,
      },
    ],
  },
  {
    id: instructorPanels.sales,
    ...instructor.sections.sales,
    screen: instructor.panels.sales.title,
    icon: Receipt,
    quiet: true,
    bare: true,
  },
  {
    id: instructorPanels.profile,
    ...instructor.sections.profile,
    icon: IdCard,
    tabs: [
      // El perfil público depende de la migración de instructores. Sin la bandera no sale
      {
        id: instructorTabs.profile.profile,
        label: instructor.tabs.profile,
        ...instructor.panels.profile,
        was: instructorPanels.profile,
        flag: 'instructorProfiles',
        quiet: true,
        bare: true,
      },
      // WhatsApp de dudas y sesión semanal en Meet. Depende de la migración del seguimiento
      {
        id: instructorTabs.profile.support,
        label: instructor.tabs.support,
        phoneOmits: instructor.tabs.supportOmits,
        ...instructor.panels.support,
        flag: 'courseSupport',
      },
      // El alumno solo ve el botón Agendar asesoría con courseBooking (MyCoursesScreen). Sin ella la pestaña no sale,
      // para no ofrecer una herramienta que no le llega a nadie
      {
        id: instructorTabs.profile.booking,
        label: instructor.tabs.booking,
        ...instructor.panels.booking,
        flag: 'courseBooking',
        bare: true,
      },
    ],
  },
];

/** Le pone su pantalla a cada apartado del mapa. Van en un solo grupo, porque ya son pocos */
export function groupOf(
  places: readonly PanelPlace[],
  contents: Readonly<Record<string, PanelSection['Content']>>,
): PanelGroup[] {
  const sections = places.map((place): PanelSection => {
    const Content = contents[place.id];
    if (!Content) throw new Error(`El apartado ${place.id} no tiene pantalla`);
    return { ...place, Content };
  });
  return [{ title: null, sections }];
}

export interface PanelEntry {
  path: string;
  label: string;
  icon: PanelPlace['icon'];
  /** Otras palabras con las que se encuentra, como el nombre completo de la pantalla. No se muestran */
  also: string;
}

const wordsOf = ({
  label,
  title,
  hint,
}: {
  label?: string | undefined;
  title?: string | undefined;
  hint?: string | undefined;
}) => [label, title, hint].filter(Boolean).join(' ');

/** A dónde se puede ir en un panel, para el buscador. Inicio no va, porque el menú de la persona ya lo trae */
export function panelEntries(base: string): PanelEntry[] {
  const isAdmin = base === panelsNav.paths.admin;
  const name = isAdmin ? admin.panelsName : instructor.panelsName;
  return visiblePlaces(isAdmin ? ADMIN_PLACES : INSTRUCTOR_PLACES)
    .filter((place) => place.id !== HOME_SECTION)
    .flatMap((place) => {
      const path = sectionPath(base, place.id);
      const { icon } = place;
      // La primera pestaña tiene la dirección del apartado, así que se encuentra con él
      const [first, ...rest] = place.tabs ?? [];
      return [
        {
          path,
          label: panelFrameText.searchEntry(name, place.title),
          icon,
          also: first ? wordsOf(first) : wordsOf({ title: place.screen, hint: place.hint }),
        },
        ...rest.map((tab) => ({
          path: `${path}${searchOfTab(place, tab.id)}`,
          label: panelFrameText.searchEntry(name, tab.label),
          icon,
          also: wordsOf(tab),
        })),
      ];
    });
}
