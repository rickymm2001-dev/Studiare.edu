// Lo que hace Fechas de mis alumnos con su lista ya leída. Junta por día, tipo y curso, separa lo próximo de lo que ya
// pasó y distingue a dos alumnos con el mismo nombre. Funciones puras, sin React
import type { StudentDateRow } from '@/data/instructor/instructorApi';
import type { StudentDateKind } from '@/data/schemas/studentDates';

export interface StudentDateEntry {
  /** El nombre como se muestra. Si se repite en el mismo grupo lleva un número */
  label: string;
  note: string;
}

export interface StudentDateGroup {
  key: string;
  day: string;
  kind: StudentDateKind;
  subjectTitle: string;
  entries: StudentDateEntry[];
}

export interface StudentDateAgenda {
  /** De hoy en adelante, del más cercano al más lejano */
  upcoming: StudentDateGroup[];
  /** Lo que ya pasó, de lo más reciente a lo más viejo */
  past: StudentDateGroup[];
}

const KIND_ORDER: Record<StudentDateKind, number> = {
  partial: 0,
  ordinary: 1,
  extraordinary: 2,
  other: 3,
};

/** El día de hoy en la hora de la plataforma, la misma con la que la base decide qué ya pasó */
export const platformToday = (now: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

function labelEntries(
  rows: readonly StudentDateRow[],
  sameName: (name: string, place: number) => string,
): StudentDateEntry[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.name, (totals.get(row.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const place = (seen.get(row.name) ?? 0) + 1;
    seen.set(row.name, place);
    return {
      label: (totals.get(row.name) ?? 0) > 1 ? sameName(row.name, place) : row.name,
      note: row.note,
    };
  });
}

export function groupStudentDates(
  rows: readonly StudentDateRow[],
  today: string,
  sameName: (name: string, place: number) => string,
): StudentDateAgenda {
  const byKey = new Map<string, StudentDateRow[]>();
  for (const row of rows) {
    const key = `${row.day}|${row.kind}|${row.subjectId}`;
    const group = byKey.get(key);
    if (group) group.push(row);
    else byKey.set(key, [row]);
  }
  const groups: StudentDateGroup[] = [];
  for (const [key, members] of byKey) {
    const first = members[0];
    if (!first) continue;
    groups.push({
      key,
      day: first.day,
      kind: first.kind,
      subjectTitle: first.subjectTitle,
      entries: labelEntries(members, sameName),
    });
  }
  const sameDay = (a: StudentDateGroup, b: StudentDateGroup) =>
    a.subjectTitle.localeCompare(b.subjectTitle, 'es-MX') ||
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return {
    upcoming: groups
      .filter((group) => group.day >= today)
      .sort((a, b) => a.day.localeCompare(b.day) || sameDay(a, b)),
    past: groups
      .filter((group) => group.day < today)
      .sort((a, b) => b.day.localeCompare(a.day) || sameDay(a, b)),
  };
}
