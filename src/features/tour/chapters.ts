// El recorrido de pregrado por capítulos. Cada capítulo se abre suelto, recuerda si ya se vio y en qué paso se quedó.
// Un paso puede llevar a una pantalla y señalar algo de ella, o explicar una herramienta con una práctica que no guarda
// nada. Solo enseña lo que esté encendido (when). Va por demanda con el resto del recorrido
import { SCREENS, type ScreenKey } from '@/app/screens';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { outlinesGuideText } from '@/i18n/lanes/outlinesGuide';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { pregradoPathOf, type PregradoScreenKey, type TourScreenKey } from './anchors';
import { readTourState, writeTourState, type TourStepKey } from './steps';

export const CHAPTER_IDS = ['basics', 'lesson', 'tools', 'review', 'calendar', 'account'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];

export type PracticeId =
  | 'note'
  | 'card'
  | 'doubt'
  | 'seen'
  | 'indent'
  | 'marks'
  | 'minute'
  | 'shortcuts'
  | 'answer'
  | 'fix'
  | 'date'
  | 'color'
  | 'instructor';

/**
 * Cómo están las fechas del alumno. off es sin la bandera o sin cómo guardarlas, basic es la lista de antes y rich es
 * el calendario con título, color, semana y pendientes
 */
export type TourDates = 'off' | 'basic' | 'rich';

export interface TourContext {
  flag: (flag: FeatureFlag) => boolean;
  dates: TourDates;
  /** A esta cuenta sí se le ofrecen créditos por invitar, y ya se sabe */
  credits: boolean;
  /** Hay puntero fino y con él teclado, como lo decide KeyHint */
  keyboard: boolean;
}

/** La misma consulta con la que KeyHint enseña los atajos */
export const KEYBOARD_QUERY = '(hover: hover) and (pointer: fine)';

export const tourContext = (
  dates: TourDates,
  account: Pick<TourContext, 'credits' | 'keyboard'>,
): TourContext => ({
  flag: (flag) => isFeatureEnabled(flag),
  dates,
  ...account,
});

export interface ChapterStep {
  /** La clave de sus textos en tourTexts.chapters */
  key: string;
  /**
   * La pantalla a la que navega. Sin ella el paso va al centro, donde esté el alumno. Ayuda no lleva la marca del
   * recorrido, así que ahí basta con que aparezca lo que señala
   */
  screen?: TourScreenKey | 'help';
  /** Lo que va después de la ruta de la pantalla, como ?guia */
  search?: string;
  /** Lo que señala en esa pantalla. Si no aparece, el paso va al centro */
  anchor?: string;
  /** Lo que se señala si la pantalla ya cargó sin lo primero, como Mis cursos sin ningún curso */
  fallback?: string;
  practice?: PracticeId;
  /** Con qué clave del recorrido sobre el menú se mide, para no cortar la serie */
  measure?: TourStepKey;
  /** Cuándo se enseña. Sin esto, siempre */
  when?: (context: TourContext) => boolean;
}

const byLabel = (label: string) => `[aria-label="${label}"]`;
const byTour = (anchor: string) => `[data-tour="${anchor}"]`;
const CALENDAR = 'section[aria-labelledby="calendario-centro"]';
/** El menú de la cuenta, el de arriba en computadora y el de abajo en el teléfono */
const ACCOUNT_MENU = `${byTour('nav-more-top')}, ${byTour('nav-more')}`;
const givesCredits = ({ flag, credits }: TourContext) => flag('referralRewards') && credits;

export const CHAPTER_STEPS: Readonly<Record<ChapterId, readonly ChapterStep[]>> = {
  basics: [
    { key: 'menu', screen: 'home', anchor: byTour('nav-menu'), measure: 'welcome' },
    {
      key: 'home',
      screen: 'home',
      // La fila de la última clase y el repaso de hoy, que es de lo que habla el paso. Va junto a Tu día
      anchor: `${byLabel(t.lanes.homeStudent.today.label)} ~ .grid`,
      measure: 'home',
    },
    {
      key: 'catalog',
      screen: 'catalog',
      anchor: '[data-catalog-layout] > nav',
      measure: 'courses',
    },
    {
      key: 'myCourses',
      screen: 'myCourses',
      anchor: byLabel(contentLaneText.myCourses.subjectsRegion),
      fallback: byTour('nav-myCourses'),
      measure: 'myCourses',
    },
    { key: 'study', screen: 'myCourses', anchor: byTour('nav-review'), measure: 'study' },
    { key: 'search', screen: 'myCourses', anchor: `button${byLabel(shellNavText.search.title)}` },
  ],
  lesson: [
    { key: 'note', practice: 'note' },
    { key: 'card', practice: 'card' },
    { key: 'doubt', practice: 'doubt' },
    { key: 'seen', practice: 'seen' },
    { key: 'folders', screen: 'outlines', anchor: byLabel(outlinesViewText.folders.label) },
  ],
  tools: [
    { key: 'indent', practice: 'indent' },
    { key: 'marks', practice: 'marks' },
    { key: 'minute', practice: 'minute' },
    { key: 'shortcuts', practice: 'shortcuts', when: ({ keyboard }) => keyboard },
    {
      key: 'guide',
      screen: 'outlines',
      search: '?guia',
      anchor: `nav${byLabel(outlinesGuideText.topicsLabel)}`,
    },
  ],
  review: [
    // El resumen lleva el título enlazado cuando hoy no toca nada y su propio nombre cuando hay tarjetas (ReviewHero)
    {
      key: 'today',
      screen: 'review',
      anchor: `[aria-labelledby="resumen-repaso"], ${byLabel(t.reviewSetup.countersLabel)}`,
    },
    { key: 'answer', practice: 'answer' },
    { key: 'fix', practice: 'fix' },
    // Los modos y no la tarjeta entera, que es muy alta para verse junto al globo en pantallas angostas
    { key: 'choose', screen: 'review', anchor: '[aria-labelledby="que-repasar"] fieldset' },
    { key: 'search', screen: 'review', anchor: byLabel(t.studyTabs.label) },
  ],
  calendar: [
    { key: 'month', screen: 'calendar', anchor: CALENDAR },
    { key: 'add', practice: 'date', when: ({ dates }) => dates === 'rich' },
    { key: 'addBasic', screen: 'calendar', when: ({ dates }) => dates === 'basic' },
    { key: 'color', practice: 'color', when: ({ dates }) => dates === 'rich' },
    { key: 'instructor', practice: 'instructor', when: ({ dates }) => dates === 'rich' },
    {
      key: 'viewsWeek',
      screen: 'calendar',
      anchor: `${CALENDAR} fieldset`,
      when: ({ dates }) => dates === 'rich',
    },
    {
      key: 'views',
      screen: 'calendar',
      anchor: `${CALENDAR} fieldset`,
      when: ({ dates }) => dates !== 'rich',
    },
    { key: 'export', screen: 'calendar', anchor: `button${byLabel(studentCalendarText.more)}` },
  ],
  account: [
    { key: 'progress', screen: 'progress', anchor: '[aria-labelledby="progreso-racha"]' },
    {
      key: 'account',
      screen: 'progress',
      anchor: ACCOUNT_MENU,
      measure: 'account',
    },
    {
      key: 'settings',
      screen: 'settings',
      anchor: `[role="tablist"]${byLabel(settingsTabsText.tabsLabel)}`,
    },
    {
      key: 'inviteRewards',
      screen: 'settings',
      anchor: ACCOUNT_MENU,
      when: (context) => context.flag('inviteArea') && givesCredits(context),
    },
    {
      key: 'invite',
      screen: 'settings',
      anchor: ACCOUNT_MENU,
      when: (context) => context.flag('inviteArea') && !givesCredits(context),
    },
    { key: 'again', screen: 'help', anchor: '[data-tour-request]' },
  ],
};

/** Los pasos de un capítulo que tocan con lo que está encendido */
export const chapterSteps = (chapter: ChapterId, context: TourContext): readonly ChapterStep[] =>
  CHAPTER_STEPS[chapter].filter((step) => step.when?.(context) ?? true);

const isPregradoScreen = (screen: TourScreenKey): screen is PregradoScreenKey =>
  screen === 'catalog' || screen === 'myCourses';

export function chapterPath(step: ChapterStep): string | null {
  const { screen, search = '' } = step;
  if (!screen) return null;
  if (screen === 'help') return `${shellNavText.paths.help}${search}`;
  const path = isPregradoScreen(screen)
    ? pregradoPathOf(screen)
    : SCREENS[screen satisfies ScreenKey].path;
  return `${path}${search}`;
}

// ===================================================================== Lo que se recuerda

export interface ChapterProgress {
  /** Los capítulos terminados */
  seen: ChapterId[];
  /** Dónde retomar, con el paso desde 0 y su clave. Los avances de antes solo traen el número */
  at?: { chapter: ChapterId; step: number; key?: string };
}

const MAX_REMEMBERED = 50;

const isChapter = (value: unknown): value is ChapterId =>
  (CHAPTER_IDS as readonly unknown[]).includes(value);

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** El avance de este alumno en este navegador. Lo ilegible cuenta como nada */
export function readProgress(userId: string): ChapterProgress {
  const saved = recordOf(recordOf(readTourState().chapters)[userId]);
  const seen = Array.isArray(saved.seen) ? saved.seen.filter(isChapter) : [];
  const { chapter, step, key } = recordOf(saved.at);
  return isChapter(chapter) && typeof step === 'number' && Number.isInteger(step) && step >= 0
    ? { seen, at: { chapter, step, ...(typeof key === 'string' ? { key } : {}) } }
    : { seen };
}

/**
 * En qué paso retomar con los pasos de hoy. Manda la clave, porque encender o apagar algo recorre los números. Sin clave,
 * o si ese paso ya no está, vale el número. null si ninguno sirve
 */
export function resumeIndex(
  at: NonNullable<ChapterProgress['at']>,
  steps: readonly ChapterStep[],
): number | null {
  const byKey = steps.findIndex((step) => step.key === at.key);
  if (byKey >= 0) return byKey;
  return at.step < steps.length ? at.step : null;
}

function writeProgress(userId: string, progress: ChapterProgress): void {
  const state = readTourState();
  const others = Object.entries(recordOf(state.chapters)).filter(([id]) => id !== userId);
  const entries = [...others, [userId, progress] as const].slice(-MAX_REMEMBERED);
  writeTourState({ ...state, chapters: Object.fromEntries(entries) });
}

export function saveResume(userId: string, chapter: ChapterId, step: number, key?: string): void {
  const at = { chapter, step, ...(key === undefined ? {} : { key }) };
  writeProgress(userId, { ...readProgress(userId), at });
}

/** Terminó el capítulo. Queda visto y ya no hay que retomarlo */
export function markChapterSeen(userId: string, chapter: ChapterId): void {
  const { seen, at } = readProgress(userId);
  writeProgress(userId, {
    seen: seen.includes(chapter) ? seen : [...seen, chapter],
    ...(at && at.chapter !== chapter ? { at } : {}),
  });
}

/** El capítulo que sigue sin ver, primero hacia adelante y luego desde el principio */
export function nextChapter(seen: readonly ChapterId[], after?: ChapterId): ChapterId | null {
  const from = after ? CHAPTER_IDS.indexOf(after) + 1 : 0;
  const order = [...CHAPTER_IDS.slice(from), ...CHAPTER_IDS.slice(0, from)];
  return order.find((id) => id !== after && !seen.includes(id)) ?? null;
}
