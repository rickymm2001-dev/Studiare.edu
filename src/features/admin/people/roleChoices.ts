// Qué roles ofrece la pantalla Personas para una cuenta y por qué no ofrece los demás. Las reglas son las de
// engines/roles, las mismas que aplica set_user_role. Se suman las del servidor para el instructor. Solo un alumno pasa
// a instructor con admin_set_instructor_role, y quien todavía es dueño de materias no deja de serlo hasta reasignarlas
import { assignableRoles, checkRoleChange, type AppRole } from '@/engines/roles';
import { peopleLaneText } from '@/i18n/lanes/people';

export const ROLE_ORDER = ['student', 'instructor', 'admin'] as const;
export type OfferedRole = (typeof ROLE_ORDER)[number];

export interface RoleChoice {
  value: OfferedRole;
  /** false es que no se puede elegir, y reason dice por qué */
  allowed: boolean;
  reason: string | null;
}

export interface RoleChoices {
  choices: RoleChoice[];
  /** Una frase para toda la sección cuando el rol no se maneja aquí, como el del dueño */
  note: string | null;
}

export function roleChoices(input: {
  caller: AppRole;
  target: AppRole;
  isSelf: boolean;
  subjectCount: number;
}): RoleChoices {
  const { caller, target, isSelf, subjectCount } = input;
  const text = peopleLaneText.role;
  if (target === 'owner') {
    return {
      note: text.ownerNote,
      choices: ROLE_ORDER.map((value) => ({ value, allowed: false, reason: null })),
    };
  }
  if (target === 'physician') {
    return {
      note: text.physicianNote,
      choices: ROLE_ORDER.map((value) => ({ value, allowed: false, reason: null })),
    };
  }
  // assignableRoles ofrece lo que el motor permite, con el rol actual incluido
  const fromEngine = new Set<AppRole>(assignableRoles(caller, target, isSelf, 'pregrado'));
  return {
    note: null,
    choices: ROLE_ORDER.map((value): RoleChoice => {
      if (value === target) return { value, allowed: true, reason: null };
      // admin_set_instructor_role solo acepta a un alumno, y de un admin a instructor no deja renglón de instructor
      if (value === 'instructor' && target !== 'student') {
        return { value, allowed: false, reason: peopleLaneText.failures.instructorOtherRole };
      }
      const check = checkRoleChange({ caller, target, next: value, isSelf });
      if (!check.ok) return { value, allowed: false, reason: text.denied[check.reason] };
      // El motor no ofrece instructor a quien no lo es, porque lo da admin_set_instructor_role. Aquí sí se ofrece
      if (!fromEngine.has(value) && value !== 'instructor') {
        return { value, allowed: false, reason: text.denied.not_admin };
      }
      if (target === 'instructor' && subjectCount > 0) {
        return { value, allowed: false, reason: text.keepSubjects(subjectCount) };
      }
      return { value, allowed: true, reason: null };
    }),
  };
}

/** Por qué función de servidor pasa el cambio. De alumno a instructor y de vuelta, admin_set_instructor_role */
export function roleRoute(from: AppRole, to: OfferedRole): 'instructor' | 'role' {
  return (from === 'student' && to === 'instructor') || (from === 'instructor' && to === 'student')
    ? 'instructor'
    : 'role';
}
