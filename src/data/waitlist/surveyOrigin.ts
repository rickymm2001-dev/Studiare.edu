// De qué encuesta de exalumnos viene un registro anticipado, «Encuesta de Paco» desde /resena y «Encuesta de Noé» desde
// /resena/noe. Desde 20270212000001_alumni_research_form.sql la base guarda la marca en course_waitlist.source, que solo
// escribe submit_alumni_review, y Administración la lee con admin_waitlist_origins. Antes de esa migración la marca iba
// como nota de «Otro» en el interés (20270211000001), y los de antes de esa decían «Encuesta de exalumnos» y venían de la
// de Paco, la única que había. La nota solo se lee mientras la base no tenga la marca. Sin React
import type { WaitlistInterest } from './waitlist';

/** La nota que escribía la base antes de 20270212000001 */
export const SURVEY_ORIGIN_NOTES = { paco: 'Encuesta de Paco', noe: 'Encuesta de Noé' } as const;
export type SurveyOrigin = keyof typeof SURVEY_ORIGIN_NOTES;

/** La marca de course_waitlist.source. Si cambia aquí, cambia también en submit_alumni_review y en su check */
export const SURVEY_ORIGIN_SOURCES: Readonly<Record<string, SurveyOrigin>> = {
  survey_paco: 'paco',
  survey_noe: 'noe',
};

const BEFORE_NOE: Readonly<Record<string, SurveyOrigin>> = { 'Encuesta de exalumnos': 'paco' };

/** La nota de antes de 20270212000001 */
export function surveyOrigin(interest: WaitlistInterest, note: string | null): SurveyOrigin | null {
  if (interest !== 'other' || note === null) return null;
  if (note === SURVEY_ORIGIN_NOTES.paco) return 'paco';
  if (note === SURVEY_ORIGIN_NOTES.noe) return 'noe';
  return BEFORE_NOE[note] ?? null;
}

/** La marca de la base manda. Sin ella, la nota de antes */
export function entryOrigin(
  source: string | null | undefined,
  interest: WaitlistInterest,
  note: string | null,
): SurveyOrigin | null {
  return (source ? SURVEY_ORIGIN_SOURCES[source] : undefined) ?? surveyOrigin(interest, note);
}
