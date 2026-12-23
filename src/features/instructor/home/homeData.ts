// Lo que lee Inicio del Panel del instructor y sus cuentas. Todo sale de funciones que ese rol ya usa en sus otros
// apartados, más el catálogo y las reseñas que cualquiera ve en la tienda. Una lectura que falla se dice, y las que
// acompañan a otra (los precios, las clases de un curso) no la tumban
import { SERVER_UPDATE_NEEDED } from '@/data/instructor/instructorApi';
import type { QuizResults, StudentRow, SubjectSummary } from '@/data/instructor/instructorApi';
import type { ContentStatus } from '@/data/instructor/schemas';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import {
  defaultLoadCatalog,
  defaultLoadPublicReviews,
  type LoadCatalog,
  type LoadPublicReviews,
} from '@/features/store/loaders';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { groupStudentDates, platformToday, type StudentDateGroup } from '../studentDates';

const DAY_MS = 86_400_000;
const REVIEWS_ON_CARD = 3;
const DATES_ON_CARD = 5;
const QUIZZES_ON_CARD = 3;

type Lessons = readonly { status: ContentStatus; assetCount: number }[];

export interface HomeCourse {
  id: string;
  title: string;
  status: ContentStatus;
  /** null si sus clases no se pudieron leer */
  lessons: { total: number; noMaterial: number; drafts: number; waiting: number } | null;
  /** Publicado y sin ningún precio, ni en el curso ni en sus unidades ni en sus clases */
  noPrice: boolean;
}

export function lessonCounts(lessons: Lessons): NonNullable<HomeCourse['lessons']> {
  const count = (test: (lesson: Lessons[number]) => boolean) => lessons.filter(test).length;
  return {
    total: lessons.length,
    noMaterial: count((lesson) => lesson.assetCount === 0 && lesson.status !== 'hidden'),
    drafts: count((lesson) => lesson.status === 'draft'),
    waiting: count((lesson) => lesson.status === 'pending'),
  };
}

export const hasPrice = (subject: StoreSubject): boolean =>
  subject.offer !== null ||
  subject.blocks.some(
    (block) => block.offer !== null || block.lessons.some((lesson) => lesson.offer !== null),
  );

export interface HomeCourses {
  courses: readonly HomeCourse[];
  /** El catálogo no contestó, así que no se sabe si falta un precio */
  pricesUnread: boolean;
}

async function readCourses(
  api: InstructorApi,
  loadCatalog: LoadCatalog,
): Promise<HomeResult<HomeCourses>> {
  const subjects = await api.listSubjects();
  if (!subjects.ok) return { ok: false };
  const published = subjects.value.some((subject) => subject.status === 'published');
  const [catalog, trees] = await Promise.all([
    published ? loadCatalog().catch(() => null) : null,
    Promise.all(subjects.value.map((subject) => api.getSubject(subject.id).catch(() => null))),
  ]);
  const store = catalog?.ok ? catalog.catalog.subjects : null;
  return {
    ok: true,
    value: {
      pricesUnread: published && store === null,
      courses: subjects.value.map((subject, index) => {
        const tree = trees[index];
        const onSale = store?.find((item) => item.id === subject.id);
        return {
          id: subject.id,
          title: subject.title,
          status: subject.status,
          lessons: tree?.ok
            ? lessonCounts(tree.value.blocks.flatMap((block) => block.lessons))
            : null,
          noPrice: subject.status === 'published' && onSale !== undefined && !hasPrice(onSale),
        };
      }),
    },
  };
}

export interface HomeStudents {
  total: number;
  more: boolean;
  /** Accesos que se acaban en los próximos 30 días */
  ending: number;
  byCourse: readonly { id: string; title: string; students: number }[];
}

export function studentsOf(
  rows: readonly StudentRow[],
  truncated: boolean,
  now: Date,
): HomeStudents {
  const courses = new Map<string, { id: string; title: string; students: number }>();
  for (const row of rows) {
    const course = courses.get(row.subjectId) ?? {
      id: row.subjectId,
      title: row.subjectTitle,
      students: 0,
    };
    course.students += 1;
    courses.set(row.subjectId, course);
  }
  const limit = now.getTime() + 30 * DAY_MS;
  return {
    total: rows.length,
    more: truncated,
    ending: rows.filter((row) => {
      const until = Date.parse(row.accessUntil);
      return until >= now.getTime() && until <= limit;
    }).length,
    byCourse: [...courses.values()].sort((a, b) => b.students - a.students),
  };
}

export interface HomeSales {
  orders: number;
  grossMxn: number;
  /** pending es que falta la tasa de IVA. missing es que el servidor todavía no tiene la cuenta */
  share: { royaltyMxn: number; balanceMxn: number } | 'pending' | 'missing';
}

async function readSales(api: InstructorApi): Promise<HomeResult<HomeSales>> {
  // Un solo mes es el que corre
  const earned = await api.earningsByMonth(1);
  if (earned.ok) {
    const month = earned.value[0];
    return {
      ok: true,
      value: month
        ? {
            orders: month.orders,
            grossMxn: month.grossMxn,
            share:
              month.ivaPct === null
                ? 'pending'
                : { royaltyMxn: month.royaltyMxn, balanceMxn: month.balanceMxn },
          }
        : { orders: 0, grossMxn: 0, share: { royaltyMxn: 0, balanceMxn: 0 } },
    };
  }
  if (earned.hint !== SERVER_UPDATE_NEEDED) return { ok: false };
  const gross = await api.salesByMonth(1);
  if (!gross.ok) return { ok: false };
  const month = gross.value[0];
  return {
    ok: true,
    value: { orders: month?.orders ?? 0, grossMxn: month?.totalMxn ?? 0, share: 'missing' },
  };
}

export interface HomeQuizzes {
  quizzes: number;
  attempts: number;
  minAttempts: number;
  /** Los intentos del cuestionario que más tiene, para decir cuánto falta para el primer promedio */
  closest: number;
  /** Los de promedio más bajo, solo con los intentos que pide la base */
  hardest: readonly { id: string; title: string; average: number }[];
}

export function quizzesOf({ minAttempts, quizzes }: QuizResults): HomeQuizzes {
  return {
    quizzes: quizzes.length,
    attempts: quizzes.reduce((sum, quiz) => sum + quiz.attempts, 0),
    minAttempts,
    closest: Math.max(0, ...quizzes.map((quiz) => quiz.attempts - quiz.lateAttempts)),
    hardest: quizzes
      .flatMap((quiz) =>
        quiz.calibrating || quiz.average === null
          ? []
          : [{ id: quiz.id, title: quiz.title, average: quiz.average }],
      )
      .sort((a, b) => a.average - b.average)
      .slice(0, QUIZZES_ON_CARD),
  };
}

export interface HomeReviews {
  /** Alguno de los cursos no contestó */
  partial: boolean;
  latest: readonly {
    key: string;
    course: string;
    slug: string;
    rating: number;
    body: string;
    name: string;
    at: string;
  }[];
}

async function readReviews(
  api: InstructorApi,
  load: LoadPublicReviews,
): Promise<HomeResult<HomeReviews>> {
  const subjects = await api.listSubjects();
  if (!subjects.ok) return { ok: false };
  const published = subjects.value.filter((subject) => subject.status === 'published');
  const replies = await Promise.all(
    published.map(async (subject: SubjectSummary) => ({
      subject,
      reply: await load(subject.id).catch(() => null),
    })),
  );
  const read = replies.filter(({ reply }) => reply?.ok);
  if (published.length > 0 && read.length === 0) return { ok: false };
  return {
    ok: true,
    value: {
      partial: read.length < replies.length,
      latest: replies
        .flatMap(({ subject, reply }) =>
          (reply?.ok ? (reply.reviews?.reviews ?? []) : []).map((review, index) => ({
            key: `${subject.id}-${String(index)}`,
            course: subject.title,
            slug: subject.slug,
            rating: review.rating,
            body: review.body,
            name: review.displayName,
            at: review.updatedAt,
          })),
        )
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, REVIEWS_ON_CARD),
    },
  };
}

export interface HomeDates {
  today: string;
  groups: readonly { key: string; title: string; day: string; students: number; other: boolean }[];
}

export function datesOf(groups: readonly StudentDateGroup[], now: Date): HomeDates {
  const today = platformToday(now);
  const limit = platformToday(new Date(now.getTime() + 30 * DAY_MS));
  return {
    today,
    groups: groups
      .filter((group) => group.day <= limit)
      .slice(0, DATES_ON_CARD)
      .map((group) => ({
        key: group.key,
        title: studentDatesText.dateTitle(group.kind, group.subjectTitle),
        day: group.day,
        students: group.entries.length,
        other: group.kind === 'other',
      })),
  };
}

export interface InstructorHomeReaders {
  courses: () => Promise<HomeResult<HomeCourses>>;
  students: () => Promise<HomeResult<HomeStudents>>;
  sales: () => Promise<HomeResult<HomeSales>>;
  quizzes: () => Promise<HomeResult<HomeQuizzes>>;
  reviews: () => Promise<HomeResult<HomeReviews>>;
  dates: () => Promise<HomeResult<HomeDates>>;
}

export function createInstructorHomeReaders({
  api = instructorApi,
  loadCatalog = defaultLoadCatalog,
  loadReviews = defaultLoadPublicReviews,
}: {
  api?: InstructorApi;
  loadCatalog?: LoadCatalog;
  loadReviews?: LoadPublicReviews;
} = {}): InstructorHomeReaders {
  const missing = (result: { hint?: string | undefined }): HomeResult<never> => ({
    ok: false,
    missing: result.hint === SERVER_UPDATE_NEEDED,
  });
  return {
    courses: () => readCourses(api, loadCatalog),
    students: async () => {
      const list = await api.listAllStudents(null);
      return list.ok
        ? { ok: true, value: studentsOf(list.value.rows, list.value.truncated, new Date()) }
        : missing(list);
    },
    sales: () => readSales(api),
    quizzes: async () => {
      const results = await api.listQuizResults(null);
      return results.ok ? { ok: true, value: quizzesOf(results.value) } : missing(results);
    },
    reviews: () => readReviews(api, loadReviews),
    dates: async () => {
      const list = await api.listStudentDates(null);
      if (!list.ok) return missing(list);
      const now = new Date();
      const { upcoming } = groupStudentDates(
        list.value.rows,
        platformToday(now),
        studentDatesText.instructor.sameName,
      );
      return { ok: true, value: datesOf(upcoming, now) };
    },
  };
}

export const instructorHomeReaders: InstructorHomeReaders = createInstructorHomeReaders();
