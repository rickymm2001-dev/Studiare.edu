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

/** La unidad que sigue a la de la clase dentro del mismo curso. La clase 6 de 6 de una unidad no es el fin del curso */
export interface NextUnit {
  title: string;
  slug: string;
  /** Su primera clase abierta para el alumno. null si todas tienen candado */
  firstOpen: LessonNeighbor | null;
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
  /**
   * La clase anterior y la siguiente. Dentro de la unidad son las vecinas del temario. En la primera y en la última
   * clase de la unidad cruzan a la unidad vecina del mismo curso, a una clase que el alumno tenga abierta
   */
  previous: LessonNeighbor | null;
  next: LessonNeighbor | null;
  /** La unidad que sigue en el curso, si la hay */
  nextUnit: NextUnit | null;
  /** Las clases de la unidad, en su orden */
  syllabus: SyllabusEntry[];
}

export type LessonResolution =
  { kind: 'ready'; page: LessonPage } | { kind: 'not_found' } | { kind: 'error' };

export interface LessonSources {
  courses: MyCourseLessonsResult;
  catalog: StoreCatalogResult;
  access: MyAccessResult;
}

/** Una unidad del curso con sus clases, como la traen la vitrina y Mis cursos */
interface UnitOutline {
  id: string;
  slug: string;
  title: string;
  lessons: readonly { id: string; title: string; isFreeSample?: boolean }[];
}

const neighborOf = (lesson: LessonNeighbor | undefined): LessonNeighbor | null =>
  lesson ? { id: lesson.id, title: lesson.title } : null;

/**
 * La clase anterior, la siguiente y la unidad que sigue. Dentro de la unidad son las vecinas del temario, con
 * candado o sin él, como siempre. En la orilla de la unidad se cruza a la unidad vecina del mismo curso, a la última
 * clase abierta de la anterior o a la primera abierta de la siguiente. Una unidad sin clases se salta. Solo usa lo
 * que la página ya cargó
 */
function neighbors(
  units: readonly UnitOutline[],
  blockId: string,
  lessonId: string,
  isOpen: (unit: UnitOutline, lesson: UnitOutline['lessons'][number]) => boolean,
): Pick<LessonPage, 'previous' | 'next' | 'nextUnit'> {
  const unitIndex = units.findIndex((unit) => unit.id === blockId);
  const unit = units[unitIndex];
  const index = unit ? unit.lessons.findIndex((lesson) => lesson.id === lessonId) : -1;
  if (!unit || index < 0) return { previous: null, next: null, nextUnit: null };
  const openOf = (other: UnitOutline) => other.lessons.filter((lesson) => isOpen(other, lesson));
  const before = units
    .slice(0, unitIndex)
    .reverse()
    .find((other) => other.lessons.length > 0);
  const after = units.slice(unitIndex + 1).find((other) => other.lessons.length > 0);
  const nextUnit: NextUnit | null = after
    ? { title: after.title, slug: after.slug, firstOpen: neighborOf(openOf(after)[0]) }
    : null;
  return {
    previous:
      index > 0 ? neighborOf(unit.lessons[index - 1]) : neighborOf(before && openOf(before).at(-1)),
    next:
      index < unit.lessons.length - 1
        ? neighborOf(unit.lessons[index + 1])
        : (nextUnit?.firstOpen ?? null),
    nextUnit,
  };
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

  // Todo lo que el alumno tiene en Mis cursos, de cualquier unidad. Con eso se sabe a qué clase de la unidad vecina
  // puede cruzar
  const ownedIds = new Set<string>();
  if (courses.ok) {
    for (const subject of courses.courses.subjects) {
      for (const block of subject.blocks) {
        for (const lesson of block.lessons) ownedIds.add(lesson.id);
      }
    }
  }
  const opens =
    (subjectId: string) => (unit: UnitOutline, lesson: UnitOutline['lessons'][number]) =>
      ownedIds.has(lesson.id) ||
      lesson.isFreeSample === true ||
      coveringAccess(accessRows, { subjectId, blockId: unit.id, lessonId: lesson.id }, now) !==
        null;

  if (owned) {
    const offerSource = fromCatalog;
    const mine = new Map(owned.siblings.map((lesson) => [lesson.id, lesson]));
    const { subjectId, blockId } = owned;
    // La vitrina trae el curso completo, con lo que el alumno aún no tiene. Si no está, las unidades de Mis cursos
    const units: readonly UnitOutline[] = fromCatalog
      ? fromCatalog.subject.blocks
      : ((courses.ok
          ? courses.courses.subjects.find((subject) => subject.id === subjectId)?.blocks
          : undefined) ?? []);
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
        ...neighbors(units, blockId, lessonId, opens(subjectId)),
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

  // Sin Mis cursos y sin accesos no se sabe qué tiene el alumno. Quien ya pagó no puede ver la oferta de compra,
  // así que se le deja reintentar
  if (!courses.ok && courses.reason === 'failed' && !access.ok && access.reason === 'failed') {
    return { kind: 'error' };
  }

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
      ...neighbors(subject.blocks, block.id, lessonId, opens(subject.id)),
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
