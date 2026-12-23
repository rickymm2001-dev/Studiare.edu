// La nube simulada de eliminar un curso, para las pruebas de Vitest y de punta a punta. Guarda todo en memoria y repite las
// reglas de 20270208000001_course_deletion.sql que las pantallas necesitan. Todo es de prueba
import type { DeletionCounts, NoticeOutcome, SubjectStatus } from './types';

export interface FakeCourse {
  id: string;
  title: string;
  status: SubjectStatus;
  /** Quién lo da. null es sin instructor */
  owner: string | null;
}

export interface FakeSession {
  user: string;
  role: 'admin' | 'instructor' | 'student';
}

export interface FakeReply {
  data: unknown;
  error: { code: string; message: string; hint: string | null } | null;
}

export const DELETION_RPCS: ReadonlySet<string> = new Set([
  'admin_course_deletion_impact',
  'admin_course_deletions',
  'admin_resolve_course_deletion',
  'admin_remove_course',
  'admin_restore_course',
  'instr_course_deletions',
  'instr_request_course_deletion',
  'instr_cancel_course_deletion',
  'instr_dismiss_course_deletion_notice',
  'my_removed_courses',
]);

class Refusal extends Error {
  readonly code: string;
  readonly hint: string | null;
  constructor(code: string, hint: string | null) {
    super('Rechazo de la nube simulada');
    this.code = code;
    this.hint = hint;
  }
}
const invalid = (hint: string) => new Refusal('22023', hint);
const notFound = () => new Refusal('42501', 'not_found');

const STALE_NOTE = 'Se cerró sola porque quien la envió ya no da este curso.';

const uuidOf = (kind: number, n: number) =>
  `8d${String(kind).padStart(6, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function createFakeDeletionCloud({
  courses,
  counts = () => ({ activeStudents: 0, allCoursesStudents: 0, purchases: 0, openOrders: 0 }),
  canStudy = () => true,
  nameOf = (user) => user,
  now = () => new Date(),
}: {
  /** Los cursos vivos. Eliminar uno cambia aquí su estado, como en la base */
  courses: () => readonly FakeCourse[];
  counts?: (courseId: string) => DeletionCounts;
  /** Si el alumno tiene acceso vigente al curso */
  canStudy?: (user: string, courseId: string) => boolean;
  /** El alias con que el administrador ve a una cuenta */
  nameOf?: (user: string) => string;
  now?: () => Date;
}) {
  const requests: {
    id: string;
    subject: string;
    title: string;
    by: string;
    reason: string;
    status: 'pending' | 'canceled' | 'approved' | 'rejected';
    at: string;
  }[] = [];
  const removals = new Map<
    string,
    { before: SubjectStatus; reason: string; by: string; at: string; requested: boolean }
  >();
  const notices: {
    id: number;
    to: string;
    outcome: NoticeOutcome;
    subject: string;
    title: string;
    note: string | null;
    at: string;
    seen: boolean;
  }[] = [];
  const calls: { fn: string; args: Record<string, unknown>; user: string }[] = [];

  const courseOf = (id: unknown) => {
    const course = courses().find((one) => one.id === id);
    if (!course) throw notFound();
    return course;
  };
  const textOf = (value: unknown, required: boolean): string | null => {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (required && clean.length < 3) throw invalid('reason_required');
    if (clean.length > 500) throw invalid('reason_too_long');
    return clean === '' ? null : clean;
  };
  const pendingOf = (subject: string) =>
    requests.find((one) => one.subject === subject && one.status === 'pending');
  const tally = (id: string) => {
    const { activeStudents, allCoursesStudents, purchases, openOrders } = counts(id);
    return {
      active_students: activeStudents,
      all_courses_students: allCoursesStudents,
      purchases,
      open_orders: openOrders,
    };
  };
  const tell = (
    session: FakeSession,
    to: string | null,
    outcome: NoticeOutcome,
    course: { id: string; title: string },
    note: string | null,
  ) => {
    if (to === null || to === session.user) return;
    notices.push({
      id: notices.length + 1,
      to,
      outcome,
      subject: course.id,
      title: course.title,
      note,
      at: now().toISOString(),
      seen: false,
    });
  };
  /** Cierra la solicitud de quien ya no da el curso. Contesta si había una así */
  const closeStale = (session: FakeSession, course: FakeCourse): boolean => {
    const request = pendingOf(course.id);
    if (!request || request.by === course.owner) return false;
    request.status = 'rejected';
    tell(session, request.by, 'rejected', course, STALE_NOTE);
    return true;
  };
  const retire = (course: FakeCourse, reason: string, by: string, requested: boolean) => {
    if (removals.has(course.id)) throw invalid('course_removed');
    removals.set(course.id, {
      before: course.status,
      reason,
      by,
      at: now().toISOString(),
      requested,
    });
    if (course.status === 'published') course.status = 'hidden';
  };

  const run = (session: FakeSession, fn: string, args: Record<string, unknown>): unknown => {
    if (fn.startsWith('admin_') && session.role !== 'admin') throw new Refusal('42501', null);
    if (fn.startsWith('instr_') && session.role === 'student') throw new Refusal('42501', null);
    switch (fn) {
      case 'admin_course_deletion_impact': {
        const course = courseOf(args.p_subject);
        return {
          ...tally(course.id),
          removed: removals.has(course.id),
          has_request: pendingOf(course.id) !== undefined,
        };
      }
      case 'admin_course_deletions':
        return {
          pending: requests
            .filter((one) => one.status === 'pending')
            .map((one) => ({
              ...tally(one.subject),
              id: one.id,
              subject_id: one.subject,
              title: one.title,
              requested_by: nameOf(one.by),
              reason: one.reason,
              created_at: one.at,
            })),
          removed: [...removals].map(([id, one]) => {
            const { title, owner } = courseOf(id);
            return {
              subject_id: id,
              title,
              instructor: owner === null ? null : nameOf(owner),
              reason: one.reason,
              removed_by: nameOf(one.by),
              removed_at: one.at,
              status_before: one.before,
              requested: one.requested,
            };
          }),
        };
      case 'admin_resolve_course_deletion': {
        const approve = args.p_decision === 'approve';
        const note = textOf(args.p_note, !approve);
        const request = requests.find((one) => one.id === args.p_request);
        if (!request) throw notFound();
        if (request.status !== 'pending') throw invalid('not_pending');
        const course = courseOf(request.subject);
        if (approve && closeStale(session, course)) return 'stale';
        if (approve) retire(course, request.reason, session.user, true);
        request.status = approve ? 'approved' : 'rejected';
        tell(session, approve ? course.owner : request.by, request.status, course, note);
        return request.status;
      }
      case 'admin_remove_course': {
        const reason = textOf(args.p_reason, true) ?? '';
        const course = courseOf(args.p_subject);
        closeStale(session, course);
        const request = pendingOf(course.id);
        retire(course, reason, session.user, request !== undefined);
        if (request) request.status = 'approved';
        tell(session, course.owner, 'removed', course, reason);
        return null;
      }
      case 'admin_restore_course': {
        const course = courseOf(args.p_subject);
        const removal = removals.get(course.id);
        if (!removal) throw invalid('not_removed');
        removals.delete(course.id);
        course.status = removal.before;
        tell(session, course.owner, 'restored', course, null);
        return null;
      }
      case 'instr_course_deletions':
        return {
          pending: requests
            .filter((one) => one.by === session.user && one.status === 'pending')
            .map((one) => ({
              id: one.id,
              subject_id: one.subject,
              reason: one.reason,
              created_at: one.at,
            })),
          removed: [...removals]
            .filter(([id]) => courseOf(id).owner === session.user)
            .map(([id, one]) => ({ subject_id: id, removed_at: one.at })),
          notices: notices
            .filter((one) => one.to === session.user && !one.seen)
            .map((one) => ({
              id: one.id,
              outcome: one.outcome,
              subject_id: one.subject,
              title: one.title,
              note: one.note,
              created_at: one.at,
            }))
            .reverse(),
        };
      case 'instr_request_course_deletion': {
        const course = courseOf(args.p_subject);
        if (course.owner !== session.user) throw notFound();
        const reason = textOf(args.p_reason, true) ?? '';
        if (removals.has(course.id)) throw invalid('course_removed');
        if (pendingOf(course.id)) throw invalid('already_requested');
        const id = uuidOf(1, requests.length + 1);
        requests.push({
          id,
          subject: course.id,
          title: course.title,
          by: session.user,
          reason,
          status: 'pending',
          at: now().toISOString(),
        });
        return id;
      }
      case 'instr_cancel_course_deletion': {
        const request = requests.find(
          (one) => one.id === args.p_request && one.by === session.user,
        );
        if (!request) throw notFound();
        if (request.status !== 'pending') throw invalid('not_pending');
        request.status = 'canceled';
        return null;
      }
      case 'instr_dismiss_course_deletion_notice': {
        const notice = notices.find((one) => one.id === args.p_notice && one.to === session.user);
        if (!notice) throw notFound();
        notice.seen = true;
        return null;
      }
      default:
        return [...removals.keys()].filter((id) => canStudy(session.user, id));
    }
  };

  const answer = (
    session: FakeSession,
    fn: string,
    args: Record<string, unknown> = {},
  ): FakeReply => {
    calls.push({ fn, args, user: session.user });
    if (!DELETION_RPCS.has(fn)) {
      return { data: null, error: { code: 'PGRST202', message: 'No existe', hint: null } };
    }
    try {
      return { data: run(session, fn, args), error: null };
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return { data: null, error: { code: error.code, message: error.message, hint: error.hint } };
    }
  };

  return { calls, answer };
}

export type FakeDeletionCloud = ReturnType<typeof createFakeDeletionCloud>;
