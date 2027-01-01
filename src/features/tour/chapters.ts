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
}

export const tourContext = (dates: TourDates): TourContext => ({
  flag: (flag) => isFeatureEnabled(flag),
  dates,
});

export interface ChapterStep {
  /** La clave de sus textos en tourTexts.chapters */
  key: string;
  /** La pantalla a la que navega. Sin ella el paso va al centro, donde esté el alumno */
  screen?: TourScreenKey;
  /** Lo que va después de la ruta de la pantalla, como ?guia */
  search?: string;
  /** Lo que señala en esa pantalla. Si no aparece, el paso va al centro */
  anchor?: string;
  practice?: PracticeId;
  /** Con qué clave del recorrido sobre el menú se mide, para no cortar la serie */
  measure?: TourStepKey;
  /** Cuándo se enseña. Sin esto, siempre */
  when?: (context: TourContext) => boolean;
}

const byLabel = (label: string) => `[aria-label="${label}"]`;
const byTour = (anchor: string) => `[data-tour="${anchor}"]`;
const CALENDAR = 'section[aria-labelledby="calendario-centro"]';

export const CHAPTER_STEPS: Readonly<Record<ChapterId, readonly ChapterStep[]>> = {
  basics: [
    { key: 'menu', screen: 'home', anchor: byTour('nav-menu'), measure: 'welcome' },
    {
      key: 'home',
      screen: 'home',
      anchor: byLabel(t.lanes.homeStudent.today.label),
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
    { key: 'shortcuts', practice: 'shortcuts' },
    { key: 'practicar' },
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
      anchor: `${byTour('nav-more-top')}, ${byTour('nav-more')}`,
      measure: 'account',
    },
    {
      key: 'settings',
      screen: 'settings',
      anchor: `[role="tablist"]${byLabel(settingsTabsText.tabsLabel)}`,
    },
    {
      key: 'inviteRewards',
      when: ({ flag }) => flag('inviteArea') && flag('referralRewards'),
    },
    { key: 'invite', when: ({ flag }) => flag('inviteArea') && !flag('referralRewards') },
    { key: 'again' },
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
  const path = isPregradoScreen(screen)
    ? pregradoPathOf(screen)
    : SCREENS[screen satisfies ScreenKey].path;
  return `${path}${search}`;
}

// ===================================================================== Lo que se recuerda

export interface ChapterProgress {
  /** Los capítulos terminados */
  seen: ChapterId[];
  /** Dónde retomar, con el paso desde 0 */
  at?: { chapter: ChapterId; step: number };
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
  const { chapter, step } = recordOf(saved.at);
  return isChapter(chapter) && typeof step === 'number' && Number.isInteger(step) && step >= 0
    ? { seen, at: { chapter, step } }
    : { seen };
}

function writeProgress(userId: string, progress: ChapterProgress): void {
  const state = readTourState();
  const others = Object.entries(recordOf(state.chapters)).filter(([id]) => id !== userId);
  const entries = [...others, [userId, progress] as const].slice(-MAX_REMEMBERED);
  writeTourState({ ...state, chapters: Object.fromEntries(entries) });
}

export function saveResume(userId: string, chapter: ChapterId, step: number): void {
  writeProgress(userId, { ...readProgress(userId), at: { chapter, step } });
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
