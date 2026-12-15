// Lo que se lee en Perfil de solo lectura (B3 del plan del cambio, comentario 16)
import { describe, expect, it } from 'vitest';
import { ENARM_EXAM } from '@/config/exam';
import { EMPTY_DETAILS } from '@/data/usecases/account';
import { t } from '@/i18n/es-MX';
import { accountRows, detailsOf, examDateLabel, sameDetails, specialtyName } from './accountView';

describe('datos de Perfil de solo lectura', () => {
  it('en pregrado las filas son nombre, universidad, sexo, año y estado, sin lo del ENARM', () => {
    const rows = accountRows({
      ...EMPTY_DETAILS,
      sex: 'male',
      state: 'CDMX',
      attempt: 5,
      fullName: 'Persona de Prueba',
    });
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      [t.accounts.identity.fullName, 'Persona de Prueba'],
      [t.accounts.identity.university, null],
      [t.account.sex, t.account.sexes.male],
      [t.account.birthYear, null],
      [t.account.state, 'Ciudad de México'],
    ]);
    expect(specialtyName({ targetSpecialty: 'anesthesiology' })).toBe('Anestesiología');
  });

  it('la fecha del ENARM es la de la plataforma y dice que es provisional mientras lo sea', () => {
    const platform = examDateLabel({ examDate: null });
    expect(platform).toContain(String(Number(ENARM_EXAM.date.slice(0, 4))));
    expect(platform.endsWith('fecha provisional')).toBe(ENARM_EXAM.provisional);
    expect(examDateLabel({ examDate: '2027-09-14' })).toBe('14 de septiembre de 2027');
  });

  it('una cuenta guardada antes de que hubiera nombre y universidad se lee sin ellos', () => {
    const old = {
      userId: '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f',
      email: 'prueba@studiare.test',
      birthYear: null,
      sex: null,
      state: null,
      situation: null,
      attempt: null,
      targetSpecialty: null,
      avatar: { kind: 'initials' as const },
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    expect(sameDetails(detailsOf(old), EMPTY_DETAILS)).toBe(true);
  });

  it('dos juegos de datos iguales, foto incluida, no cuentan como cambio', () => {
    expect(sameDetails(EMPTY_DETAILS, { ...EMPTY_DETAILS })).toBe(true);
    expect(sameDetails(EMPTY_DETAILS, { ...EMPTY_DETAILS, birthYear: 2000 })).toBe(false);
    expect(
      sameDetails(EMPTY_DETAILS, {
        ...EMPTY_DETAILS,
        avatar: { kind: 'photo', dataUrl: 'data:image/jpeg;base64,AAAA' },
      }),
    ).toBe(false);
  });
});
