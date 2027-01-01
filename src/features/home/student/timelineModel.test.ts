import { describe, expect, it } from 'vitest';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import type { HomeDate } from './boardModel';
import { buildTimeline, hasLiveSession, nextLiveSupport, timelineSessions } from './timelineModel';

/** Miércoles. La semana empieza el lunes 11 */
const TODAY = '2027-01-13';
const NOW = new Date('2027-01-13T18:00:00Z');

const support = (patch: Partial<MySubjectSupport> = {}): MySubjectSupport => ({
  subjectId: 'uno',
  subjectSlug: 'bioquimica',
  subjectTitle: 'Bioquímica',
  instructorName: 'Instructor Prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'group',
  whatsapp: '+5210000000000',
  replyHoursMin: 1,
  replyHoursMax: 4,
  serviceHours: null,
  liveUrl: 'https://meet.example/abc',
  liveSlot: { weekday: 4, time: '20:00', minutes: 60 },
  hasLive: true,
  groupMax: 5,
  group: null,
  ...patch,
});

const date = (day: string, patch: Partial<HomeDate> = {}): HomeDate => ({
  id: day,
  kind: 'own',
  day,
  days: 0,
  title: 'Parcial de Bioquímica',
  note: null,
  slug: null,
  tone: 3,
  exam: true,
  pending: false,
  named: false,
  time: null,
  ...patch,
});

describe('sesiones en vivo de la línea', () => {
  it('dice el día de la próxima y cuánto falta, y la hora del grupo manda', () => {
    const [first] = timelineSessions([support()], TODAY, NOW);
    expect(first).toMatchObject({ day: '2027-01-14', days: 1, time: '20:00', tone: 3 });
    const group = {
      id: 'g',
      name: 'Grupo',
      code: 'ABCDEFGH',
      members: [],
      isMine: true,
      liveUrl: null,
      liveSlot: { weekday: 5, time: '18:00', minutes: 60 },
    };
    expect(timelineSessions([support({ group })], TODAY, NOW)[0]).toMatchObject({
      day: '2027-01-15',
      time: '18:00',
    });
  });

  it('no inventa sesión sin el porcentaje, sin enlace o sin hora', () => {
    expect(hasLiveSession(support({ tier: 'whatsapp' }))).toBe(false);
    expect(hasLiveSession(support({ hasLive: false, liveUrl: null }))).toBe(false);
    expect(timelineSessions([support({ tier: 'whatsapp' })], TODAY, NOW)).toEqual([]);
    expect(timelineSessions([support({ liveSlot: null })], TODAY, NOW)).toEqual([]);
  });

  it('la tarjeta es de la más próxima, y si ninguna tiene hora, de la que ya tiene enlace', () => {
    const later = support({
      subjectId: 'dos',
      liveSlot: { weekday: 1, time: '20:00', minutes: 60 },
    });
    const all = [later, support()];
    expect(nextLiveSupport(all, timelineSessions(all, TODAY, NOW))?.subjectId).toBe('uno');
    const open = support({ liveSlot: null });
    expect(nextLiveSupport([open], [])).toBe(open);
    expect(nextLiveSupport([support({ tier: 'whatsapp' })], [])).toBeNull();
  });
});

describe('línea de lo que sigue', () => {
  it('son cuatro semanas desde el lunes, con hoy en su lugar', () => {
    const line = buildTimeline({ today: TODAY, dates: [], sessions: [], reviews: {} });
    expect(line.days).toHaveLength(28);
    expect(line.days[0]).toEqual({ day: '2027-01-11', past: true, today: false });
    expect(line.todayIndex).toBe(2);
    expect(line.weeks[3]).toEqual({ from: '2027-02-01', to: '2027-02-07' });
    expect(line.peak).toBeNull();
    expect(line.entries).toEqual([]);
  });

  it('separa lo que cabe de lo que va después', () => {
    const line = buildTimeline({
      today: TODAY,
      dates: [date('2027-01-22'), date('2027-02-07'), date('2027-02-08')],
      sessions: [],
      reviews: {},
    });
    expect(line.bars.map((bar) => bar.index)).toEqual([11, 27]);
    expect(line.later.map((row) => row.day)).toEqual(['2027-02-08']);
    expect(line.entries).toHaveLength(3);
  });

  it('la sesión se repite cada semana en la línea y sale una vez en la lista', () => {
    const line = buildTimeline({
      today: TODAY,
      dates: [],
      sessions: timelineSessions([support()], TODAY, NOW),
      reviews: {},
    });
    expect(line.sessions[0]?.indices).toEqual([3, 10, 17, 24]);
    expect(line.entries.map((entry) => entry.kind)).toEqual(['session']);
  });

  it('si la sesión o el vencimiento caen antes del lunes o de hoy por la zona horaria, nada se sale de la línea', () => {
    const [session] = timelineSessions([support()], TODAY, NOW);
    if (!session) throw new Error('fixture');
    const line = buildTimeline({
      today: '2027-01-11',
      dates: [date('2027-01-10', { kind: 'expiry' })],
      sessions: [{ ...session, day: '2027-01-10' }],
      reviews: {},
    });
    expect(line.sessions[0]?.indices).toEqual([6, 13, 20, 27]);
    expect(line.bars[0]?.index).toBe(line.todayIndex);
  });

  it('el día más cargado es el primero con más repasos, y los días que ya pasaron no cuentan', () => {
    const line = buildTimeline({
      today: TODAY,
      dates: [date('2027-01-14')],
      sessions: [],
      reviews: { '2027-01-12': 90, '2027-01-13': 4, '2027-01-18': 9, '2027-01-20': 9 },
    });
    expect(line.reviews[1]).toBe(0);
    expect(line.peak).toEqual({ day: '2027-01-18', count: 9 });
    expect(line.entries.map((entry) => entry.day)).toEqual(['2027-01-14', '2027-01-18']);
  });
});
