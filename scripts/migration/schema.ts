// Formato intermedio de la migración de alumnos (M2, 8.3 del plan de pregrado) y su archivo de mapeo de columnas.
//
// El export real del panel viejo puede llegar como CSV o como JSON y con encabezados en español. En vez de
// atar el código a esos encabezados, el lector busca cada campo por una lista de nombres posibles que vive en
// un archivo editable (mapeo-columnas.json). El día del export real solo se ajusta ese archivo.
//
// Alumnos. identificador viejo (opcional), nombre y correo.
// Inscripciones. alumno por identificador viejo o por correo, curso por identificador o por título, y fecha.
//
// Este módulo no lleva datos de nadie. Los mensajes de error nunca incluyen valores de las celdas
import { z } from 'zod';

export class ImportError extends Error {
  override name = 'ImportError';
  /**
   * Detalle que puede traer datos del archivo, como los encabezados. Nunca va a pantalla. La línea de comandos
   * lo escribe en un archivo de la carpeta de salida, que está fuera del repo
   */
  detail: string | undefined;
  constructor(message: string, detail?: string) {
    super(message);
    this.detail = detail;
  }
}

const Aliases = z.array(z.string().min(1)).min(1);

export const ColumnMapSchema = z.strictObject({
  version: z.literal(1),
  /** auto detecta la coma, el punto y coma, el tabulador o la barra vertical por el encabezado */
  delimiter: z.enum(['auto', ',', ';', '\t', '|']),
  /** Orden de día y mes cuando la fecha viene como 03/04/2026 */
  dateOrder: z.enum(['dmy', 'mdy']),
  students: z.strictObject({
    legacyId: Aliases.optional(),
    email: Aliases,
    name: Aliases.optional(),
    firstName: Aliases.optional(),
    lastName: Aliases.optional(),
  }),
  enrolments: z.strictObject({
    studentId: Aliases.optional(),
    studentEmail: Aliases.optional(),
    courseId: Aliases.optional(),
    courseTitle: Aliases.optional(),
    date: Aliases.optional(),
  }),
});
export type ColumnMap = z.infer<typeof ColumnMapSchema>;

/** Nombres de columna que se esperan del panel viejo (Academy LMS). Se comparan sin acentos ni mayúsculas */
export const DEFAULT_COLUMN_MAP: ColumnMap = {
  version: 1,
  delimiter: 'auto',
  dateOrder: 'dmy',
  students: {
    legacyId: [
      'id',
      'id usuario',
      'id alumno',
      'id estudiante',
      'user id',
      'user_id',
      'student id',
    ],
    email: ['email', 'correo', 'correo electronico', 'e-mail', 'mail'],
    name: ['nombre', 'nombre completo', 'alumno', 'estudiante', 'name'],
    firstName: ['first name', 'first_name', 'nombres'],
    lastName: ['last name', 'last_name', 'apellidos', 'apellido'],
  },
  enrolments: {
    studentId: ['id usuario', 'id alumno', 'id estudiante', 'user id', 'user_id', 'student id'],
    studentEmail: ['email', 'correo', 'correo electronico', 'e-mail', 'mail'],
    courseId: ['id curso', 'curso id', 'course id', 'course_id', 'cid'],
    courseTitle: [
      'curso',
      'titulo del curso',
      'titulo',
      'nombre del curso',
      'course',
      'course title',
    ],
    date: [
      'fecha',
      'fecha de inscripcion',
      'fecha de alta',
      'fecha de registro',
      'fecha de creacion',
      'date',
      'enrol date',
    ],
  },
};

/** Alumno tal cual lo leyó el lector, ya con el formato intermedio */
export interface StudentRow {
  /** Renglón del archivo. En CSV el de la primera línea del registro (el encabezado es el 1), en JSON la posición */
  line: number;
  legacyId: string;
  name: string;
  email: string;
  malformed: boolean;
}

export interface EnrolmentRow {
  line: number;
  studentId: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  date: string;
  malformed: boolean;
}

/** Un acceso que se da. La llave es la legacy_key que dejó M1 en el catálogo (lesson:c53, block:a/b, subject:a) */
export type GrantScope = 'lesson' | 'block' | 'subject';
export interface GrantRef {
  scope: GrantScope;
  key: string;
}

export const COURSE_INDEX_VERSION = 1;

export const CourseIndexSchema = z.strictObject({
  version: z.literal(COURSE_INDEX_VERSION),
  /** De qué archivos de M1 salió, para saber si cambiaron desde que se armó */
  source: z.strictObject({ catalogSha256: z.string(), mappingSha256: z.string() }),
  courses: z.array(
    z.strictObject({
      cid: z.string().regex(/^\d+$/),
      title: z.string(),
      status: z.enum(['mapped', 'pending']),
      /** Solo en los pendientes, el motivo corto que dejó M1 */
      reason: z.string().nullable(),
      /** Lo que da comprar este curso. Vacío en los pendientes */
      grants: z.array(
        z.strictObject({ scope: z.enum(['lesson', 'block', 'subject']), key: z.string().min(1) }),
      ),
      /** Notas para el informe, como un bloque compartido que se dio por clases */
      note: z.string().nullable(),
    }),
  ),
});
export type CourseIndex = z.infer<typeof CourseIndexSchema>;
