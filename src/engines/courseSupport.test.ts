import { describe, expect, it } from 'vitest';
import {
  clockLabel,
  googleCalendarLink,
  nextSlotLocal,
  coveragePct,
  lessonsToLive,
  normalizeGroupCode,
  pointsToLive,
  supportTier,
  validGroupName,
  whatsappChatLink,
  whatsappShareLink,
} from './courseSupport';

// La misma materia que la prueba de SQL. Bloque 1 con tres clases y bloque 2 con una
const subject = {
  id: 'SA',
  blocks: [
    { id: 'B1', lessons: [{ id: 'L1' }, { id: 'L2' }, { id: 'L3' }] },
    { id: 'B2', lessons: [{ id: 'L4' }] },
  ],
};

describe('porcentaje de la materia', () => {
  it('cuenta como la base', () => {
    expect(coveragePct(subject, [{ scope: 'subject', subjectId: 'SA' }])).toBe(100);
    expect(coveragePct(subject, [{ scope: 'all_courses' }])).toBe(100);
    expect(coveragePct(subject, [{ scope: 'block', blockId: 'B1' }])).toBe(75);
    expect(coveragePct(subject, [{ scope: 'lesson', lessonId: 'L4' }])).toBe(25);
    expect(coveragePct(subject, [])).toBe(0);
    expect(coveragePct(subject, [{ scope: 'subject', subjectId: 'OTRA' }])).toBe(0);
  });

  it('no cuenta dos veces una clase que ya está en su bloque', () => {
    expect(
      coveragePct(subject, [
        { scope: 'block', blockId: 'B1' },
        { scope: 'lesson', lessonId: 'L1' },
      ]),
    ).toBe(75);
  });

  it('redondea hacia abajo y sin clases da cero', () => {
    const three = {
      id: 'S3',
      blocks: [{ id: 'B', lessons: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }],
    };
    expect(coveragePct(three, [{ scope: 'lesson', lessonId: 'a' }])).toBe(33);
    expect(coveragePct({ id: 'S0', blocks: [] }, [{ scope: 'subject', subjectId: 'S0' }])).toBe(0);
  });
});

describe('clases que faltan para la sesión en vivo', () => {
  it('cuenta las clases con la misma regla del porcentaje', () => {
    expect(lessonsToLive(subject, [], 50)).toBe(2);
    expect(lessonsToLive(subject, [{ scope: 'lesson', lessonId: 'L4' }], 50)).toBe(1);
    expect(lessonsToLive(subject, [{ scope: 'block', blockId: 'B1' }], 50)).toBe(0);
    const three = {
      id: 'S3',
      blocks: [{ id: 'B', lessons: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }],
    };
    // Con una de tres va en 33 %. Con dos llega a 66 %
    expect(lessonsToLive(three, [{ scope: 'lesson', lessonId: 'a' }], 50)).toBe(1);
    expect(lessonsToLive({ id: 'S0', blocks: [] }, [], 50)).toBe(0);
  });
});

describe('nivel de seguimiento', () => {
  it('nada, WhatsApp o grupo con Meet', () => {
    expect(supportTier(0, 50)).toBe('none');
    expect(supportTier(25, 50)).toBe('whatsapp');
    expect(supportTier(49, 50)).toBe('whatsapp');
    expect(supportTier(50, 50)).toBe('group');
    expect(supportTier(100, 50)).toBe('group');
    expect(pointsToLive(25, 50)).toBe(25);
    expect(pointsToLive(80, 50)).toBe(0);
  });
});

describe('enlaces de WhatsApp', () => {
  it('arma wa.me con el mensaje codificado', () => {
    expect(whatsappChatLink('+525512345678', 'Hola, duda de la clase 3 en 12:04')).toBe(
      'https://wa.me/525512345678?text=Hola%2C%20duda%20de%20la%20clase%203%20en%2012%3A04',
    );
    expect(whatsappChatLink('+525512345678', '  ')).toBe('https://wa.me/525512345678');
    expect(whatsappChatLink('5512345678', 'hola')).toBeNull();
    expect(whatsappShareLink('Únete https://x.mx/grupo/ABCD2345')).toBe(
      'https://wa.me/?text=%C3%9Anete%20https%3A%2F%2Fx.mx%2Fgrupo%2FABCD2345',
    );
  });

  it('el minuto se lee como en el reproductor', () => {
    expect(clockLabel(0)).toBe('0:00');
    expect(clockLabel(724.9)).toBe('12:04');
    expect(clockLabel(3723)).toBe('1:02:03');
  });
});

describe('grupos', () => {
  it('normaliza el código y valida el nombre', () => {
    expect(normalizeGroupCode(' abcd-2345 ')).toBe('ABCD2345');
    expect(normalizeGroupCode('ABCD0345')).toBeNull();
    expect(normalizeGroupCode('corto')).toBeNull();
    expect(validGroupName('  Los Mitocondrios ')).toBe(true);
    expect(validGroupName('ab')).toBe(false);
    expect(validGroupName('x'.repeat(41))).toBe(false);
  });
});

describe('sesión semanal en Google Calendar', () => {
  // Martes 15 de diciembre de 2026, 18:00 en la Ciudad de México (00:00 UTC del miércoles)
  const now = new Date('2026-12-16T00:00:00Z');

  it('la próxima sesión cae en el día de la semana y la hora de México', () => {
    expect(nextSlotLocal({ weekday: 4, time: '20:00', minutes: 60 }, now)).toEqual({
      start: '20261217T200000',
      end: '20261217T210000',
      dateLabel: { day: 17, month: 12, year: 2026 },
    });
    // Hoy martes a las 17:00 ya pasó y terminó, va la semana siguiente
    expect(nextSlotLocal({ weekday: 2, time: '17:00', minutes: 30 }, now)?.start).toBe(
      '20261222T170000',
    );
    // Hoy martes a las 17:30 por una hora sigue en curso, es la de hoy
    expect(nextSlotLocal({ weekday: 2, time: '17:30', minutes: 60 }, now)?.start).toBe(
      '20261215T173000',
    );
    expect(nextSlotLocal({ weekday: 2, time: '8 pm', minutes: 60 }, now)).toBeNull();
  });

  it('arma el enlace que se repite cada semana', () => {
    const link = googleCalendarLink({ weekday: 4, time: '20:00', minutes: 60 }, now, {
      title: 'Bioquímica en vivo',
      details: 'Dudas en grupo',
      location: 'https://meet.google.com/abc-defg-hij',
    });
    const url = new URL(link ?? '');
    expect(url.origin).toBe('https://calendar.google.com');
    expect(url.searchParams.get('dates')).toBe('20261217T200000/20261217T210000');
    expect(url.searchParams.get('ctz')).toBe('America/Mexico_City');
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY');
    expect(url.searchParams.get('location')).toBe('https://meet.google.com/abc-defg-hij');
  });
});
