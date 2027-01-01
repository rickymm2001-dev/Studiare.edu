// Las fechas importantes del alumno (migraciones 20270205000001_student_dates.sql y 20270215000001_calendar_dates.sql). Los
// tipos, los colores y los topes que valida la base, repetidos aquí para avisar antes de mandar. Quien manda es la base
import { z } from 'zod';

/** Los tipos que existen desde la primera versión. Son los únicos que conocen Inicio y la lista del instructor */
export const STUDENT_DATE_KINDS = ['partial', 'ordinary', 'extraordinary', 'other'] as const;
export const StudentDateKindSchema = z.enum(STUDENT_DATE_KINDS);
export type StudentDateKind = z.infer<typeof StudentDateKindSchema>;

/** Los que puede ver el instructor de la materia, y los que piden materia */
export const EXAM_KINDS = ['partial', 'ordinary', 'extraordinary'] as const;
export type ExamKind = (typeof EXAM_KINDS)[number];

/** Los de arriba y el pendiente, que llegó con el calendario nuevo y solo lo lee my_calendar_dates */
export const CalendarDateKindSchema = z.enum([...STUDENT_DATE_KINDS, 'pending']);
export type CalendarDateKind = z.infer<typeof CalendarDateKindSchema>;

export const isExamKind = (kind: CalendarDateKind): kind is ExamKind =>
  (EXAM_KINDS as readonly string[]).includes(kind);

/** En el orden de los seis tonos de materia */
export const DATE_COLORS = ['navy', 'blue', 'sky', 'aqua', 'lavender', 'graphite'] as const;
export const DateColorSchema = z.enum(DATE_COLORS);
export type DateColor = z.infer<typeof DateColorSchema>;

export const STUDENT_DATE_LIMITS = {
  noteMax: 140,
  titleMax: 80,
  /** La base acepta un día más de cada lado, por la hora de la plataforma */
  daysBack: 365,
  daysAhead: 730,
} as const;

/** Un día AAAA-MM-DD que existe en el calendario */
export const DaySchema = z.iso.date();

/** Una hora de pared. La base la contesta con segundos, 09:00:00, y aquí queda como 09:00 */
export const ClockSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:\d{2}(\.\d+)?)?$/)
  .transform((time) => time.slice(0, 5));
