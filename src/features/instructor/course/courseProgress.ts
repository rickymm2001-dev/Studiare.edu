// Cómo va un curso, contado de sus clases. Lo usan el resumen de al lado, el encabezado de cada unidad y el renglón de cada
// clase, para que los tres digan lo mismo. Solo cuenta lo que el servidor manda. Si todavía no dice qué clases tienen video,
// ninguna sale como si le faltara
import type { SubjectTree, TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';

/** Cada clase cae en uno de estos tramos. bare es un borrador al que le falta su video */
export type Share = 'published' | 'pending' | 'draft' | 'bare' | 'hidden';

/** Lo que dice la leyenda. missing son todas a las que les falta su video, aunque ya estén enviadas o publicadas */
export type Count = 'published' | 'pending' | 'draft' | 'missing' | 'hidden';

export interface Unfinished {
  lesson: TreeLesson;
  unitId: string;
  why: 'pending' | 'draft' | 'missing';
}

export interface CourseProgress {
  units: number;
  lessons: number;
  /** Los tramos de la barra, en orden y sin los vacíos. Suman todas las clases */
  shares: readonly { share: Share; count: number }[];
  /** Los renglones de la leyenda, en orden y sin los vacíos */
  counts: readonly { count: Count; total: number }[];
  /** Lo que falta, en el orden del curso */
  unfinished: readonly Unfinished[];
}

/** Le falta su video y nadie lo está procesando. Una escondida ya no está por terminarse, así que no se señala */
export const missesVideo = (lesson: TreeLesson): boolean =>
  lesson.status !== 'hidden' && lesson.hasVideo === false && lesson.videoPending === false;

export const shareOf = (lesson: TreeLesson): Share =>
  lesson.status === 'draft' && missesVideo(lesson) ? 'bare' : lesson.status;

/** Por qué una clase sigue por terminar, o null si ya no falta nada */
export function whyUnfinished(lesson: TreeLesson): Unfinished['why'] | null {
  if (missesVideo(lesson)) return 'missing';
  return lesson.status === 'pending' || lesson.status === 'draft' ? lesson.status : null;
}

const SHARES: readonly Share[] = ['published', 'pending', 'draft', 'bare', 'hidden'];

export function courseProgress(tree: Pick<SubjectTree, 'blocks'>): CourseProgress {
  const all = tree.blocks.flatMap((block) =>
    block.lessons.map((lesson) => ({ lesson, unitId: block.id })),
  );
  const inShare = (share: Share) => all.filter(({ lesson }) => shareOf(lesson) === share).length;
  const counts: readonly { count: Count; total: number }[] = [
    { count: 'published', total: inShare('published') },
    { count: 'pending', total: inShare('pending') },
    { count: 'draft', total: inShare('draft') },
    { count: 'missing', total: all.filter(({ lesson }) => missesVideo(lesson)).length },
    { count: 'hidden', total: inShare('hidden') },
  ];
  return {
    units: tree.blocks.length,
    lessons: all.length,
    shares: SHARES.map((share) => ({ share, count: inShare(share) })).filter(
      ({ count }) => count > 0,
    ),
    counts: counts.filter(({ total }) => total > 0),
    unfinished: all.flatMap(({ lesson, unitId }) => {
      const why = whyUnfinished(lesson);
      return why === null ? [] : [{ lesson, unitId, why }];
    }),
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
