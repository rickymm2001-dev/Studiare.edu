// De qué encuesta de exalumnos viene un registro anticipado. submit_alumni_review (20270211000001_alumni_reviews_noe.sql)
// lo deja como nota de «Otro» en el interés, «Encuesta de Paco» desde /resena y «Encuesta de Noé» desde /resena/noe. Los
// que entraron antes de esa migración dicen «Encuesta de exalumnos» y vienen de la de Paco, la única que había. Sin React
import type { WaitlistInterest } from './waitlist';

/** La nota que escribe la base. Si cambia aquí, cambia también en submit_alumni_review */
export const SURVEY_ORIGIN_NOTES = { paco: 'Encuesta de Paco', noe: 'Encuesta de Noé' } as const;
export type SurveyOrigin = keyof typeof SURVEY_ORIGIN_NOTES;

const BEFORE_NOE: Readonly<Record<string, SurveyOrigin>> = { 'Encuesta de exalumnos': 'paco' };

export function surveyOrigin(interest: WaitlistInterest, note: string | null): SurveyOrigin | null {
  if (interest !== 'other' || note === null) return null;
  if (note === SURVEY_ORIGIN_NOTES.paco) return 'paco';
  if (note === SURVEY_ORIGIN_NOTES.noe) return 'noe';
  return BEFORE_NOE[note] ?? null;
}
