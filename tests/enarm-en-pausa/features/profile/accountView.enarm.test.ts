// Prueba del ENARM apartada de src/features/profile/accountView.test.ts (D-152)
import { describe, expect, it } from 'vitest';
import { EMPTY_DETAILS } from '@/data/usecases/account';
import { t } from '@/i18n/es-MX';
import { accountRows, specialtyName } from '@/features/profile/accountView';

describe('datos de Perfil del ENARM', () => {
  it('cada dato sale con su texto y lo que falta queda sin dato', () => {
    const rows = accountRows({
      ...EMPTY_DETAILS,
      sex: 'male',
      state: 'CDMX',
      attempt: 5,
      targetSpecialty: 'anesthesiology',
    });
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      [t.accounts.identity.fullName, null],
      [t.accounts.identity.university, null],
      [t.account.sex, t.account.sexes.male],
      [t.account.birthYear, null],
      [t.account.state, 'Ciudad de México'],
      [t.account.situation, null],
      [t.account.attempt, t.account.attempts(5)],
      [t.account.targetSpecialty, 'Anestesiología'],
    ]);
    // En Perfil la especialidad va aparte, a la vista, y no se repite entre las filas (B9)
    expect(
      accountRows({ ...EMPTY_DETAILS, targetSpecialty: 'anesthesiology' }, { withSpecialty: false })
        .map((row) => row.label)
        .includes(t.account.targetSpecialty),
    ).toBe(false);
    expect(specialtyName({ targetSpecialty: 'anesthesiology' })).toBe('Anestesiología');
    expect(specialtyName({ targetSpecialty: null })).toBeNull();
  });
});
