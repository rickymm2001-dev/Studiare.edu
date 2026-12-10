import { describe, expect, it } from 'vitest';
import { coveringAccess, hasAiAccess, hasToolsAccess } from './coverage';
import type { AccessEntry } from './myCourses';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const B1 = '33333333-3333-4333-8333-333333333333';
const B2 = '44444444-4444-4444-8444-444444444444';
const L1 = '55555555-5555-4555-8555-555555555555';
const L2 = '66666666-6666-4666-8666-666666666666';
const NOW = new Date('2027-02-01T12:00:00.000Z');

const entry = (over: Partial<AccessEntry>): AccessEntry => ({
  scope: 'subject',
  subjectId: null,
  blockId: null,
  lessonId: null,
  title: null,
  subjectTitle: null,
  startsAt: '2027-01-01T00:00:00+00:00',
  endsAt: '2027-12-31T00:00:00+00:00',
  source: 'purchase',
  ...over,
});

describe('coveringAccess', () => {
  it('una materia cubre ella, sus bloques y sus clases, y no otra materia', () => {
    const rows = [entry({ scope: 'subject', subjectId: S1 })];
    expect(coveringAccess(rows, { subjectId: S1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1, lessonId: L1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S2 }, NOW)).toBeNull();
  });

  it('un bloque cubre ese bloque y sus clases, no la materia ni otro bloque', () => {
    const rows = [entry({ scope: 'block', subjectId: S1, blockId: B1 })];
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1, lessonId: L1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S1 }, NOW)).toBeNull();
    expect(coveringAccess(rows, { subjectId: S1, blockId: B2 }, NOW)).toBeNull();
  });

  it('una clase cubre solo esa clase', () => {
    const rows = [entry({ scope: 'lesson', subjectId: S1, blockId: B1, lessonId: L1 })];
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1, lessonId: L1 }, NOW)).toBe(rows[0]);
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1, lessonId: L2 }, NOW)).toBeNull();
    expect(coveringAccess(rows, { subjectId: S1, blockId: B1 }, NOW)).toBeNull();
  });

  it('todos los cursos cubre cualquier cosa, y las herramientas ningún curso', () => {
    const all = [entry({ scope: 'all_courses' })];
    expect(coveringAccess(all, { subjectId: S2, blockId: B2, lessonId: L2 }, NOW)).toBe(all[0]);
    const tools = [entry({ scope: 'tools' })];
    expect(coveringAccess(tools, { subjectId: S1 }, NOW)).toBeNull();
  });

  it('la inteligencia artificial nunca cubre un curso', () => {
    const ai = [entry({ scope: 'ai' })];
    expect(coveringAccess(ai, { subjectId: S1 }, NOW)).toBeNull();
    expect(coveringAccess(ai, { subjectId: S1, blockId: B1, lessonId: L1 }, NOW)).toBeNull();
  });

  it('con varios accesos da el que vence más lejos', () => {
    const near = entry({
      scope: 'lesson',
      subjectId: S1,
      blockId: B1,
      lessonId: L1,
      endsAt: '2027-03-01T00:00:00+00:00',
    });
    const far = entry({ scope: 'subject', subjectId: S1, endsAt: '2027-09-01T00:00:00+00:00' });
    const target = { subjectId: S1, blockId: B1, lessonId: L1 };
    expect(coveringAccess([near, far], target, NOW)).toBe(far);
    expect(coveringAccess([far, near], target, NOW)).toBe(far);
  });

  it('ignora los que no han empezado o ya vencieron', () => {
    const future = entry({
      scope: 'subject',
      subjectId: S1,
      startsAt: '2027-03-01T00:00:00+00:00',
    });
    const past = entry({ scope: 'subject', subjectId: S1, endsAt: '2027-01-15T00:00:00+00:00' });
    expect(coveringAccess([future, past], { subjectId: S1 }, NOW)).toBeNull();
    const edge = entry({ scope: 'subject', subjectId: S1, endsAt: NOW.toISOString() });
    expect(coveringAccess([edge], { subjectId: S1 }, NOW)).toBeNull();
  });
});

describe('hasToolsAccess', () => {
  it('cuenta herramientas vigentes o cualquier acceso vigente a un curso', () => {
    expect(hasToolsAccess([entry({ scope: 'tools' })], NOW)).toBe(true);
    expect(hasToolsAccess([entry({ scope: 'subject', subjectId: S1 })], NOW)).toBe(true);
    expect(hasToolsAccess([entry({ scope: 'all_courses' })], NOW)).toBe(true);
    expect(hasToolsAccess([], NOW)).toBe(false);
  });

  it('un acceso vencido no cuenta', () => {
    const old = entry({ scope: 'tools', endsAt: '2027-01-10T00:00:00+00:00' });
    expect(hasToolsAccess([old], NOW)).toBe(false);
  });
});

describe('hasAiAccess y la IA frente a las herramientas', () => {
  it('solo un acceso ai vigente abre la IA', () => {
    expect(hasAiAccess([entry({ scope: 'ai' })], NOW)).toBe(true);
    expect(hasAiAccess([entry({ scope: 'tools' })], NOW)).toBe(false);
    expect(hasAiAccess([entry({ scope: 'all_courses' })], NOW)).toBe(false);
    expect(hasAiAccess([entry({ scope: 'subject', subjectId: S1 })], NOW)).toBe(false);
    expect(hasAiAccess([], NOW)).toBe(false);
  });

  it('un acceso ai vencido o por empezar no cuenta', () => {
    expect(hasAiAccess([entry({ scope: 'ai', endsAt: '2027-01-10T00:00:00+00:00' })], NOW)).toBe(
      false,
    );
    expect(hasAiAccess([entry({ scope: 'ai', startsAt: '2027-03-01T00:00:00+00:00' })], NOW)).toBe(
      false,
    );
  });

  it('la IA sola no cuenta como un curso, así que por sí sola no abre las herramientas', () => {
    expect(hasToolsAccess([entry({ scope: 'ai' })], NOW)).toBe(false);
    expect(hasToolsAccess([entry({ scope: 'ai' }), entry({ scope: 'tools' })], NOW)).toBe(true);
  });
});
