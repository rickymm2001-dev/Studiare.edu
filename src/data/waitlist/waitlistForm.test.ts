import { describe, expect, it } from 'vitest';
import {
  cleanName,
  cleanWaitlistEmail,
  firstInvalidField,
  isWaitlistEmail,
  validateWaitlist,
  type WaitlistValues,
} from './waitlistForm';

const valid: WaitlistValues = {
  name: 'Ana Pérez',
  email: 'ana@ejemplo.mx',
  interest: 'thesis',
  interestOther: '',
  consent: true,
};

describe('validateWaitlist', () => {
  it('un formulario completo no tiene errores', () => {
    expect(validateWaitlist(valid)).toEqual({});
  });

  it('pide nombre, correo, interés y consentimiento', () => {
    expect(
      validateWaitlist({ name: '  ', email: '', interest: '', interestOther: '', consent: false }),
    ).toEqual({
      name: 'name_required',
      email: 'email_required',
      interest: 'interest_required',
      consent: 'consent_required',
    });
  });

  it('el nombre y el texto de Otro tienen tope, el de Otro solo con ese interés', () => {
    expect(validateWaitlist({ ...valid, name: 'n'.repeat(121) }).name).toBe('name_long');
    expect(validateWaitlist({ ...valid, name: 'n'.repeat(120) }).name).toBeUndefined();
    const long = 'x'.repeat(201);
    expect(validateWaitlist({ ...valid, interestOther: long })).toEqual({});
    expect(
      validateWaitlist({ ...valid, interest: 'other', interestOther: long }).interestOther,
    ).toBe('other_long');
  });

  it('universidad y especialidad son opcionales y tienen tope', () => {
    expect(validateWaitlist({ ...valid, university: '', specialty: '' })).toEqual({});
    expect(validateWaitlist({ ...valid, university: 'u'.repeat(121) })).toEqual({
      university: 'university_long',
    });
    expect(
      validateWaitlist({ ...valid, specialty: 'other', specialtyOther: 'e'.repeat(81) }),
    ).toEqual({ specialtyOther: 'specialty_other_long' });
    expect(
      validateWaitlist({ ...valid, specialty: 'pediatrics', specialtyOther: 'e'.repeat(81) }),
    ).toEqual({});
  });

  it('revisa la forma del correo con las reglas de la base', () => {
    for (const bad of [
      'sin-arroba',
      'dos@@x.mx',
      'con espacio@x.mx',
      'sin-punto@x',
      `${'a'.repeat(250)}@x.mx`,
    ]) {
      expect(isWaitlistEmail(bad), bad).toBe(false);
      expect(validateWaitlist({ ...valid, email: bad }).email, bad).toBe('email_invalid');
    }
    expect(isWaitlistEmail('  ANA@Ejemplo.MX ')).toBe(true);
  });

  it('el primer error va en el orden de la pantalla', () => {
    expect(firstInvalidField({ consent: 'consent_required', email: 'email_invalid' })).toBe(
      'email',
    );
    expect(firstInvalidField({})).toBeNull();
  });

  it('limpia nombre y correo como la base', () => {
    expect(cleanName('  Ana   María  ')).toBe('Ana María');
    expect(cleanWaitlistEmail('  ANA@Ejemplo.MX ')).toBe('ana@ejemplo.mx');
  });
});
