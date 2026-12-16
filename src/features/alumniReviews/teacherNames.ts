// Los nombres de quienes dieron la clase, en una frase (Joss Millet y Paco Murguía)
import type { AlumniTeacher } from '@/data/alumniReviews/alumniReviews';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';

const list = new Intl.ListFormat('es-MX', { type: 'conjunction' });

export const teacherNames = (teachers: readonly AlumniTeacher[]) =>
  list.format(teachers.map((teacher) => alumniLaneText.teachers[teacher]));
