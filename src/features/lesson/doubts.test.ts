// @vitest-environment jsdom
// La carpeta Mis dudas (lámina 11). Guardar, no repetir, quitar, marcar enviadas, agrupar por clase y el mensaje de
// WhatsApp con todas las dudas pendientes del curso
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import {
  addDoubt,
  cleanDoubtText,
  DOUBT_MAX_LENGTH,
  groupDoubts,
  markDoubtPending,
  markDoubtsSent,
  pendingDoubts,
  readDoubts,
  removeDoubt,
  trimDoubts,
  type LessonDoubt,
} from './doubts';
import { doubtsLink, sendDoubts } from './sendDoubts';

const USER = 'usuario-de-prueba';
const ONE = { subjectSlug: 'materia-uno', lessonId: 'clase-1', lessonTitle: 'Clase uno' };
const TWO = { subjectSlug: 'materia-uno', lessonId: 'clase-2', lessonTitle: 'Clase dos' };
const OTHER = { subjectSlug: 'materia-dos', lessonId: 'clase-9', lessonTitle: 'Clase nueve' };

const SUPPORT: MySubjectSupport = {
  subjectId: '11111111-1111-4111-8111-111111111111',
  subjectSlug: 'materia-uno',
  subjectTitle: 'Materia de prueba Uno',
  instructorName: 'Instructora de prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'whatsapp',
  whatsapp: '+520000000000',
  replyHoursMin: 4,
  replyHoursMax: 6,
  serviceHours: null,
  liveUrl: null,
  liveSlot: null,
  hasLive: true,
  groupMax: 8,
  group: null,
};

let counter = 0;
const nextId = () => `duda-${String((counter += 1))}`;
const add = (target: typeof ONE, text: string, seconds: number | null = null, now = 1000) =>
  addDoubt(USER, target, text, seconds === null ? null : { part: 1, seconds }, now, nextId);

beforeEach(() => {
  localStorage.clear();
  counter = 0;
});

describe('guardar dudas', () => {
  it('guarda la duda limpia, con su clase, su curso y su minuto', () => {
    expect(add(ONE, '  No entendí   el paso dos \n', 75)).toBe('saved');
    expect(readDoubts(USER)).toEqual([
      {
        id: 'duda-1',
        ...ONE,
        text: 'No entendí el paso dos',
        moment: { part: 1, seconds: 75 },
        createdAt: 1000,
        sentAt: null,
      },
    ]);
  });

  it('una duda enviada se puede regresar a pendiente, y las demás se quedan igual', () => {
    add(ONE, 'Primera duda');
    add(ONE, 'Segunda duda');
    const [first, second] = readDoubts(USER);
    markDoubtsSent(USER, [first?.id ?? '', second?.id ?? ''], 2000);
    markDoubtPending(USER, first?.id ?? '');
    expect(readDoubts(USER).map((one) => one.sentAt)).toEqual([null, 2000]);
  });

  it('una duda vacía no se guarda, y la misma duda pendiente de la misma clase tampoco', () => {
    expect(add(ONE, '   ')).toBe('empty');
    expect(add(ONE, 'Duda de prueba')).toBe('saved');
    expect(add(ONE, 'Duda  de prueba ')).toBe('repeated');
    // En otra clase sí, y también cuando la primera ya se mandó
    expect(add(TWO, 'Duda de prueba')).toBe('saved');
    markDoubtsSent(USER, ['duda-1'], 2000);
    expect(add(ONE, 'Duda de prueba')).toBe('saved');
    expect(readDoubts(USER)).toHaveLength(3);
  });

  it('el texto se corta al tope', () => {
    expect(cleanDoubtText('a'.repeat(DOUBT_MAX_LENGTH + 50))).toHaveLength(DOUBT_MAX_LENGTH);
  });

  it('las dudas son de cada cuenta', () => {
    add(ONE, 'Duda de prueba');
    expect(readDoubts('otra-cuenta')).toEqual([]);
  });

  it('lo que no tiene forma de duda se ignora al leer', () => {
    localStorage.setItem(
      `studiare.dudas.v1.${USER}`,
      JSON.stringify([{ id: 1 }, 'x', null, { ...ONE, id: 'a', text: 'Sí', moment: null }]),
    );
    expect(readDoubts(USER)).toEqual([]);
    localStorage.setItem(`studiare.dudas.v1.${USER}`, 'esto no es JSON');
    expect(readDoubts(USER)).toEqual([]);
  });

  it('si el navegador no deja guardar, lo dice', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno');
    });
    expect(add(ONE, 'Duda de prueba')).toBe('failed');
    setItem.mockRestore();
  });

  it('al pasar el tope salen primero las enviadas más viejas y luego las pendientes más viejas', () => {
    const make = (id: string, sentAt: number | null): LessonDoubt => ({
      id,
      ...ONE,
      text: id,
      moment: null,
      createdAt: 1,
      sentAt,
    });
    const list = [make('a', null), make('b', 5), make('c', null), make('d', 6)];
    expect(trimDoubts(list, 3).map((one) => one.id)).toEqual(['a', 'c', 'd']);
    expect(trimDoubts(list, 1).map((one) => one.id)).toEqual(['c']);
  });

  it('quitar una duda deja las demás', () => {
    add(ONE, 'Primera');
    add(ONE, 'Segunda');
    removeDoubt(USER, 'duda-1');
    expect(readDoubts(USER).map((one) => one.text)).toEqual(['Segunda']);
  });
});

describe('la carpeta por curso', () => {
  it('agrupa por clase, con la clase actual primero y las demás por la duda más reciente', () => {
    add(ONE, 'De la uno', null, 100);
    add(TWO, 'De la dos', null, 300);
    add({ ...ONE, lessonId: 'clase-3', lessonTitle: 'Clase tres' }, 'De la tres', null, 200);
    add(OTHER, 'De otro curso', null, 400);
    const groups = groupDoubts(readDoubts(USER), 'materia-uno', 'clase-1');
    expect(groups.map((group) => group.lessonTitle)).toEqual([
      'Clase uno',
      'Clase dos',
      'Clase tres',
    ]);
    expect(pendingDoubts(readDoubts(USER), 'materia-uno')).toHaveLength(3);
  });
});

describe('mandar las dudas por WhatsApp', () => {
  const input = {
    userId: USER,
    support: SUPPORT,
    lessonId: 'clase-1',
    lessonTitle: 'Clase uno',
    now: { part: 1, seconds: 90 },
  };

  it('junta todas las pendientes del curso en un mensaje, por clase y con su minuto, y las marca enviadas', () => {
    add(ONE, 'Primera duda', 75);
    add(TWO, 'Segunda duda');
    add(OTHER, 'De otro curso');
    const open = vi.fn();
    expect(sendDoubts(input, open)).toBe(true);
    const link = decodeURIComponent(String(open.mock.calls[0]?.[0]));
    expect(link.startsWith('https://wa.me/520000000000?text=')).toBe(true);
    expect(link).toContain('Hola Instructora de prueba, soy alumno de Materia de prueba Uno');
    expect(link).toContain('Tengo estas 2 dudas');
    expect(link).toContain('Clase «Clase uno»\n1. Primera duda (minuto 1:15)');
    expect(link).toContain('Clase «Clase dos»\n1. Segunda duda');
    expect(link).not.toContain('De otro curso');
    const stored = readDoubts(USER);
    expect(stored.filter((one) => one.sentAt !== null).map((one) => one.text)).toEqual([
      'Primera duda',
      'Segunda duda',
    ]);
    // Lo ya enviado no se vuelve a mandar
    expect(doubtsLink(input)?.ids).toEqual([]);
  });

  it('sin dudas guardadas abre el mensaje de siempre, con la clase y el minuto en que va el video', () => {
    const open = vi.fn();
    expect(sendDoubts(input, open)).toBe(true);
    const link = decodeURIComponent(String(open.mock.calls[0]?.[0]));
    expect(link).toContain('Tengo una duda de la clase «Clase uno», en el minuto 1:30');
  });

  it('con un número que no sirve no abre nada ni marca nada', () => {
    add(ONE, 'Primera duda');
    const open = vi.fn();
    expect(sendDoubts({ ...input, support: { ...SUPPORT, whatsapp: 'sin numero' } }, open)).toBe(
      false,
    );
    expect(open).not.toHaveBeenCalled();
    expect(readDoubts(USER)[0]?.sentAt).toBeNull();
  });
});
