// El .ics de pregrado. Un evento por día con repasos programados, sin exámenes ni plan por semanas
import { describe, expect, it } from 'vitest';
import { icsOf } from '@/engines/studyCalendar';
import { landingLaneText } from '@/i18n/lanes/landing';
import { reviewEvents } from './reviewExport';

const labels = {
  title: landingLaneText.calendar.export.eventTitle,
  description: landingLaneText.calendar.export.eventDescription,
};
const TODAY = '2027-01-11';

describe('reviewEvents', () => {
  it('da un evento por cada día con tarjetas por repasar, de hoy en adelante y en orden', () => {
    const events = reviewEvents(
      [
        { day: '2027-01-13', reviews: 1, newCards: 0 },
        { day: '2027-01-10', reviews: 9, newCards: 0 },
        { day: '2027-01-11', reviews: 12, newCards: 3 },
        { day: '2027-01-12', reviews: 0, newCards: 0 },
      ],
      TODAY,
      labels,
    );
    expect(events).toEqual([
      {
        uid: 'repasos-20270111',
        day: '2027-01-11',
        title: 'Studiare. 15 tarjetas por repasar',
        description: labels.description,
      },
      {
        uid: 'repasos-20270113',
        day: '2027-01-13',
        title: 'Studiare. 1 tarjeta por repasar',
        description: labels.description,
      },
    ]);
  });

  it('sin días cargados no hay eventos', () => {
    expect(reviewEvents([], TODAY, labels)).toEqual([]);
    expect(reviewEvents([{ day: '2027-01-12', reviews: 0, newCards: 0 }], TODAY, labels)).toEqual(
      [],
    );
    expect(
      reviewEvents([{ day: '2027-01-12', reviews: Number.NaN, newCards: 0 }], TODAY, labels),
    ).toEqual([]);
  });

  it('el archivo que sale es un .ics válido, con una clave estable por día y sin exámenes', () => {
    const days = [
      { day: '2027-01-11', reviews: 12, newCards: 3 },
      { day: '2027-01-20', reviews: 4, newCards: 0 },
    ];
    const now = new Date('2027-01-11T15:00:00Z');
    const ics = icsOf(reviewEvents(days, TODAY, labels), now);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('UID:repasos-20270111@studiare');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270111');
    expect(ics).toContain('DTEND;VALUE=DATE:20270112');
    expect(ics).toContain('SUMMARY:Studiare. 15 tarjetas por repasar');
    expect(ics).not.toMatch(/examen|parcial|enarm/i);
    // Bajarlo otro día con otra cifra conserva la clave del evento, para que el calendario lo actualice
    const later = icsOf(
      reviewEvents([{ day: '2027-01-20', reviews: 9, newCards: 0 }], '2027-01-15', labels),
      now,
    );
    expect(later).toContain('UID:repasos-20270120@studiare');
    expect(later).toContain('SUMMARY:Studiare. 9 tarjetas por repasar');
  });

  it('los textos del alumno no llevan dos puntos', () => {
    const text = landingLaneText.calendar.export;
    for (const line of [
      text.title,
      text.action,
      text.hint,
      text.empty,
      text.eventTitle(3),
      text.eventDescription,
    ]) {
      expect(line).not.toContain(':');
    }
    expect(text.fileName).toMatch(/\.ics$/);
  });
});
