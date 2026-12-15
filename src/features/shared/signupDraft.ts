// Lo que llena el alumno en el registro antes de guardarlo (B9 del plan del cambio). Los permisos
// opcionales, que empiezan apagados (4.27), y la respuesta de cómo nos conoció con su código de
// influencer (respuesta 22). Lo usan Crear cuenta y Completa tu registro.
import { AUDIENCE, type Audience } from '@/config/audience';
import { INFLUENCER_CODE, normalizeInfluencerCode, type HeardFromChannel } from '@/config/signup';
import type { ConsentPurposeSchema } from '@/data/schemas/common';
import type { z } from 'zod';

type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

const ALL_PURPOSES: readonly ConsentPurpose[] = [
  'party',
  'ai_analysis',
  'anonymized_improvement',
  // B15, 1.2. Cuarto permiso, apagado como los demás. El aviso de privacidad ya lo presenta (5.5)
  'product_analytics',
];

/** Los permisos que se piden. Party y el tutor con IA son del ENARM, así que en pregrado no se pregunta por ellos */
export function consentPurposes(audience: Audience = AUDIENCE): readonly ConsentPurpose[] {
  return audience === 'enarm'
    ? ALL_PURPOSES
    : ALL_PURPOSES.filter((purpose) => purpose !== 'party' && purpose !== 'ai_analysis');
}

export const CONSENT_PURPOSES: readonly ConsentPurpose[] = consentPurposes();
export const NO_CONSENTS: Record<ConsentPurpose, boolean> = {
  party: false,
  ai_analysis: false,
  anonymized_improvement: false,
  product_analytics: false,
};

export interface HeardFromDraft {
  channel: HeardFromChannel | '';
  code: string;
}
export const EMPTY_HEARD_FROM: HeardFromDraft = { channel: '', code: '' };

/**
 * La respuesta lista para guardar. null si no contestó, invalid si el código no tiene la forma que
 * acepta la base. Un código sin canal cuenta como de un influencer, para no perderlo
 */
export function heardFromOf(
  draft: HeardFromDraft,
): { channel: HeardFromChannel; influencerCode: string | null } | null | 'invalid' {
  const code = normalizeInfluencerCode(draft.code);
  if (code !== null && !INFLUENCER_CODE.test(code)) return 'invalid';
  if (draft.channel === '') {
    return code === null ? null : { channel: 'influencer', influencerCode: code };
  }
  return { channel: draft.channel, influencerCode: code };
}

/** Un texto corto opcional listo para guardar, sin espacios de más. Vacío es null */
export function lineOrNull(value: string | null | undefined): string | null {
  const line = (value ?? '').replace(/\s+/g, ' ').trim();
  return line === '' ? null : line;
}

interface Identity {
  fullName?: string | null | undefined;
  university?: string | null | undefined;
}

/** Lo mismo que llega, con el nombre completo y la universidad listos para guardar */
export const cleanIdentity = <T extends Identity>(value: T) => ({
  ...value,
  fullName: lineOrNull(value.fullName),
  university: lineOrNull(value.university),
});
