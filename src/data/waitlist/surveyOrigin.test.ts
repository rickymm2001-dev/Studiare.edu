import { describe, expect, it } from 'vitest';
import { entryOrigin, SURVEY_ORIGIN_NOTES, surveyOrigin } from './surveyOrigin';

describe('surveyOrigin', () => {
  it('reconoce la nota de cada encuesta, y la de antes como de Paco', () => {
    expect(surveyOrigin('other', SURVEY_ORIGIN_NOTES.paco)).toBe('paco');
    expect(surveyOrigin('other', SURVEY_ORIGIN_NOTES.noe)).toBe('noe');
    expect(surveyOrigin('other', 'Encuesta de exalumnos')).toBe('paco');
  });

  it('la marca de la base manda sobre la nota, con cualquier interés', () => {
    expect(entryOrigin('survey_noe', 'thesis', null)).toBe('noe');
    expect(entryOrigin('survey_paco', 'other', null)).toBe('paco');
    expect(entryOrigin('survey_noe', 'other', SURVEY_ORIGIN_NOTES.paco)).toBe('noe');
    // Sin marca, la nota de antes de 20270212000001
    expect(entryOrigin(null, 'other', SURVEY_ORIGIN_NOTES.paco)).toBe('paco');
    expect(entryOrigin(undefined, 'thesis', null)).toBeNull();
    expect(entryOrigin('otra_cosa', 'publish', null)).toBeNull();
  });

  it('lo que escribió la persona o un interés de la lista no tiene origen', () => {
    expect(surveyOrigin('other', 'Quiero publicar')).toBeNull();
    expect(surveyOrigin('other', null)).toBeNull();
    expect(surveyOrigin('thesis', SURVEY_ORIGIN_NOTES.noe)).toBeNull();
  });
});
