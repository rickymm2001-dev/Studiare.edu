import { describe, expect, it } from 'vitest';
import { SURVEY_ORIGIN_NOTES, surveyOrigin } from './surveyOrigin';

describe('surveyOrigin', () => {
  it('reconoce la nota de cada encuesta, y la de antes como de Paco', () => {
    expect(surveyOrigin('other', SURVEY_ORIGIN_NOTES.paco)).toBe('paco');
    expect(surveyOrigin('other', SURVEY_ORIGIN_NOTES.noe)).toBe('noe');
    expect(surveyOrigin('other', 'Encuesta de exalumnos')).toBe('paco');
  });

  it('lo que escribió la persona o un interés de la lista no tiene origen', () => {
    expect(surveyOrigin('other', 'Quiero publicar')).toBeNull();
    expect(surveyOrigin('other', null)).toBeNull();
    expect(surveyOrigin('thesis', SURVEY_ORIGIN_NOTES.noe)).toBeNull();
  });
});
