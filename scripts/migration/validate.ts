// Validación de alumnos (8.3, paso 3). Correos válidos y únicos una vez normalizados.
// Todo lo que se rechaza lleva su renglón y un motivo estable. Aquí no se imprime nada
import type { StudentRow } from './schema.ts';

export function normalizeEmail(raw: string): string {
  const text = raw.normalize('NFC').trim();
  // "Nombre <correo@dominio>" deja el correo. Si hay varios entre signos, no se adivina y queda como viene
  const angled = [...text.matchAll(/<([^<>\s]+@[^<>\s]+)>/g)];
  const chosen = angled.length === 1 ? (angled[0]?.[1] ?? text) : text;
  return chosen.replace(/^<|>$/g, '').trim().toLowerCase();
}

const EMAIL = /^[^\s@,;<>()[\]\\"]+@[^\s@,;<>()[\]\\"]+$/;

/** Forma de correo razonable. No promete que exista, eso lo dirá el rebote del correo de migración */
export function isValidEmail(email: string): boolean {
  if (email.length > 254 || !EMAIL.test(email)) return false;
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length === 0 || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (!labels.every((label) => /^[a-z0-9¡-￿](?:[a-z0-9¡-￿-]{0,61}[a-z0-9¡-￿])?$/.test(label)))
    return false;
  return /^[a-z¡-￿]{2,}$/.test(labels[labels.length - 1] ?? '') || domain.includes('xn--');
}

export type StudentRejection =
  | 'renglon_mal_formado'
  | 'id_repetido'
  | 'correo_vacio'
  | 'correo_invalido'
  | 'correo_no_ascii'
  | 'correo_repetido';

export interface AcceptedStudent {
  line: number;
  legacyId: string;
  email: string;
  hasName: boolean;
}

export interface RejectedStudent {
  line: number;
  reason: StudentRejection;
  legacyId: string;
}

export interface StudentsResult {
  read: number;
  accepted: AcceptedStudent[];
  rejected: RejectedStudent[];
  /** Identificador viejo a correo de la cuenta. Incluye los repetidos, que apuntan a la cuenta que sí entró */
  emailByLegacyId: Map<string, string>;
  /** Identificadores viejos de alumnos rechazados por sí mismos, con el motivo */
  rejectedLegacyIds: Map<string, StudentRejection>;
  /** Correos normalizados de renglones rechazados que tenían forma de correo */
  rejectedEmails: Set<string>;
  withoutName: number;
}

export function validateStudents(rows: readonly StudentRow[]): StudentsResult {
  const accepted: AcceptedStudent[] = [];
  const rejected: RejectedStudent[] = [];
  const emailByLegacyId = new Map<string, string>();
  const rejectedLegacyIds = new Map<string, StudentRejection>();
  const rejectedEmails = new Set<string>();
  const seenEmails = new Set<string>();
  const seenIds = new Set<string>();
  let withoutName = 0;

  for (const row of rows) {
    const reject = (reason: StudentRejection): void => {
      rejected.push({ line: row.line, reason, legacyId: row.legacyId });
      if (row.legacyId !== '' && reason !== 'id_repetido' && reason !== 'correo_repetido')
        rejectedLegacyIds.set(row.legacyId, reason);
    };
    if (row.malformed) {
      reject('renglon_mal_formado');
      continue;
    }
    if (row.legacyId !== '' && seenIds.has(row.legacyId)) {
      reject('id_repetido');
      continue;
    }
    if (row.legacyId !== '') seenIds.add(row.legacyId);
    const email = normalizeEmail(row.email);
    if (email === '') {
      reject('correo_vacio');
      continue;
    }
    if (!isValidEmail(email)) {
      reject('correo_invalido');
      continue;
    }
    if (/[^ -~]/.test(email)) {
      // Válido en forma, pero el correo de migración y los proveedores lo manejan mal. Se corrige en el archivo
      reject('correo_no_ascii');
      continue;
    }
    if (seenEmails.has(email)) {
      // Misma persona con otro identificador. Sus inscripciones se juntan en la cuenta que ya entró
      reject('correo_repetido');
      if (row.legacyId !== '') emailByLegacyId.set(row.legacyId, email);
      continue;
    }
    seenEmails.add(email);
    if (row.name === '') withoutName += 1;
    accepted.push({ line: row.line, legacyId: row.legacyId, email, hasName: row.name !== '' });
    if (row.legacyId !== '') emailByLegacyId.set(row.legacyId, email);
  }
  // Un correo con forma válida pero rechazado por otra razón (por ejemplo id repetido) no es una cuenta
  for (const row of rows) {
    const email = normalizeEmail(row.email);
    if (email !== '' && isValidEmail(email) && !seenEmails.has(email)) rejectedEmails.add(email);
  }
  return {
    read: rows.length,
    accepted,
    rejected,
    emailByLegacyId,
    rejectedLegacyIds,
    rejectedEmails,
    withoutName,
  };
}
