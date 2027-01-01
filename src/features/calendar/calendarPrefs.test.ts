// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALENDAR_PREFS_KEY_PREFIX,
  DEFAULT_CALENDAR_PREFS,
  readCalendarPrefs,
  toggleCalendar,
  writeCalendarPrefs,
} from './calendarPrefs';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('preferencias del Calendario', () => {
  it('se guardan por cuenta', () => {
    const prefs = { view: 'agenda' as const, hidden: ['reviews'], onlyExams: true };
    writeCalendarPrefs('una', prefs);
    expect(readCalendarPrefs('una')).toEqual(prefs);
    expect(readCalendarPrefs('otra')).toEqual(DEFAULT_CALENDAR_PREFS);
  });
  it.each(['{', '{"view":"semana","hidden":[],"onlyExams":false}', '[]', 'null'])(
    'con un dato roto abre con todo a la vista %s',
    (raw) => {
      localStorage.setItem(`${CALENDAR_PREFS_KEY_PREFIX}una`, raw);
      expect(readCalendarPrefs('una')).toEqual(DEFAULT_CALENDAR_PREFS);
    },
  );
  it('sin almacenamiento no truena', () => {
    const blocked = () => {
      throw new Error('bloqueado');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    writeCalendarPrefs('una', DEFAULT_CALENDAR_PREFS);
    expect(readCalendarPrefs('una')).toEqual(DEFAULT_CALENDAR_PREFS);
  });
  it('prende y apaga un calendario', () => {
    const off = toggleCalendar(DEFAULT_CALENDAR_PREFS, 'done');
    expect(off.hidden).toEqual(['done']);
    expect(toggleCalendar(off, 'done').hidden).toEqual([]);
  });
});
