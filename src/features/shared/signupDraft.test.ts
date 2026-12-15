// Cómo nos conociste antes de guardarlo (B9, respuesta 22) y los permisos que se piden en cada audiencia
import { describe, expect, it } from 'vitest';
import { AUDIENCE } from '@/config/audience';
import { ConsentPurposeSchema } from '@/data/schemas/common';
import { CONSENT_PURPOSES, consentPurposes, heardFromOf } from './signupDraft';

describe('los permisos que se piden', () => {
  it('en el ENARM son todos los que guarda la app', () => {
    expect([...consentPurposes('enarm')].sort()).toEqual([...ConsentPurposeSchema.options].sort());
  });

  it('en pregrado no se pide permiso para Party ni para el tutor con IA, que aquí no existen', () => {
    expect(consentPurposes('pregrado')).toEqual(['anonymized_improvement', 'product_analytics']);
  });

  it('las pantallas usan los de la audiencia de la construcción', () => {
    expect(CONSENT_PURPOSES).toEqual(consentPurposes(AUDIENCE));
  });
});

describe('la respuesta de cómo nos conociste', () => {
  it('sin canal ni código no contestó, y con canal guarda el código limpio', () => {
    expect(heardFromOf({ channel: '', code: '' })).toBeNull();
    expect(heardFromOf({ channel: '', code: '   ' })).toBeNull();
    expect(heardFromOf({ channel: 'instagram', code: '' })).toEqual({
      channel: 'instagram',
      influencerCode: null,
    });
    expect(heardFromOf({ channel: 'influencer', code: ' ana_2026 ' })).toEqual({
      channel: 'influencer',
      influencerCode: 'ANA_2026',
    });
  });

  it('un código sin canal no se pierde y cuenta como de un influencer', () => {
    expect(heardFromOf({ channel: '', code: 'ana_2026' })).toEqual({
      channel: 'influencer',
      influencerCode: 'ANA_2026',
    });
  });

  it('un código con una forma que la base no acepta no se guarda, con o sin canal', () => {
    expect(heardFromOf({ channel: '', code: 'ana 2026' })).toBe('invalid');
    expect(heardFromOf({ channel: 'tiktok', code: 'x' })).toBe('invalid');
  });
});
