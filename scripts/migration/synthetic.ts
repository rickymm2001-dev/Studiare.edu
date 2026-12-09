// Generador del archivo SINTÉTICO de alumnos e inscripciones (8.3, paso 2 del plan). Todo está inventado
// Nombres de una lista corta, correos en example.com y teléfonos que no existen. Semilla fija, así
// la misma semilla da siempre los mismos archivos. Lleva casos sucios a propósito para probar la
// validación (correo repetido, correo inválido, curso inexistente, inscripción duplicada, alumno sin compras)
// Los archivos se escriben fuera del repo. Aquí solo se arman los textos
import { normalizeTitle } from './course-index.ts';
import type { CourseIndex } from './schema.ts';

export interface SyntheticOptions {
  seed?: number;
  students?: number;
  enrolments?: number;
  format?: 'csv' | 'json';
}

export interface SyntheticResult {
  studentsFile: string;
  enrolmentsFile: string;
  studentsText: string;
  enrolmentsText: string;
  /** Lo que el generador metió a propósito, para que las pruebas lo comparen con lo que detecta la validación */
  expected: {
    studentRows: number;
    studentsRejected: Record<string, number>;
    enrolmentRows: number;
    enrolmentsRejected: Record<string, number>;
    duplicates: number;
    studentsWithoutPurchases: number;
  };
}

/** Generador pseudoaleatorio chico y repetible */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  'Ana',
  'Luis',
  'María',
  'Carlos',
  'Sofía',
  'Jorge',
  'Valeria',
  'Diego',
  'Camila',
  'Andrés',
  'Daniela',
  'Miguel',
  'Fernanda',
  'Pablo',
  'Regina',
  'Iván',
  'Paola',
  'Hugo',
  'Renata',
  'Óscar',
];
const LAST = [
  'Pérez',
  'Gómez',
  'Herrera',
  'Castillo',
  'Ramírez',
  'Torres',
  'Salazar',
  'Mena',
  'Cruz',
  'Ortega',
  'Navarro',
  'Chan',
  'Pech',
  'Canul',
  'Vela',
  'Domínguez',
  'Aguilar',
  'Rojas',
  'Sosa',
  'Medina',
];

function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function csvCell(value: string, delimiter: string): string {
  return /["\r\n]/.test(value) || value.includes(delimiter)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

function toCsv(headers: string[], rows: string[][], delimiter: string): string {
  const lines = [headers, ...rows].map((row) =>
    row.map((cell) => csvCell(cell, delimiter)).join(delimiter),
  );
  return `\ufeff${lines.join('\r\n')}\r\n`;
}

function toJson(headers: string[], rows: string[][]): string {
  const objects = rows.map((row) => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ''])));
  return `${JSON.stringify({ data: objects }, null, 1)}\n`;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = items[i] as T;
    items[i] = items[j] as T;
    items[j] = a;
  }
  return items;
}

interface Enrolment {
  studentId: string;
  email: string;
  courseId: string;
  title: string;
  date: string;
}

export function generateSynthetic(
  index: CourseIndex,
  options: SyntheticOptions = {},
): SyntheticResult {
  const random = mulberry32(options.seed ?? 2027);
  const total = options.students ?? 236;
  const enrolmentTarget = options.enrolments ?? 2114;
  const format = options.format ?? 'csv';
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;

  // Alumnos limpios y únicos
  const dirty = { duplicateEmail: 3, invalidEmail: 2, emptyEmail: 1, duplicateId: 1 };
  const dirtyTotal = Object.values(dirty).reduce((a, b) => a + b, 0);
  const cleanCount = total - dirtyTotal;
  interface Student {
    id: string;
    name: string;
    email: string;
    phone: string;
  }
  const clean: Student[] = [];
  for (let i = 0; i < cleanCount; i += 1) {
    const first = pick(FIRST);
    const last = pick(LAST);
    clean.push({
      id: String(2000 + i),
      name: `${first} ${last}`,
      email: `${plain(first)}.${plain(last)}${i + 1}@example.com`,
      phone: `55 5550 ${String(1000 + i).slice(-4)}`,
    });
  }
  const rows: Student[] = [...clean];
  let nextId = 2000 + cleanCount;
  // Correo repetido. Mismo correo con otro identificador, en mayúsculas y con espacios
  const aliasOf = new Map<string, string>();
  for (let i = 0; i < dirty.duplicateEmail; i += 1) {
    const original = clean[10 + i * 17] as Student;
    const copy = {
      id: String(nextId),
      name: original.name,
      email: ` ${original.email.toUpperCase()} `,
      phone: '',
    };
    nextId += 1;
    rows.push(copy);
    aliasOf.set(copy.id, original.id);
  }
  const invalidEmails = ['sin-arroba.example.com', 'dos@@example.com'];
  for (let i = 0; i < dirty.invalidEmail; i += 1) {
    rows.push({
      id: String(nextId),
      name: `Inválido ${i + 1}`,
      email: invalidEmails[i] ?? 'x',
      phone: '',
    });
    nextId += 1;
  }
  rows.push({ id: String(nextId), name: 'Sin correo', email: '', phone: '' });
  const rejectedIds = rows.slice(-3).map((student) => student.id);
  // Identificador repetido. Otro alumno con el identificador de uno que ya está
  rows.push({
    id: (clean[3] as Student).id,
    name: 'Id repetido',
    email: 'id.repetido@example.com',
    phone: '',
  });

  // Alumnos sin compras. Los últimos seis limpios
  const withoutPurchases = new Set(clean.slice(-6).map((student) => student.id));
  const buyers = clean.filter((student) => !withoutPurchases.has(student.id));

  const courses = index.courses;
  const titleCount = new Map<string, number>();
  for (const course of courses) {
    const key = normalizeTitle(course.title);
    titleCount.set(key, (titleCount.get(key) ?? 0) + 1);
  }
  const titleIsUnique = (title: string): boolean =>
    title !== '' && titleCount.get(normalizeTitle(title)) === 1;
  const date = (): string => {
    const year = 2019 + Math.floor(random() * 8);
    const month = 1 + Math.floor(random() * 12);
    const day = 1 + Math.floor(random() * 28);
    return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
  };

  const dirtyEnrol = { badCourse: 8, badStudent: 5, rejectedStudent: 6, duplicates: 12 };
  const dirtyEnrolTotal = Object.values(dirtyEnrol).reduce((a, b) => a + b, 0);
  const validTarget = enrolmentTarget - dirtyEnrolTotal;
  const used = new Set<string>();
  const valid: Enrolment[] = [];
  let guard = 0;
  while (valid.length < validTarget - aliasOf.size && guard < 200000) {
    guard += 1;
    // Sesgo hacia los primeros alumnos para que haya quien compre mucho y quien compre poco
    const student = buyers[Math.floor(random() * random() * buyers.length)] as Student;
    const course = pick(courses);
    const pair = `${student.id}|${course.cid}`;
    if (used.has(pair)) continue;
    used.add(pair);
    const style = random();
    valid.push({
      // Algo más del 10 por ciento sin identificador del alumno (solo correo) y 5 por ciento sin id de curso
      studentId: style < 0.1 ? '' : student.id,
      email: student.email,
      courseId: style > 0.95 && titleIsUnique(course.title) ? '' : course.cid,
      title: course.title,
      date: valid.length === 7 || valid.length === 91 ? 'ayer' : date(),
    });
  }
  // Inscripciones a nombre de un alumno de correo repetido. Entran a la cuenta que sí quedó
  for (const [copyId, originalId] of aliasOf) {
    for (const course of courses) {
      const pair = `${originalId}|${course.cid}`;
      if (used.has(pair)) continue;
      used.add(pair);
      valid.push({ studentId: copyId, email: '', courseId: course.cid, title: '', date: date() });
      break;
    }
  }
  const result: Enrolment[] = valid;
  const dirtyList: Enrolment[] = [];
  for (let i = 0; i < dirtyEnrol.badCourse; i += 1) {
    const student = pick(buyers);
    dirtyList.push(
      i % 2 === 0
        ? {
            studentId: student.id,
            email: student.email,
            courseId: String(9001 + i),
            title: '',
            date: date(),
          }
        : {
            studentId: student.id,
            email: student.email,
            courseId: '',
            title: `Curso inventado ${i}`,
            date: date(),
          },
    );
  }
  for (let i = 0; i < dirtyEnrol.badStudent; i += 1) {
    dirtyList.push({
      studentId: String(990000 + i),
      email: '',
      courseId: pick(courses).cid,
      title: '',
      date: date(),
    });
  }
  for (let i = 0; i < dirtyEnrol.rejectedStudent; i += 1) {
    dirtyList.push({
      studentId: rejectedIds[i % rejectedIds.length] as string,
      email: '',
      courseId: pick(courses).cid,
      title: '',
      date: date(),
    });
  }
  for (let i = 0; i < dirtyEnrol.duplicates; i += 1) {
    const original = result[20 + i * 31] as Enrolment;
    dirtyList.push({ ...original, date: date() });
  }
  const all = shuffle([...result, ...dirtyList], random);

  const studentHeaders = ['Id usuario', 'Nombre', 'Email', 'Telefono'];
  const enrolmentHeaders = ['Id usuario', 'Email', 'Id curso', 'Curso', 'Fecha de inscripcion'];
  const studentRows = rows.map((s) => [s.id, s.name, s.email, s.phone]);
  const enrolmentRows = all.map((e) => [e.studentId, e.email, e.courseId, e.title, e.date]);
  const csv = format === 'csv';
  return {
    studentsFile: csv ? 'alumnos-sinteticos.csv' : 'alumnos-sinteticos.json',
    enrolmentsFile: csv ? 'inscripciones-sinteticas.csv' : 'inscripciones-sinteticas.json',
    studentsText: csv
      ? toCsv(studentHeaders, studentRows, ';')
      : toJson(studentHeaders, studentRows),
    enrolmentsText: csv
      ? toCsv(enrolmentHeaders, enrolmentRows, ',')
      : toJson(enrolmentHeaders, enrolmentRows),
    expected: {
      studentRows: rows.length,
      studentsRejected: {
        correo_repetido: dirty.duplicateEmail,
        correo_invalido: dirty.invalidEmail,
        correo_vacio: dirty.emptyEmail,
        id_repetido: dirty.duplicateId,
      },
      enrolmentRows: all.length,
      enrolmentsRejected: {
        curso_inexistente: dirtyEnrol.badCourse,
        alumno_inexistente: dirtyEnrol.badStudent,
        alumno_rechazado: dirtyEnrol.rejectedStudent,
      },
      duplicates: dirtyEnrol.duplicates,
      studentsWithoutPurchases: withoutPurchases.size,
    },
  };
}
