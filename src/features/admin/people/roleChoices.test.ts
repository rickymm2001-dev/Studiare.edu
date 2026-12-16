import { describe, expect, it } from 'vitest';
import { roleChoices, roleRoute } from './roleChoices';

const allowed = (input: Parameters<typeof roleChoices>[0]) =>
  Object.fromEntries(roleChoices(input).choices.map((c) => [c.value, c.allowed]));

describe('roleChoices', () => {
  it('un admin ofrece Alumno e Instructor, pero no Administrador, con la razón', () => {
    const result = roleChoices({
      caller: 'admin',
      target: 'student',
      isSelf: false,
      subjectCount: 0,
    });
    expect(allowed({ caller: 'admin', target: 'student', isSelf: false, subjectCount: 0 })).toEqual(
      {
        student: true,
        instructor: true,
        admin: false,
      },
    );
    expect(result.choices.find((c) => c.value === 'admin')?.reason).toBe(
      'Solo el dueño puede nombrar o quitar administradores.',
    );
  });

  it('el dueño ofrece los tres', () => {
    expect(allowed({ caller: 'owner', target: 'student', isSelf: false, subjectCount: 0 })).toEqual(
      {
        student: true,
        instructor: true,
        admin: true,
      },
    );
  });

  it('uno mismo no cambia su rol y se dice por qué', () => {
    const result = roleChoices({ caller: 'owner', target: 'admin', isSelf: true, subjectCount: 0 });
    expect(result.choices.filter((c) => c.allowed).map((c) => c.value)).toEqual(['admin']);
    expect(result.choices.find((c) => c.value === 'student')?.reason).toBe(
      'No puedes cambiar tu propio rol.',
    );
  });

  it('un instructor con cursos no queda como alumno hasta reasignarlos, pero sí puede ser administrador', () => {
    const result = roleChoices({
      caller: 'owner',
      target: 'instructor',
      isSelf: false,
      subjectCount: 2,
    });
    expect(result.choices.filter((c) => c.allowed).map((c) => c.value)).toEqual([
      'instructor',
      'admin',
    ]);
    expect(result.choices.find((c) => c.value === 'student')?.reason).toContain('2 cursos');
  });

  it('un administrador que da cursos tampoco queda como alumno hasta reasignarlos', () => {
    const result = roleChoices({
      caller: 'owner',
      target: 'admin',
      isSelf: false,
      subjectCount: 1,
    });
    expect(result.choices.filter((c) => c.allowed).map((c) => c.value)).toEqual(['admin']);
    expect(result.choices.find((c) => c.value === 'student')?.reason).toContain('su curso');
  });

  it('de admin a instructor no se ofrece, porque ya puede dar cursos sin cambiar de rol', () => {
    const result = roleChoices({
      caller: 'owner',
      target: 'admin',
      isSelf: false,
      subjectCount: 0,
    });
    const instructor = result.choices.find((c) => c.value === 'instructor');
    expect(instructor?.allowed).toBe(false);
    expect(instructor?.reason).toContain('ya puede dar cursos sin cambiar de rol');
    expect(result.choices.find((c) => c.value === 'student')?.allowed).toBe(true);
  });

  it('el dueño y el médico no se cambian desde aquí', () => {
    expect(
      roleChoices({ caller: 'owner', target: 'owner', isSelf: false, subjectCount: 0 }).note,
    ).toMatch(/dueño/);
    expect(
      roleChoices({
        caller: 'owner',
        target: 'physician',
        isSelf: false,
        subjectCount: 0,
      }).choices.every((c) => !c.allowed),
    ).toBe(true);
  });

  it('de alumno a instructor y de vuelta va por la función del instructor, lo demás por set_user_role', () => {
    expect(roleRoute('student', 'instructor')).toBe('instructor');
    expect(roleRoute('instructor', 'student')).toBe('instructor');
    expect(roleRoute('student', 'admin')).toBe('role');
    expect(roleRoute('admin', 'instructor')).toBe('role');
  });
});
