// El aviso en palabras llanas de lo que falló. Nunca muestra un código, un identificador ni el texto crudo del servidor
import type { PeopleFailure } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';

const failures = peopleLaneText.failures;
const denied = peopleLaneText.role.denied;

export function failureText(reason: PeopleFailure): string {
  switch (reason) {
    case 'self':
    case 'owner_not_assignable':
    case 'cannot_remove_owner':
    case 'only_owner_manages_admins':
      return denied[reason];
    case 'instructor_other_role':
      return failures.instructorOtherRole;
    case 'instructor_has_subjects':
      return failures.instructorHasSubjects;
    case 'account_missing':
      return failures.accountMissing;
    default:
      return failures[reason];
  }
}
