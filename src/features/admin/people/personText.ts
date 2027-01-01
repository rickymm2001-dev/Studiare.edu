// Cómo se llama a una persona en Personas y cómo se escriben sus fechas
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { peopleLaneText } from '@/i18n/lanes/people';

const ZONE = 'America/Merida';

/** El primero que dice algo. Uno vacío o de puros espacios no cuenta */
export const firstText = (
  options: readonly (string | null | undefined)[],
  fallback: string,
): string =>
  options.map((option) => option?.trim() ?? '').find((option) => option !== '') ?? fallback;

/** El nombre completo si lo dio, o su alias */
export const personName = (person: Pick<DirectoryRow, 'fullName' | 'alias'>): string =>
  firstText([person.fullName, person.alias], peopleLaneText.table.noName);

/** Solo se suspende la cuenta de un alumno, y nadie la suya. Lo demás lo decide el servidor */
export const canBeSanctioned = (person: Pick<DirectoryRow, 'role'>, isSelf: boolean): boolean =>
  person.role === 'student' && !isSelf;

/** 10/12/2026 */
export const shortDay = (iso: string): string =>
  new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: ZONE,
  }).format(new Date(iso));

/** 15 de diciembre de 2026 */
export const longDay = (iso: string): string =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: ZONE }).format(new Date(iso));

/** 13 de febrero de 2001, de un día suelto AAAA-MM-DD, sin que la zona lo mueva */
export const plainDay = (date: string): string =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** Años cumplidos en el día today, los dos AAAA-MM-DD */
export function ageOn(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** Un administrador o el dueño ven todos los cursos, no hace falta contarlos */
export const coursesText = (person: Pick<DirectoryRow, 'role' | 'courses'>): string =>
  person.role === 'admin' || person.role === 'owner'
    ? peopleLaneText.table.allCourses
    : person.courses === 0
      ? peopleLaneText.table.noCourses
      : person.courses.toLocaleString('es-MX');
