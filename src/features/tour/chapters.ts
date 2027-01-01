// El recorrido de pregrado por capítulos. Cada capítulo se abre suelto, recuerda si ya se vio y en qué paso se quedó.
// El primero, basics, son los pasos de siempre sobre el menú (steps.ts). Los demás explican una herramienta, con una
// práctica que no guarda nada. Va por demanda con el resto del recorrido
import { screenPath, type ScreenKey } from '@/app/screens';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { t } from '@/i18n/es-MX';
import { readTourState, writeTourState } from './steps';

export const CHAPTER_IDS = ['basics', 'lesson', 'review'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];
export type PracticeChapterId = Exclude<ChapterId, 'basics'>;

export type PracticeId = 'note' | 'card' | 'doubt' | 'seen' | 'answer' | 'fix';

export interface ChapterStep {
  /** La clave de sus textos en tourTexts.chapters */
  key: string;
  /** La pantalla a la que navega. Sin ella el paso va al centro, donde esté el alumno */
  screen?: ScreenKey;
  /** Lo que señala en esa pantalla. Si no aparece, el paso va al centro */
  anchor?: string;
  practice?: PracticeId;
}

const byLabel = (label: string) => `[aria-label="${label}"]`;

export const CHAPTER_STEPS: Readonly<Record<PracticeChapterId, readonly ChapterStep[]>> = {
  lesson: [
    { key: 'note', practice: 'note' },
    { key: 'card', practice: 'card' },
    { key: 'doubt', practice: 'doubt' },
    { key: 'seen', practice: 'seen' },
    { key: 'folders', screen: 'outlines', anchor: byLabel(outlinesViewText.folders.label) },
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
};

export const chapterPath = (step: ChapterStep): string | null =>
  step.screen ? screenPath(step.screen) : null;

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
