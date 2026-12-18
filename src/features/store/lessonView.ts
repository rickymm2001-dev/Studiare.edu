// Arma lo que muestra la página de una clase a partir de las tres lecturas (Mis cursos, vitrina y accesos).
// Función pura, sin React ni red. Una clase que el alumno ya tiene sale de Mis cursos aunque esté escondida de la
// vitrina. Si no, sale de la vitrina y el acceso se decide con coveringAccess. Una clase de muestra se ve sin
// acceso, pero sus materiales no
import { coveringAccess } from '@/data/catalog/coverage';
import type {
  AccessEntry,
  MyAccessResult,
  MyCourseLessonsResult,
  MyLesson,
} from '@/data/catalog/myCourses';
import { findLesson, type StoreCatalogResult, type StoreOffer } from '@/data/catalog/storeCatalog';

export interface LessonNeighbor {
  id: string;
  title: string;
}

/** Una clase del temario del curso. Lo que el alumno ve en el panel Temario */
export interface SyllabusEntry {
  id: string;
  title: string;
  durationSeconds: number | null;
  /** De 0 a 100. Null si no se sabe, o si la clase no es del alumno */
  watchedPercent: number | null;
  /** El alumno la marcó como vista. Va aparte de lo reproducido */
  seenMarked: boolean;
  /** No tiene acceso a esa clase. Una clase de muestra no cuenta como bloqueada */
  locked: boolean;
  /** Es la clase que se está viendo */
  current: boolean;
}

export interface LessonPage {
  id: string;
  /** El curso, que es el bloque. Con él se arman los mazos y el apunte de la clase */
  blockId: string;
  title: string;
  description: string;
  durationSeconds: number | null;
  isFreeSample: boolean;
  subjectTitle: string;
  subjectSlug: string;
  blockTitle: string;
  blockSlug: string;
  /** El alumno tiene la clase por un acceso vigente */
  hasAccess: boolean;
  /** Se monta el reproductor. Con acceso o si es clase de muestra */
  canWatch: boolean;
  /**
   * Se puede marcar como vista. Pide acceso vigente y un servidor que ya guarde las marcas (migración
   * 20270121000009). Una clase de muestra sin acceso no se marca
   */
  canMarkSeen: boolean;
  /** Hasta cuándo, si hay acceso */
  endsAt: string | null;
  /** Otro dispositivo es el activo, así que no se sabe qué tiene */
  deviceBlocked: boolean;
  lessonOffer: StoreOffer | null;
  blockOffer: StoreOffer | null;
  subjectOffer: StoreOffer | null;
  previous: LessonNeighbor | null;
  next: LessonNeighbor | null;
  /** Todas las clases del curso, en su orden */
  syllabus: SyllabusEntry[];
}

export type LessonResolution =
  { kind: 'ready'; page: LessonPage } | { kind: 'not_found' } | { kind: 'error' };

export interface LessonSources {
  courses: MyCourseLessonsResult;
  catalog: StoreCatalogResult;
  access: MyAccessResult;
}

function neighbors(
  lessons: readonly LessonNeighbor[],
  id: string,
): Pick<LessonPage, 'previous' | 'next'> {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  const at = (position: number): LessonNeighbor | null => {
    const found = index >= 0 ? lessons[position] : undefined;
    return found ? { id: found.id, title: found.title } : null;
  };
  return { previous: at(index - 1), next: at(index + 1) };
}

/**
 * El temario del curso. Sale de la vitrina, que trae el bloque completo, y si no está, de Mis cursos. Una clase
 * está abierta si el alumno la tiene en Mis cursos, si un acceso vigente la cubre o si es de muestra
 */
function buildSyllabus(
  lessons: readonly {
    id: string;
    title: string;
    durationSeconds: number | null;
    isFreeSample?: boolean;
  }[],
  current: string,
  mine: ReadonlyMap<string, MyLesson>,
  covered: (lessonId: string) => boolean,
): SyllabusEntry[] {
  return lessons.map((lesson) => {
    const own = mine.get(lesson.id);
    return {
      id: lesson.id,
      title: lesson.title,
      durationSeconds: lesson.durationSeconds,
      watchedPercent: own?.watchedPercent ?? null,
      seenMarked: own?.seenMarked === true,
      locked: !(own !== undefined || lesson.isFreeSample === true || covered(lesson.id)),
      current: lesson.id === current,
    };
  });
}

/**
 * La siguiente clase del temario a la que el alumno tiene acceso, después de la que está viendo. Se salta las
 * bloqueadas. null si no queda ninguna, o si la clase actual no está en el temario
 */
export function nextOpenLesson(syllabus: readonly SyllabusEntry[]): LessonNeighbor | null {
  const index = syllabus.findIndex((entry) => entry.current);
  if (index < 0) return null;
  const found = syllabus.slice(index + 1).find((entry) => !entry.locked);
  return found ? { id: found.id, title: found.title } : null;
}

export function resolveLesson(
  lessonId: string,
  sources: LessonSources,
  now: Date,
): LessonResolution {
  const { courses, catalog, access } = sources;
  const accessRows: AccessEntry[] = access.ok ? access.access : [];
  const deviceBlocked =
    (!courses.ok && courses.reason === 'device') || (!access.ok && access.reason === 'device');
  const fromCatalog = catalog.ok ? findLesson(catalog.catalog, lessonId) : null;

  let owned: {
    subjectId: string;
    blockId: string;
    subjectTitle: string;
    subjectSlug: string;
    blockTitle: string;
    blockSlug: string;
    title: string;
    description: string;
    durationSeconds: number | null;
    endsAt: string;
    siblings: MyLesson[];
  } | null = null;
  if (courses.ok) {
    for (const subject of courses.courses.subjects) {
      for (const block of subject.blocks) {
        const lesson = block.lessons.find((candidate) => candidate.id === lessonId);
        if (lesson) {
          owned = {
            subjectId: subject.id,
            blockId: block.id,
            subjectTitle: subject.title,
            subjectSlug: subject.slug,
            blockTitle: block.title,
            blockSlug: block.slug,
            title: lesson.title,
            description: lesson.description,
            durationSeconds: lesson.durationSeconds,
            endsAt: lesson.endsAt,
            siblings: block.lessons,
          };
        }
      }
    }
  }

  if (owned) {
    const offerSource = fromCatalog;
    const mine = new Map(owned.siblings.map((lesson) => [lesson.id, lesson]));
    const { subjectId, blockId } = owned;
    return {
      kind: 'ready',
      page: {
        id: lessonId,
        blockId,
        title: owned.title,
        description: owned.description,
        durationSeconds: owned.durationSeconds,
        isFreeSample: fromCatalog?.lesson.isFreeSample ?? false,
        subjectTitle: owned.subjectTitle,
        subjectSlug: owned.subjectSlug,
        blockTitle: owned.blockTitle,
        blockSlug: owned.blockSlug,
        hasAccess: true,
        canWatch: true,
        canMarkSeen: courses.ok && courses.courses.seenMarksAvailable === true,
        endsAt: owned.endsAt,
        deviceBlocked: false,
        lessonOffer: offerSource?.lesson.offer ?? null,
        blockOffer: offerSource?.block.offer ?? null,
        subjectOffer: offerSource?.subject.offer ?? null,
        // La vitrina trae el bloque completo, con lo que el alumno aún no tiene. Si no está, el de Mis cursos
        ...neighbors(fromCatalog ? fromCatalog.block.lessons : owned.siblings, lessonId),
        syllabus: buildSyllabus(
          fromCatalog ? fromCatalog.block.lessons : owned.siblings,
          lessonId,
          mine,
          (id) => coveringAccess(accessRows, { subjectId, blockId, lessonId: id }, now) !== null,
        ),
      },
    };
  }

  if (!fromCatalog) return catalog.ok ? { kind: 'not_found' } : { kind: 'error' };

  const { subject, block, lesson } = fromCatalog;
  const covering = coveringAccess(
    accessRows,
    { subjectId: subject.id, blockId: block.id, lessonId },
    now,
  );
  const mine = new Map<string, MyLesson>();
  if (courses.ok) {
    for (const mySubject of courses.courses.subjects) {
      for (const myBlock of mySubject.blocks) {
        if (myBlock.id !== block.id) continue;
        for (const myLesson of myBlock.lessons) mine.set(myLesson.id, myLesson);
      }
    }
  }
  return {
    kind: 'ready',
    page: {
      id: lessonId,
      blockId: block.id,
      title: lesson.title,
      description: lesson.description,
      durationSeconds: lesson.durationSeconds,
      isFreeSample: lesson.isFreeSample,
      subjectTitle: subject.title,
      subjectSlug: subject.slug,
      blockTitle: block.title,
      blockSlug: block.slug,
      hasAccess: covering !== null,
      canWatch: covering !== null || lesson.isFreeSample,
      // Sin la clase en Mis cursos no se sabe si el servidor aceptaría la marca, así que no se ofrece
      canMarkSeen: false,
      endsAt: covering?.endsAt ?? null,
      deviceBlocked,
      lessonOffer: lesson.offer,
      blockOffer: block.offer,
      subjectOffer: subject.offer,
      ...neighbors(block.lessons, lessonId),
      syllabus: buildSyllabus(
        block.lessons,
        lessonId,
        mine,
        (id) =>
          coveringAccess(
            accessRows,
            { subjectId: subject.id, blockId: block.id, lessonId: id },
            now,
          ) !== null,
      ),
    },
  };
}
