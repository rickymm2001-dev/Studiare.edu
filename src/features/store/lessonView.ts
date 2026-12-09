// Arma lo que muestra la página de una clase a partir de las tres lecturas (Mis cursos, vitrina y accesos).
// Función pura, sin React ni red. Una clase que el alumno ya tiene sale de Mis cursos aunque esté escondida de la
// vitrina. Si no, sale de la vitrina y el acceso se decide con coveringAccess. Una clase de muestra se ve sin
// acceso, pero sus materiales no
import { coveringAccess } from '@/data/catalog/coverage';
import type {
  AccessEntry,
  MyAccessResult,
  MyCourseLessonsResult,
} from '@/data/catalog/myCourses';
import {
  findLesson,
  type StoreCatalogResult,
  type StoreOffer,
} from '@/data/catalog/storeCatalog';

export interface LessonNeighbor {
  id: string;
  title: string;
}

export interface LessonPage {
  id: string;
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
  /** Hasta cuándo, si hay acceso */
  endsAt: string | null;
  /** Otro dispositivo es el activo, así que no se sabe qué tiene */
  deviceBlocked: boolean;
  lessonOffer: StoreOffer | null;
  blockOffer: StoreOffer | null;
  subjectOffer: StoreOffer | null;
  previous: LessonNeighbor | null;
  next: LessonNeighbor | null;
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

export function resolveLesson(lessonId: string, sources: LessonSources, now: Date): LessonResolution {
  const { courses, catalog, access } = sources;
  const accessRows: AccessEntry[] = access.ok ? access.access : [];
  const deviceBlocked =
    (!courses.ok && courses.reason === 'device') || (!access.ok && access.reason === 'device');
  const fromCatalog = catalog.ok ? findLesson(catalog.catalog, lessonId) : null;

  let owned: {
    subjectTitle: string;
    subjectSlug: string;
    blockTitle: string;
    blockSlug: string;
    title: string;
    description: string;
    durationSeconds: number | null;
    endsAt: string;
    siblings: LessonNeighbor[];
  } | null = null;
  if (courses.ok) {
    for (const subject of courses.courses.subjects) {
      for (const block of subject.blocks) {
        const lesson = block.lessons.find((candidate) => candidate.id === lessonId);
        if (lesson) {
          owned = {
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
    return {
      kind: 'ready',
      page: {
        id: lessonId,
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
        endsAt: owned.endsAt,
        deviceBlocked: false,
        lessonOffer: offerSource?.lesson.offer ?? null,
        blockOffer: offerSource?.block.offer ?? null,
        subjectOffer: offerSource?.subject.offer ?? null,
        // La vitrina trae el bloque completo, con lo que el alumno aún no tiene. Si no está, el de Mis cursos
        ...neighbors(fromCatalog ? fromCatalog.block.lessons : owned.siblings, lessonId),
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
  return {
    kind: 'ready',
    page: {
      id: lessonId,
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
      endsAt: covering?.endsAt ?? null,
      deviceBlocked,
      lessonOffer: lesson.offer,
      blockOffer: block.offer,
      subjectOffer: subject.offer,
      ...neighbors(block.lessons, lessonId),
    },
  };
}
