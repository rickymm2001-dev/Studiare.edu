// El CSV del registro anticipado. Se arma en el navegador con lo que devuelve admin_list_waitlist. La marca de orden de
// bytes para Excel la pone downloadTextFile al bajarlo, así que aquí no va. Cada celda pasa por csvCell, que va entre
// comillas y le pone un apóstrofo a lo que empieza con = + - @, tabulador o retorno, porque el nombre y el texto de
// Otro los escribe cada persona y una hoja de cálculo no debe leerlos como fórmula. Sin React
import { surveyOrigin } from '@/data/waitlist/surveyOrigin';
import type { WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { csvCell } from './csvCell';

const text = waitlistLaneText;

/** La encuesta de exalumnos de la que llegó, o vacío */
function originText(entry: WaitlistEntry): string {
  const origin = surveyOrigin(entry.interest, entry.interestOther);
  return origin ? text.admin.origins[origin] : '';
}

export function buildWaitlistCsv(entries: readonly WaitlistEntry[]): string {
  const lines: (readonly (string | number | null)[])[] = [
    text.admin.csvHeaders,
    ...entries.map((entry) => [
      entry.createdAt.slice(0, 10),
      entry.slug,
      entry.name,
      entry.email,
      text.interests[entry.interest],
      entry.interestOther,
      entry.stage === null ? '' : text.stages[entry.stage],
      entry.semester,
      entry.university,
      entry.specialty === null ? '' : text.specialties[entry.specialty],
      entry.specialtyOther,
      entry.referralCode,
      entry.discountPct,
      entry.discountDays,
      originText(entry),
    ]),
  ];
  return `${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
