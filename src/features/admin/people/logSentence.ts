// La frase de un renglón de la bitácora de una persona, en palabras llanas. Nunca muestra códigos, ids ni correos. Del
// detalle solo lee los campos que conoce, y lo que no conoce lo dice en general
import type { PersonLogEntry } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';

const log = peopleLaneText.log;

const rate = (value: unknown): number | null => {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

const SANCTION_ACTIONS: ReadonlySet<string> = new Set([
  'user_suspended',
  'user_unsuspended',
  'access_revoked_sanction',
]);

export interface LogSentence {
  sentence: string;
  /** El motivo que escribió quien hizo el cambio, sin comillas */
  reason: string | null;
}

export function describeLogEntry(entry: PersonLogEntry): LogSentence {
  const direct = entry.source === 'role' && entry.detail.origin === 'direct';
  const who = entry.actorAlias ?? (direct ? log.directChange : log.someone);
  const { detail } = entry;
  const note = entry.note !== null && entry.note.trim() !== '' ? entry.note : null;
  if (entry.source === 'role') {
    const next = text(detail.new_role);
    const previous = text(detail.old_role);
    if (next === null) return { sentence: log.otherCourse(who), reason: note };
    return {
      sentence:
        previous === null
          ? log.roleSet(who, peopleLaneText.roleName(next))
          : log.roleChanged(who, peopleLaneText.roleName(previous), peopleLaneText.roleName(next)),
      reason: note,
    };
  }
  if (entry.source === 'promoter') {
    const direct = rate(detail.direct_pct);
    const second = rate(detail.second_pct);
    if (entry.action === 'add')
      return { sentence: log.promoterAdd(who, direct, second), reason: note };
    if (entry.action === 'update') {
      return { sentence: log.promoterUpdate(who, direct, second), reason: note };
    }
    if (entry.action === 'revoke') return { sentence: log.promoterRevoke(who), reason: note };
    return { sentence: log.otherPromoter(who), reason: note };
  }
  if (entry.action === 'access_granted') {
    const scope = text(detail.scope);
    return {
      sentence: log.accessGranted(
        who,
        (scope === null ? undefined : log.scopes[scope]) ?? 'un curso',
      ),
      reason: note,
    };
  }
  if (entry.action === 'access_revoked') {
    return { sentence: log.accessRevoked(who), reason: text(detail.reason) ?? note };
  }
  // El motivo de una sanción viaja en el detalle, como el de quitar un acceso
  if (SANCTION_ACTIONS.has(entry.action)) {
    return {
      sentence: (log.course[entry.action] ?? log.otherCourse)(who),
      reason: text(detail.reason) ?? note,
    };
  }
  // Sacar a alguien de un grupo de estudio pide una nota, que viaja en el detalle
  if (entry.action === 'study_group_member_removed') {
    return {
      sentence: (log.course[entry.action] ?? log.otherCourse)(who),
      reason: text(detail.note) ?? note,
    };
  }
  if (entry.action === 'subject_instructor_set') {
    return { sentence: log.subjectAssigned(who, text(detail.subject_title)), reason: note };
  }
  if (entry.action === 'commission_payout_recorded')
    return { sentence: log.payout(who), reason: note };
  if (entry.action === 'booking_url_set') return { sentence: log.bookingUrl(who), reason: note };
  if (entry.action === 'review_hidden') return { sentence: log.reviewHidden(who), reason: note };
  if (entry.action === 'review_shown') return { sentence: log.reviewShown(who), reason: note };
  if (entry.action === 'instructor_panel_write')
    return { sentence: log.panelWrite(who), reason: note };
  const onPart = log.part[entry.action];
  if (onPart) {
    const part = text(detail.part);
    return {
      sentence: onPart(who, (part === null ? undefined : log.parts[part]) ?? log.anyPart),
      reason: note,
    };
  }
  return { sentence: (log.course[entry.action] ?? log.otherCourse)(who), reason: note };
}

/** La fecha y la hora en español de México, por ejemplo 10 dic 2026, 14:30 */
export function logDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
