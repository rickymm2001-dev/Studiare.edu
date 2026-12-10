// Plan de la importación (8.3, pasos 3 a 5). Junta alumnos validados, inscripciones y el índice de cursos y
// dice qué cuentas y qué accesos se crearían, sin escribir nada. Es una función pura, así la corrida en seco
// y la carga real calculan exactamente lo mismo.
//
// Cuadre de conteos
//   alumnos leídos = aceptados + rechazados
//   inscripciones leídas = con acceso + duplicadas + rechazadas + pendientes
//   accesos por tipo suman el total de accesos, y el total es la suma de los accesos de las cuentas
import { createHash } from 'node:crypto';
import { normalizeTitle } from './course-index.ts';
import {
  ImportError,
  type ColumnMap,
  type CourseIndex,
  type EnrolmentRow,
  type GrantRef,
  type GrantScope,
} from './schema.ts';
import { normalizeEmail, type StudentsResult } from './validate.ts';

/** 11 de enero de 2027 a las 00:00 en Mérida (UTC menos seis, sin horario de verano) */
export const DEFAULT_STARTS_AT = '2027-01-11T06:00:00.000Z';
export const ACCESS_MONTHS = 12;

export function addMonths(iso: string, months: number): string {
  const start = new Date(iso);
  if (Number.isNaN(start.getTime())) throw new ImportError('La fecha de inicio no es válida');
  const end = new Date(start.getTime());
  end.setUTCMonth(end.getUTCMonth() + months);
  return end.toISOString();
}

export type EnrolmentRejection =
  | 'renglon_mal_formado'
  | 'sin_referencia_alumno'
  | 'alumno_inexistente'
  | 'alumno_rechazado'
  | 'alumno_en_conflicto'
  | 'sin_referencia_curso'
  | 'curso_inexistente'
  | 'curso_ambiguo';

export interface PlannedAccount {
  email: string;
  /** Identificadores del panel viejo que llegaron a esta cuenta */
  legacyIds: string[];
  /** Lo que se da, sin repetir y en orden estable */
  grants: GrantRef[];
  /** Inscripciones que dieron acceso */
  enrolments: number;
}

export interface PlanCounts {
  students: {
    read: number;
    accepted: number;
    rejected: number;
    rejectedByReason: Record<string, number>;
    withoutName: number;
  };
  enrolments: {
    read: number;
    withAccess: number;
    duplicates: number;
    rejected: number;
    pending: number;
    rejectedByReason: Record<string, number>;
    withoutValidDate: number;
  };
  accounts: { toCreate: number; withoutPurchases: number };
  grants: { total: number; byScope: Record<GrantScope, number> };
  /** Vacío cuando todo cuadra. Cada texto describe una resta que no dio cero */
  mismatches: string[];
}

export interface PlanDetail {
  rejectedStudents: { line: number; reason: string }[];
  rejectedEnrolments: { line: number; reason: EnrolmentRejection }[];
  duplicateEnrolments: { line: number; cid: string }[];
  pendingEnrolments: { line: number; cid: string; reason: string }[];
  /** Por curso pendiente, cuántas inscripciones y por qué */
  pendingByCourse: { cid: string; title: string; reason: string; enrolments: number }[];
  /** Por curso con nota (bloque compartido), cuántas inscripciones llegaron */
  notes: { cid: string; title: string; note: string; enrolments: number }[];
  /** Por curso, cuántas inscripciones dieron acceso. Útil para cuadrar contra el panel viejo */
  accessByCourse: { cid: string; title: string; enrolments: number }[];
}

export interface ImportPlan {
  startsAt: string;
  endsAt: string;
  accounts: PlannedAccount[];
  counts: PlanCounts;
  detail: PlanDetail;
  /** Bloque que se da a cambio de un curso, a qué curso (cid) pertenece. Para comprobar el bloque en el servidor */
  blockOwners: Record<string, string>;
  /** Huella del plan. La carga real la exige para asegurar que se carga lo mismo que se revisó en seco */
  fingerprint: string;
}

function bump(record: Record<string, number>, key: string): void {
  record[key] = (record[key] ?? 0) + 1;
}

/** Fecha aceptable según el orden configurado. Nulo si no se reconoce. Solo informa, no decide accesos */
export function parseLegacyDate(raw: string, order: ColumnMap['dateOrder']): string | null {
  const text = raw.trim();
  if (text === '') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(text);
  const slash = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s.*)?$/.exec(text);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    year = Number(slash[3]);
    day = order === 'dmy' ? first : second;
    month = order === 'dmy' ? second : first;
  } else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  if (year < 2000 || year > 2100) return null;
  return date.toISOString().slice(0, 10);
}

export interface BuildPlanInput {
  students: StudentsResult;
  enrolments: readonly EnrolmentRow[];
  index: CourseIndex;
  dateOrder?: ColumnMap['dateOrder'];
  startsAt?: string;
  months?: number;
}

export function buildPlan(input: BuildPlanInput): ImportPlan {
  const { students, index } = input;
  const startsAt = input.startsAt ?? DEFAULT_STARTS_AT;
  const endsAt = addMonths(startsAt, input.months ?? ACCESS_MONTHS);

  const courseById = new Map(index.courses.map((course) => [course.cid, course]));
  const coursesByTitle = new Map<string, typeof index.courses>();
  for (const course of index.courses) {
    const title = normalizeTitle(course.title);
    if (title === '') continue;
    coursesByTitle.set(title, [...(coursesByTitle.get(title) ?? []), course]);
  }

  const accountByEmail = new Map<string, PlannedAccount>();
  for (const student of students.accepted) {
    accountByEmail.set(student.email, {
      email: student.email,
      legacyIds: student.legacyId !== '' ? [student.legacyId] : [],
      grants: [],
      enrolments: 0,
    });
  }
  for (const [legacyId, email] of students.emailByLegacyId) {
    const account = accountByEmail.get(email);
    if (account && !account.legacyIds.includes(legacyId)) account.legacyIds.push(legacyId);
  }

  const rejectedEnrolments: PlanDetail['rejectedEnrolments'] = [];
  const duplicateEnrolments: PlanDetail['duplicateEnrolments'] = [];
  const pendingEnrolments: PlanDetail['pendingEnrolments'] = [];
  const pendingCount = new Map<string, number>();
  const accessCount = new Map<string, number>();
  const rejectedByReason: Record<string, number> = {};
  const seen = new Set<string>();
  const grantSets = new Map<string, Map<string, GrantRef>>();
  let withAccess = 0;
  let withoutValidDate = 0;

  for (const row of input.enrolments) {
    const reject = (reason: EnrolmentRejection): void => {
      rejectedEnrolments.push({ line: row.line, reason });
      bump(rejectedByReason, reason);
    };
    if (row.malformed) {
      reject('renglon_mal_formado');
      continue;
    }

    // Alumno. Por identificador viejo o por correo. Si vienen los dos y no coinciden, no se adivina
    const byId = row.studentId !== '' ? students.emailByLegacyId.get(row.studentId) : undefined;
    const typed = normalizeEmail(row.studentEmail);
    const byEmail = typed !== '' && accountByEmail.has(typed) ? typed : undefined;
    if (row.studentId === '' && typed === '') {
      reject('sin_referencia_alumno');
      continue;
    }
    // Con identificador y correo, el correo tiene que ser el del dueño del identificador. Si no lo es, no se
    // adivina, aunque sea el correo de otra cuenta aceptada o de un alumno rechazado
    if (
      row.studentId !== '' &&
      typed !== '' &&
      typed !== byId &&
      (byId !== undefined || byEmail !== undefined || students.rejectedEmails.has(typed))
    ) {
      reject('alumno_en_conflicto');
      continue;
    }
    const email = byId ?? byEmail ?? null;
    if (email === null) {
      const wasRejected =
        (row.studentId !== '' && students.rejectedLegacyIds.has(row.studentId)) ||
        (typed !== '' && students.rejectedEmails.has(typed));
      reject(wasRejected ? 'alumno_rechazado' : 'alumno_inexistente');
      continue;
    }

    // Curso. Por identificador y, si no viene, por título (o un título que en realidad es el número)
    let course: (typeof index.courses)[number] | undefined;
    const idText =
      row.courseId !== '' ? row.courseId : /^\d+$/.test(row.courseTitle) ? row.courseTitle : '';
    if (idText !== '') {
      course = courseById.get(idText.replace(/^0+(?=\d)/, ''));
      if (!course) {
        reject('curso_inexistente');
        continue;
      }
    } else if (row.courseTitle !== '') {
      const found = coursesByTitle.get(normalizeTitle(row.courseTitle)) ?? [];
      if (found.length > 1) {
        reject('curso_ambiguo');
        continue;
      }
      course = found[0];
      if (!course) {
        reject('curso_inexistente');
        continue;
      }
    } else {
      reject('sin_referencia_curso');
      continue;
    }

    if (parseLegacyDate(row.date, input.dateOrder ?? 'dmy') === null) withoutValidDate += 1;

    const pair = `${email}\u0000${course.cid}`;
    if (seen.has(pair)) {
      duplicateEnrolments.push({ line: row.line, cid: course.cid });
      continue;
    }
    seen.add(pair);

    if (course.status === 'pending') {
      pendingEnrolments.push({
        line: row.line,
        cid: course.cid,
        reason: course.reason ?? 'pendiente',
      });
      pendingCount.set(course.cid, (pendingCount.get(course.cid) ?? 0) + 1);
      continue;
    }

    withAccess += 1;
    accessCount.set(course.cid, (accessCount.get(course.cid) ?? 0) + 1);
    const account = accountByEmail.get(email);
    if (!account) throw new ImportError('Una inscripción apunta a una cuenta que no se planeó');
    account.enrolments += 1;
    const set = grantSets.get(email) ?? new Map<string, GrantRef>();
    for (const grant of course.grants) set.set(`${grant.scope}\u0000${grant.key}`, grant);
    grantSets.set(email, set);
  }

  const accounts = [...accountByEmail.values()]
    .map((account) => ({
      ...account,
      legacyIds: [...account.legacyIds].sort(),
      grants: [...(grantSets.get(account.email)?.values() ?? [])].sort(
        (a, b) => a.scope.localeCompare(b.scope) || a.key.localeCompare(b.key),
      ),
    }))
    .sort((a, b) => a.email.localeCompare(b.email));

  const byScope: Record<GrantScope, number> = { lesson: 0, block: 0, subject: 0 };
  let grantsTotal = 0;
  for (const account of accounts) {
    for (const grant of account.grants) {
      byScope[grant.scope] += 1;
      grantsTotal += 1;
    }
  }

  const studentReasons: Record<string, number> = {};
  for (const item of students.rejected) bump(studentReasons, item.reason);

  const enrolmentsRead = input.enrolments.length;
  const rejectedCount = rejectedEnrolments.length;
  const counts: PlanCounts = {
    students: {
      read: students.read,
      accepted: students.accepted.length,
      rejected: students.rejected.length,
      rejectedByReason: studentReasons,
      withoutName: students.withoutName,
    },
    enrolments: {
      read: enrolmentsRead,
      withAccess,
      duplicates: duplicateEnrolments.length,
      rejected: rejectedCount,
      pending: pendingEnrolments.length,
      rejectedByReason,
      withoutValidDate,
    },
    accounts: {
      toCreate: accounts.length,
      withoutPurchases: accounts.filter((account) => account.grants.length === 0).length,
    },
    grants: { total: grantsTotal, byScope },
    mismatches: [],
  };
  const mismatches = counts.mismatches;
  if (counts.students.read !== counts.students.accepted + counts.students.rejected)
    mismatches.push('Los alumnos leídos no son aceptados más rechazados');
  if (
    counts.enrolments.read !==
    withAccess + counts.enrolments.duplicates + rejectedCount + counts.enrolments.pending
  )
    mismatches.push(
      'Las inscripciones leídas no son accesos más duplicadas más rechazadas más pendientes',
    );
  if (byScope.lesson + byScope.block + byScope.subject !== grantsTotal)
    mismatches.push('Los accesos por tipo no suman el total');
  if (accounts.length !== students.accepted.length)
    mismatches.push('Las cuentas planeadas no son los alumnos aceptados');
  const accessSum = [...accessCount.values()].reduce((sum, n) => sum + n, 0);
  if (accessSum !== withAccess)
    mismatches.push('Los accesos por curso no suman las inscripciones con acceso');

  const detail: PlanDetail = {
    rejectedStudents: students.rejected.map((item) => ({ line: item.line, reason: item.reason })),
    rejectedEnrolments,
    duplicateEnrolments,
    pendingEnrolments,
    pendingByCourse: [...pendingCount]
      .map(([cid, n]) => ({
        cid,
        title: courseById.get(cid)?.title ?? '',
        reason: courseById.get(cid)?.reason ?? 'pendiente',
        enrolments: n,
      }))
      .sort((a, b) => Number(a.cid) - Number(b.cid)),
    notes: [...accessCount]
      .flatMap(([cid, n]) => {
        const course = courseById.get(cid);
        return course?.note ? [{ cid, title: course.title, note: course.note, enrolments: n }] : [];
      })
      .sort((a, b) => Number(a.cid) - Number(b.cid)),
    accessByCourse: [...accessCount]
      .map(([cid, n]) => ({ cid, title: courseById.get(cid)?.title ?? '', enrolments: n }))
      .sort((a, b) => Number(a.cid) - Number(b.cid)),
  };

  const blockOwners: Record<string, string> = {};
  for (const account of accounts) {
    for (const grant of account.grants) {
      if (grant.scope !== 'block') continue;
      const owner = index.courses.find((course) =>
        course.grants.some((g) => g.scope === 'block' && g.key === grant.key),
      );
      if (owner) blockOwners[grant.key] = owner.cid;
    }
  }

  return {
    startsAt,
    endsAt,
    accounts,
    blockOwners,
    counts,
    detail,
    fingerprint: planFingerprint(accounts, startsAt, endsAt),
  };
}

export function planFingerprint(
  accounts: readonly PlannedAccount[],
  startsAt: string,
  endsAt: string,
): string {
  const canonical = JSON.stringify({
    startsAt,
    endsAt,
    accounts: accounts.map((account) => [
      account.email,
      account.grants.map((grant) => `${grant.scope}|${grant.key}`),
    ]),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function allKeys(plan: ImportPlan): string[] {
  return [
    ...new Set(plan.accounts.flatMap((account) => account.grants.map((grant) => grant.key))),
  ].sort();
}
