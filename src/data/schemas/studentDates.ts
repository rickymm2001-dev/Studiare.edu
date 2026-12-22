// Las fechas importantes del alumno (migración 20270205000001_student_dates.sql). Los tipos y los topes que valida la base,
// repetidos aquí para avisar antes de mandar. Quien manda es la base
import { z } from 'zod';

export const STUDENT_DATE_KINDS = ['partial', 'ordinary', 'extraordinary', 'other'] as const;
export const StudentDateKindSchema = z.enum(STUDENT_DATE_KINDS);
export type StudentDateKind = z.infer<typeof StudentDateKindSchema>;

export const STUDENT_DATE_LIMITS = {
  noteMax: 140,
  /** La base acepta un día más de cada lado, por la hora de la plataforma */
  daysBack: 365,
  daysAhead: 730,
} as const;

/** Un día AAAA-MM-DD que existe en el calendario */
export const DaySchema = z.iso.date();
