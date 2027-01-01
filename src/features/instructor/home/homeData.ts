// Lo que lee Resumen del Panel del instructor y sus cuentas. Todo sale de funciones que ese rol ya usa en sus otros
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
import { defaultProfilePanelApi, type MyProfileLoaded } from '@/features/instructors/loaders';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { groupStudentDates, platformToday, type StudentDateGroup } from '../studentDates';

const DAY_MS = 86_400_000;
const REVIEWS_ON_CARD = 3;
const DATES_ON_CARD = 5;
const QUIZZES_ON_CARD = 3;

type Lessons = readonly { status: ContentStatus; assetCount: number }[];

export interface HomeCourse {
  id: string;
  /** De él salen el tono y el icono de la materia */
  slug: string;
  title: string;
  status: ContentStatus;
  /** null si sus clases no se pudieron leer */
  lessons: {
    total: number;
    published: number;
    noMaterial: number;
    drafts: number;
    waiting: number;
  } | null;
  /** Publicado y sin ningún precio, ni en el curso ni en sus unidades ni en sus clases */
  noPrice: boolean;
}

export function lessonCounts(lessons: Lessons): NonNullable<HomeCourse['lessons']> {
  const count = (test: (lesson: Lessons[number]) => boolean) => lessons.filter(test).length;
  return {
    total: lessons.length,
    published: count((lesson) => lesson.status === 'published'),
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
  return subjects.ok
    ? { ok: true, value: await courseDetails(api, subjects.value, loadCatalog) }
    : { ok: false };
}

/** Lo que le falta a cada curso de una lista ya leída. Lee sus clases y, si alguno está publicado, los precios */
export async function courseDetails(
  api: InstructorApi,
  subjects: readonly SubjectSummary[],
  loadCatalog: LoadCatalog,
): Promise<HomeCourses> {
  const published = subjects.some((subject) => subject.status === 'published');
  const [catalog, trees] = await Promise.all([
    published ? loadCatalog().catch(() => null) : null,
    Promise.all(subjects.map((subject) => api.getSubject(subject.id).catch(() => null))),
  ]);
  const store = catalog?.ok ? catalog.catalog.subjects : null;
  return {
    pricesUnread: published && store === null,
    courses: subjects.map((subject, index) => {
      const tree = trees[index];
      const onSale = store?.find((item) => item.id === subject.id);
      return {
        id: subject.id,
        slug: subject.slug,
        title: subject.title,
        status: subject.status,
        lessons: tree?.ok
          ? lessonCounts(tree.value.blocks.flatMap((block) => block.lessons))
          : null,
        noPrice: subject.status === 'published' && onSale !== undefined && !hasPrice(onSale),
      };
    }),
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
  /** El mes que corre, AAAA-MM */
  month: string;
  /** El mes va en sus primeros días, cuando sus cifras todavía no dicen nada */
  justStarted: boolean;
  orders: number;
  grossMxn: number;
  /** pending es que falta la tasa de IVA. missing es que el servidor todavía no tiene la cuenta */
  share: { balanceMxn: number } | 'pending' | 'missing';
  /** El mes anterior, ya cerrado. null si el servidor no mandó nada de ese mes */
  last: { month: string; orders: number; grossMxn: number; balanceMxn: number | null } | null;
}

/** El mes que corre y el anterior, AAAA-MM, en la hora de la plataforma */
export function salesMonths(now: Date): { current: string; previous: string } {
  const current = platformToday(now).slice(0, 7);
  const [year = 0, month = 1] = current.split('-').map(Number);
  const previous = month === 1 ? [year - 1, 12] : [year, month - 1];
  return { current, previous: `${String(previous[0])}-${String(previous[1]).padStart(2, '0')}` };
}

const ofMonth = <T extends { month: string }>(rows: readonly T[], month: string) =>
  rows.find((row) => row.month.slice(0, 7) === month);

/** Hasta qué día del mes manda el que acaba de cerrar */
const FIRST_DAYS = 7;

async function readSales(api: InstructorApi, now: Date): Promise<HomeResult<HomeSales>> {
  const { current, previous } = salesMonths(now);
  const justStarted = Number(platformToday(now).slice(8, 10)) <= FIRST_DAYS;
  const earned = await api.earningsByMonth(2);
  if (earned.ok) {
    const month = ofMonth(earned.value, current);
    const last = ofMonth(earned.value, previous);
    return {
      ok: true,
      value: {
        month: current,
        justStarted,
        orders: month?.orders ?? 0,
        grossMxn: month?.grossMxn ?? 0,
        // Las cifras son las del servidor. Aquí no se calcula nada de dinero
        share: month?.ivaPct === null ? 'pending' : { balanceMxn: month?.balanceMxn ?? 0 },
        last: last
          ? {
              month: previous,
              orders: last.orders,
              grossMxn: last.grossMxn,
              balanceMxn: last.ivaPct === null ? null : last.balanceMxn,
            }
          : null,
      },
    };
  }
  if (earned.hint !== SERVER_UPDATE_NEEDED) return { ok: false };
  const gross = await api.salesByMonth(2);
  if (!gross.ok) return { ok: false };
  const month = ofMonth(gross.value, current);
  const last = ofMonth(gross.value, previous);
  return {
    ok: true,
    value: {
      month: current,
      justStarted,
      orders: month?.orders ?? 0,
      grossMxn: month?.totalMxn ?? 0,
      share: 'missing',
      last: last
        ? { month: previous, orders: last.orders, grossMxn: last.totalMxn, balanceMxn: null }
        : null,
    },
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

type LoadedProfile = Extract<MyProfileLoaded, { ok: true }>;

/** profile es null si todavía no arma su perfil */
export type HomeProfile = Pick<LoadedProfile, 'profile' | 'requests'>;

/** Lo que va a contestar instr_weekly_activity. Las semanas van de lunes a domingo, de la más vieja a la que corre */
export interface WeeklyActivity {
  minStudents: number;
  /** Con menos alumnos que minStudents en todo el periodo, active llega en null */
  calibrating: boolean;
  weeks: readonly { weekStart: string; active: number | null; orders: number }[];
}

export interface InstructorHomeReaders {
  courses: () => Promise<HomeResult<HomeCourses>>;
  students: () => Promise<HomeResult<HomeStudents>>;
  sales: () => Promise<HomeResult<HomeSales>>;
  quizzes: () => Promise<HomeResult<HomeQuizzes>>;
  reviews: () => Promise<HomeResult<HomeReviews>>;
  dates: () => Promise<HomeResult<HomeDates>>;
  profile: () => Promise<HomeResult<HomeProfile>>;
  /**
   * La actividad por semana. Sin ella, o si contesta missing, la tarjeta de la gráfica no sale. Se conecta cuando la base
   * tenga instr_weekly_activity
   */
  activity?: (() => Promise<HomeResult<WeeklyActivity>>) | undefined;
}

export function createInstructorHomeReaders({
  api = instructorApi,
  loadCatalog = defaultLoadCatalog,
  loadReviews = defaultLoadPublicReviews,
  loadProfile = defaultProfilePanelApi.load,
  now = () => new Date(),
}: {
  api?: InstructorApi;
  loadCatalog?: LoadCatalog;
  loadReviews?: LoadPublicReviews;
  loadProfile?: () => Promise<MyProfileLoaded>;
  now?: () => Date;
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
        ? { ok: true, value: studentsOf(list.value.rows, list.value.truncated, now()) }
        : missing(list);
    },
    sales: () => readSales(api, now()),
    quizzes: async () => {
      const results = await api.listQuizResults(null);
      return results.ok ? { ok: true, value: quizzesOf(results.value) } : missing(results);
    },
    reviews: () => readReviews(api, loadReviews),
    dates: async () => {
      const list = await api.listStudentDates(null);
      if (!list.ok) return missing(list);
      const moment = now();
      const { upcoming } = groupStudentDates(
        list.value.rows,
        platformToday(moment),
        studentDatesText.instructor.sameName,
      );
      return { ok: true, value: datesOf(upcoming, moment) };
    },
    profile: async () => {
      const mine = await loadProfile();
      return mine.ok
        ? { ok: true, value: { profile: mine.profile, requests: mine.requests } }
        : { ok: false };
    },
  };
}

export const instructorHomeReaders: InstructorHomeReaders = createInstructorHomeReaders();
