// Lector tolerante de los archivos de alumnos e inscripciones (CSV o JSON). Sin dependencias.
// Tolera BOM, comillas con comillas dobles adentro, saltos de línea dentro de una celda, separador de coma,
// punto y coma, tabulador o barra vertical, y encabezados con acentos, mayúsculas o espacios de sobra.
//
// Privacidad. Ningún mensaje de error de este módulo incluye valores de celdas, solo posiciones y nombres de
// columna, porque el archivo real lleva datos personales y la salida de las corridas no debe filtrarlos
import { ImportError, type ColumnMap, type EnrolmentRow, type StudentRow } from './schema.ts';

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Encabezado sin acentos, en minúsculas y con un solo espacio entre palabras */
export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .trim();
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** El panel viejo mezcla HTML en las celdas (fotos, enlaces). Se deja solo el texto */
export function cleanCell(value: string): string {
  return (
    value
      // Solo etiquetas HTML de verdad. "Nombre <correo@dominio>" conserva el correo entre signos
      .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/gi, '')
      .replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (entity) => ENTITIES[entity] ?? entity)
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export interface Table {
  /** Encabezados normalizados, en el orden del archivo */
  headers: string[];
  records: { line: number; cells: string[]; malformed: boolean }[];
}

const DELIMITERS = [',', ';', '\t', '|'] as const;

function detectDelimiter(firstLine: string): string {
  let best = ',';
  let bestCount = 0;
  for (const delimiter of DELIMITERS) {
    let count = 0;
    let quoted = false;
    for (const char of firstLine) {
      if (char === '"') quoted = !quoted;
      else if (!quoted && char === delimiter) count += 1;
    }
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

/** CSV a lista de registros. Cada registro lleva el número de línea donde empieza (la primera es la 1) */
export function parseCsvRecords(
  text: string,
  delimiter: string,
): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;
  const endCell = (): void => {
    cells.push(cell);
    cell = '';
  };
  const endRecord = (): void => {
    endCell();
    if (cells.some((c) => c.trim() !== '')) records.push({ line: recordLine, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (quoted) {
      if (char === '"') {
        if (text.charAt(i + 1) === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else {
        if (char === '\n') line += 1;
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      endCell();
    } else if (char === '\r') {
      if (text.charAt(i + 1) === '\n') i += 1;
      endRecord();
      line += 1;
      recordLine = line;
    } else if (char === '\n') {
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      cell += char;
    }
  }
  if (quoted) throw new ImportError('El CSV termina con una comilla sin cerrar');
  if (cell !== '' || cells.length > 0) endRecord();
  return records;
}

function csvTable(text: string, delimiter: ColumnMap['delimiter']): Table {
  const body = stripBom(text);
  const firstLine = body.split(/\r?\n/, 1)[0] ?? '';
  const chosen = delimiter === 'auto' ? detectDelimiter(firstLine) : delimiter;
  const records = parseCsvRecords(body, chosen);
  const head = records[0];
  if (!head) throw new ImportError('El archivo está vacío');
  const headers = head.cells.map(normalizeHeader);
  return {
    headers,
    records: records.slice(1).map((record) => {
      const cells = record.cells.map(cleanCell);
      const extra = cells.slice(headers.length).some((c) => c !== '');
      const padded = headers.map((_, i) => cells[i] ?? '');
      return { line: record.line, cells: padded, malformed: extra };
    }),
  };
}

function asCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return cleanCell(value);
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint')
    return String(value);
  return '';
}

function findObjectArray(data: unknown, depth = 0): unknown[] | null {
  if (Array.isArray(data)) return data as unknown[];
  if (depth < 2 && data !== null && typeof data === 'object') {
    for (const value of Object.values(data as Record<string, unknown>)) {
      const found = findObjectArray(value, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function jsonTable(text: string): Table {
  let data: unknown;
  try {
    data = JSON.parse(stripBom(text));
  } catch {
    // El mensaje de JSON.parse cita un pedazo del texto, así que no se reenvía
    throw new ImportError('El JSON no es válido');
  }
  const items = findObjectArray(data);
  if (!items) throw new ImportError('El JSON no trae una lista de registros');
  const headers: string[] = [];
  const objects = items.map((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return null;
    const mapped = new Map<string, string>();
    for (const [key, value] of Object.entries(item)) {
      const header = normalizeHeader(key);
      if (!headers.includes(header)) headers.push(header);
      if (!mapped.has(header)) mapped.set(header, asCell(value));
    }
    return mapped;
  });
  return {
    headers,
    records: objects.map((object, index) => ({
      line: index + 1,
      cells: headers.map((header) => object?.get(header) ?? ''),
      malformed: object === null,
    })),
  };
}

export type FileKind = 'csv' | 'json';

export function detectKind(fileName: string, text: string): FileKind {
  if (/\.json$/i.test(fileName)) return 'json';
  if (/\.(csv|tsv|txt)$/i.test(fileName)) return 'csv';
  return /^\s*[[{]/.test(stripBom(text)) ? 'json' : 'csv';
}

export function readTable(
  text: string,
  fileName: string,
  delimiter: ColumnMap['delimiter'] = 'auto',
): Table {
  return detectKind(fileName, text) === 'json' ? jsonTable(text) : csvTable(text, delimiter);
}

/** Posición de la primera columna que coincide con alguno de los nombres. Los nombres se prueban en orden */
function columnIndex(headers: string[], aliases: readonly string[] | undefined): number {
  if (!aliases) return -1;
  for (const alias of aliases) {
    const index = headers.indexOf(normalizeHeader(alias));
    if (index >= 0) return index;
  }
  return -1;
}

/** Encabezados tal cual, para el archivo de detalle. Nunca van a pantalla, pueden ser un renglón de datos */
export function describeHeaders(table: Table): string {
  return table.headers.map((h) => `"${h}"`).join(', ');
}

export function extractStudents(table: Table, map: ColumnMap): StudentRow[] {
  const col = {
    id: columnIndex(table.headers, map.students.legacyId),
    email: columnIndex(table.headers, map.students.email),
    name: columnIndex(table.headers, map.students.name),
    first: columnIndex(table.headers, map.students.firstName),
    last: columnIndex(table.headers, map.students.lastName),
  };
  if (col.email < 0) {
    throw new ImportError(
      `En el archivo de alumnos se leyeron ${table.headers.length} columnas y falta el campo de correo (students.email). Revisa el mapeo de columnas. El detalle quedó en la carpeta de salida`,
      `Encabezados leídos ${describeHeaders(table)}`,
    );
  }
  return table.records.map((record) => {
    const at = (index: number): string => (index >= 0 ? (record.cells[index] ?? '') : '');
    const joined = `${at(col.first)} ${at(col.last)}`.trim();
    return {
      line: record.line,
      legacyId: at(col.id),
      name: at(col.name) || joined,
      email: at(col.email),
      malformed: record.malformed,
    };
  });
}

export function extractEnrolments(table: Table, map: ColumnMap): EnrolmentRow[] {
  const col = {
    studentId: columnIndex(table.headers, map.enrolments.studentId),
    studentEmail: columnIndex(table.headers, map.enrolments.studentEmail),
    courseId: columnIndex(table.headers, map.enrolments.courseId),
    courseTitle: columnIndex(table.headers, map.enrolments.courseTitle),
    date: columnIndex(table.headers, map.enrolments.date),
  };
  if (col.studentId < 0 && col.studentEmail < 0) {
    throw new ImportError(
      `En el archivo de inscripciones se leyeron ${table.headers.length} columnas y falta el campo del alumno (enrolments.studentId o enrolments.studentEmail). Revisa el mapeo de columnas. El detalle quedó en la carpeta de salida`,
      `Encabezados leídos ${describeHeaders(table)}`,
    );
  }
  if (col.courseId < 0 && col.courseTitle < 0) {
    throw new ImportError(
      `En el archivo de inscripciones se leyeron ${table.headers.length} columnas y falta el campo del curso (enrolments.courseId o enrolments.courseTitle). Revisa el mapeo de columnas. El detalle quedó en la carpeta de salida`,
      `Encabezados leídos ${describeHeaders(table)}`,
    );
  }
  return table.records.map((record) => {
    const at = (index: number): string => (index >= 0 ? (record.cells[index] ?? '') : '');
    return {
      line: record.line,
      studentId: at(col.studentId),
      studentEmail: at(col.studentEmail),
      courseId: at(col.courseId),
      courseTitle: at(col.courseTitle),
      date: at(col.date),
      malformed: record.malformed,
    };
  });
}
