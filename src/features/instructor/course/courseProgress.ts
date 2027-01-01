// Cómo va un curso, contado de sus clases. Lo usan el resumen de al lado, el encabezado de cada unidad y el renglón de cada
// clase, para que los tres digan lo mismo. Solo cuenta lo que el servidor manda. Si todavía no dice qué clases tienen video,
// ninguna sale como si le faltara
import type { SubjectTree, TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';

export type Share = TreeLesson['status'];

export interface Unfinished {
  lesson: TreeLesson;
  unitId: string;
  /** uploading es que le falta su video y ahora mismo se está subiendo desde esta página */
  why: 'pending' | 'draft' | 'missing' | 'uploading';
}

export interface CourseProgress {
  units: number;
  lessons: number;
  /** Las clases por estado, en orden y sin los vacíos. Son la barra y su leyenda, y suman todas las clases */
  shares: readonly { share: Share; count: number }[];
  /** A cuántas les falta su video, sin las que se están subiendo. Ya van contadas en su estado, así que no se suman aparte */
  missing: number;
  /** Lo que falta, en el orden del curso */
  unfinished: readonly Unfinished[];
}

/** Le falta su video y nadie lo está procesando. Una escondida ya no está por terminarse, así que no se señala */
export const missesVideo = (lesson: TreeLesson): boolean =>
  lesson.status !== 'hidden' && lesson.hasVideo === false && lesson.videoPending === false;

/**
 * No tiene ningún video listo ni archivos. assetCount solo cuenta lo que ya está listo, así que una con su primer video en
 * camino también entra
 */
export const lacksMaterial = (lesson: Pick<TreeLesson, 'assetCount'>): boolean =>
  lesson.assetCount === 0;

const NONE: ReadonlySet<string> = new Set();

/** Por qué una clase sigue por terminar, o null si ya no falta nada. uploading son las que están subiendo su video */
export function whyUnfinished(
  lesson: TreeLesson,
  uploading: ReadonlySet<string> = NONE,
): Unfinished['why'] | null {
  if (missesVideo(lesson)) return uploading.has(lesson.id) ? 'uploading' : 'missing';
  return lesson.status === 'pending' || lesson.status === 'draft' ? lesson.status : null;
}

const SHARES: readonly Share[] = ['published', 'pending', 'draft', 'hidden'];

export function courseProgress(
  tree: Pick<SubjectTree, 'blocks'>,
  uploading: ReadonlySet<string> = NONE,
): CourseProgress {
  const all = tree.blocks.flatMap((block) =>
    block.lessons.map((lesson) => ({ lesson, unitId: block.id })),
  );
  const unfinished = all.flatMap(({ lesson, unitId }) => {
    const why = whyUnfinished(lesson, uploading);
    return why === null ? [] : [{ lesson, unitId, why }];
  });
  return {
    units: tree.blocks.length,
    lessons: all.length,
    shares: SHARES.map((share) => ({
      share,
      count: all.filter(({ lesson }) => lesson.status === share).length,
    })).filter(({ count }) => count > 0),
    missing: unfinished.filter(({ why }) => why === 'missing').length,
    unfinished,
  };
}

/** Cuántas clases lleva una unidad y cuántas de ellas ya están publicadas */
export const unitCounts = (block: Pick<TreeBlock, 'lessons'>) => ({
  lessons: block.lessons.length,
  published: block.lessons.filter((lesson) => lesson.status === 'published').length,
});

/** Un curso de hasta estas unidades se ve completo sin plegar nada */
const FEW_UNITS = 3;

/** Las unidades que llegan abiertas. Las que tienen algo por terminar o están vacías, y todas si son pocas */
export const unitsToOpen = (tree: Pick<SubjectTree, 'blocks'>): readonly string[] =>
  tree.blocks
    .filter(
      (block) =>
        tree.blocks.length <= FEW_UNITS ||
        block.lessons.length === 0 ||
        block.lessons.some((lesson) => whyUnfinished(lesson) !== null),
    )
    .map((block) => block.id);

/** Lo que dura en minutos, para el renglón. null si no se sabe */
export const minutesOf = (lesson: Pick<TreeLesson, 'durationSeconds'>): number | null =>
  lesson.durationSeconds === null || lesson.durationSeconds <= 0
    ? null
    : Math.max(1, Math.round(lesson.durationSeconds / 60));
