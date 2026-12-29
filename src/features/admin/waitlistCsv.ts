// El CSV del registro anticipado. Se arma en el navegador con lo que devuelve admin_list_waitlist. La marca de orden de
// bytes para Excel la pone downloadTextFile al bajarlo, así que aquí no va. Cada celda pasa por csvCell, que va entre
// comillas y le pone un apóstrofo a lo que empieza con = + - @, tabulador o retorno, porque el nombre y el texto de
// Otro los escribe cada persona y una hoja de cálculo no debe leerlos como fórmula. Sin React
import type { WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { csvCell } from './csvCell';

const text = waitlistLaneText;

/** La encuesta de exalumnos de la que llegó, o vacío */
function originText(entry: WaitlistEntry): string {
  return entry.origin ? text.admin.origins[entry.origin] : '';
}

/** El día del registro en la hora del centro de México, como 2026-12-28. En hora universal, lo de la noche salía al otro día */
function dayInMexico(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function buildWaitlistCsv(entries: readonly WaitlistEntry[]): string {
  const lines: (readonly (string | number | null)[])[] = [
    text.admin.csvHeaders,
    ...entries.map((entry) => [
      dayInMexico(entry.createdAt),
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
