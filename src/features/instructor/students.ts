// Lo que hace Mis alumnos con su lista ya leída. Distinguir a dos alumnos con el mismo alias, buscar y armar el CSV.
// Funciones puras, sin React. Aquí nunca hay correo, teléfono ni id de cuenta, porque el servidor no los manda
import type { StudentRow } from '@/data/instructor/instructorApi';
import { csvCell } from '@/features/admin/csvCell';

export interface LabeledStudent extends StudentRow {
  /** El alias como se muestra. Si se repite en el mismo curso lleva un número, para no confundir dos renglones */
  label: string;
  /** Único en la lista. Sirve de llave del renglón */
  key: string;
}

/**
 * Le pone a cada renglón el alias que se muestra. Dos alumnos sin alias, o con el mismo, dentro de un curso salen como
 * «Alumno (1)» y «Alumno (2)», en el orden estable en que los manda el servidor. El número no es un dato del alumno
 */
export function labelStudents(
  rows: readonly StudentRow[],
  sameAlias: (alias: string, place: number) => string,
): LabeledStudent[] {
  const groupOf = (row: StudentRow) => `${row.subjectId}\u0000${row.alias}`;
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(groupOf(row), (totals.get(groupOf(row)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return rows.map((row, index) => {
    const group = groupOf(row);
    const place = (seen.get(group) ?? 0) + 1;
    seen.set(group, place);
    return {
      ...row,
      label: (totals.get(group) ?? 0) > 1 ? sameAlias(row.alias, place) : row.alias,
      key: `${row.subjectId}-${String(index)}`,
    };
  });
}

/** Minúsculas y sin acentos, para que buscar «jose» encuentre «José» */
const plain = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Los renglones cuyo alias mostrado contiene lo buscado. Con la búsqueda vacía regresan todos */
export function searchStudents(
  rows: readonly LabeledStudent[],
  query: string,
): readonly LabeledStudent[] {
  const wanted = plain(query);
  return wanted === '' ? rows : rows.filter((row) => plain(row.label).includes(wanted));
}

export interface StudentCsvText {
  columns: { alias: string; subject: string; done: string; total: string; until: string };
  /** La fecha como se ve en la pantalla */
  formatDate: (iso: string) => string;
}

/**
 * El CSV de lo que se ve en la lista, con las mismas columnas. Cada celda pasa por csvCell, porque el alias lo escribe
 * el alumno y una hoja de cálculo no debe leerlo como fórmula. La marca para Excel la pone quien lo descarga
 */
export function studentsCsv(rows: readonly LabeledStudent[], text: StudentCsvText): string {
  const { columns } = text;
  const lines: (readonly (string | number)[])[] = [
    [columns.alias, columns.subject, columns.done, columns.total, columns.until],
    ...rows.map((row) => [
      row.label,
      row.subjectTitle,
      row.lessonsDone,
      row.lessonsTotal,
      text.formatDate(row.accessUntil),
    ]),
  ];
  return `${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
