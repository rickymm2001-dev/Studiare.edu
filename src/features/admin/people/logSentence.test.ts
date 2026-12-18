import { describe, expect, it } from 'vitest';
import type { PersonLogEntry } from '@/data/admin/people/peopleApi';
import { describeLogEntry, logDate } from './logSentence';

const entry = (patch: Partial<PersonLogEntry>): PersonLogEntry => ({
  at: '2026-12-10T20:30:00Z',
  source: 'role',
  action: 'role_changed',
  actorAlias: 'Ricardo',
  detail: {},
  note: null,
  ...patch,
});

describe('describeLogEntry', () => {
  it('una sanción dice qué se hizo y lleva el motivo que viaja en el detalle', () => {
    expect(
      describeLogEntry(
        entry({
          source: 'course',
          action: 'user_suspended',
          detail: { reason: 'Subió las clases a un grupo' },
        }),
      ),
    ).toEqual({ sentence: 'Ricardo suspendió esta cuenta', reason: 'Subió las clases a un grupo' });
    expect(
      describeLogEntry(entry({ source: 'course', action: 'user_unsuspended', detail: {} })),
    ).toEqual({ sentence: 'Ricardo levantó la suspensión de esta cuenta', reason: null });
    expect(
      describeLogEntry(
        entry({
          source: 'course',
          action: 'access_revoked_sanction',
          detail: { reason: 'Grabó la pantalla', order: 'un-id', refunded: false },
        }),
      ),
    ).toEqual({
      sentence: 'Ricardo quitó por sanción un acceso comprado, sin devolución',
      reason: 'Grabó la pantalla',
    });
  });

  it('sacar a alguien de un grupo de estudio lo dice con la nota de quien lo hizo', () => {
    expect(
      describeLogEntry(
        entry({
          source: 'course',
          action: 'study_group_member_removed',
          detail: { subject: 'un-id', archived: false, note: 'Molestaba a sus compañeros' },
        }),
      ),
    ).toEqual({
      sentence: 'Ricardo sacó a esta cuenta de un grupo de estudio',
      reason: 'Molestaba a sus compañeros',
    });
  });

  it('dice quién cambió el rol y de cuál a cuál', () => {
    expect(
      describeLogEntry(entry({ detail: { old_role: 'student', new_role: 'instructor' } })),
    ).toEqual({ sentence: 'Ricardo cambió el rol de Alumno a Instructor', reason: null });
  });

  it('un cambio directo en la base sin quien lo hizo lo dice sin inventar a nadie', () => {
    expect(
      describeLogEntry(
        entry({
          actorAlias: null,
          detail: { old_role: 'student', new_role: 'admin', origin: 'direct' },
        }),
      ).sentence,
    ).toBe('Alguien con acceso directo a la base cambió el rol de Alumno a Administrador');
    expect(
      describeLogEntry(
        entry({
          actorAlias: null,
          detail: { old_role: 'student', new_role: 'admin', origin: 'official' },
        }),
      ).sentence,
    ).toBe('Alguien del equipo cambió el rol de Alumno a Administrador');
  });

  it('sin rol anterior dice que le puso el rol', () => {
    expect(
      describeLogEntry(entry({ detail: { old_role: null, new_role: 'admin' } })).sentence,
    ).toBe('Ricardo le puso el rol Administrador');
  });

  it('el alta de promotor lleva las tasas y el motivo aparte', () => {
    const line = describeLogEntry(
      entry({
        source: 'promoter',
        action: 'add',
        actorAlias: 'Paco',
        detail: { direct_pct: '20.00', second_pct: 10 },
        note: 'por su canal',
      }),
    );
    expect(line.sentence).toBe(
      'Paco dio de alta a esta cuenta como promotor, 20 % directo y 10 % segundo nivel',
    );
    expect(line.reason).toBe('por su canal');
  });

  it('cambio de tasas y baja', () => {
    expect(
      describeLogEntry(
        entry({ source: 'promoter', action: 'update', detail: { direct_pct: 15, second_pct: 5 } }),
      ).sentence,
    ).toBe('Ricardo cambió sus tasas de promotor, 15 % directo y 5 % segundo nivel');
    expect(describeLogEntry(entry({ source: 'promoter', action: 'revoke' })).sentence).toBe(
      'Ricardo dio de baja a esta cuenta como promotor',
    );
  });

  it('las acciones de cursos y el actor desconocido', () => {
    expect(
      describeLogEntry(
        entry({
          source: 'course',
          action: 'access_granted',
          actorAlias: null,
          detail: { scope: 'tools' },
        }),
      ).sentence,
    ).toBe('Alguien del equipo dio acceso a las herramientas de estudio');
    expect(
      describeLogEntry(
        entry({
          source: 'course',
          action: 'subject_instructor_set',
          detail: { subject_title: 'Fisiología' },
        }),
      ).sentence,
    ).toBe('Ricardo asignó el curso Fisiología');
    expect(
      describeLogEntry(
        entry({ source: 'course', action: 'access_revoked', detail: { reason: 'duplicado' } }),
      ),
    ).toEqual({ sentence: 'Ricardo quitó un acceso', reason: 'duplicado' });
    expect(describeLogEntry(entry({ source: 'course', action: 'algo_nuevo' })).sentence).toBe(
      'Ricardo hizo un cambio en sus cursos',
    );
  });

  it.each([
    ['commission_payout_recorded', 'Ricardo registró un pago de comisiones'],
    ['booking_url_set', 'Ricardo cambió la liga de asesorías'],
    ['review_hidden', 'Ricardo ocultó una reseña'],
    ['review_shown', 'Ricardo volvió a mostrar una reseña'],
    ['instructor_panel_write', 'Ricardo editó contenido de un curso'],
    ['instructor_profile_saved', 'Ricardo editó su semblanza'],
    ['instructor_photo_saved', 'Ricardo cambió su foto'],
    ['instructor_profile_published', 'Ricardo publicó su página de instructor'],
  ])('%s tiene su propia frase', (action, sentence) => {
    expect(describeLogEntry(entry({ source: 'course', action })).sentence).toBe(sentence);
  });

  it('lo que se hace con una parte de la ficha dice cuál', () => {
    const said = (action: string, part?: string) =>
      describeLogEntry(entry({ source: 'course', action, detail: part ? { part } : {} })).sentence;
    expect(said('instructor_part_approved', 'bio')).toBe('Ricardo autorizó su semblanza');
    expect(said('instructor_part_hidden', 'photo')).toBe('Ricardo ocultó su foto');
    expect(said('instructor_part_requested', 'photo')).toBe('Ricardo le pidió cambiar su foto');
    expect(said('instructor_part_requested')).toBe('Ricardo le pidió cambiar su ficha');
  });

  it('la fecha sale en español', () => {
    expect(logDate('2026-12-10T20:30:00Z')).toMatch(/dic/i);
    expect(logDate('no es fecha')).toBe('');
  });
});
