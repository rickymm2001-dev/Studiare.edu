// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createNoteDraftMemory,
  EMPTY_NOTE,
  LESSON_NOTE_KEY_PREFIX,
  type NoteDraft,
} from './noteDraftMemory';

const KEY = `${LESSON_NOTE_KEY_PREFIX}alumno-1.clase-1`;
const DRAFT: NoteDraft = {
  text: 'La nefrona filtra',
  at: { part: 1, seconds: 754 },
  under: { id: 'nota-1', label: 'Riñón' },
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('La nota a medias de una clase', () => {
  it('regresa entera en una memoria nueva de la misma cuenta y la misma clase', () => {
    createNoteDraftMemory('alumno-1', 'clase-1').write(DRAFT);
    expect(createNoteDraftMemory('alumno-1', 'clase-1').read()).toEqual(DRAFT);
  });

  it('no la ve otra clase ni otra cuenta', () => {
    createNoteDraftMemory('alumno-1', 'clase-1').write(DRAFT);
    expect(createNoteDraftMemory('alumno-1', 'clase-2').read()).toEqual(EMPTY_NOTE);
    expect(createNoteDraftMemory('alumno-2', 'clase-1').read()).toEqual(EMPTY_NOTE);
  });

  it('con el campo vacío no deja nada, salvo que la siguiente vaya dentro de otra nota', () => {
    const memory = createNoteDraftMemory('alumno-1', 'clase-1');
    memory.write(DRAFT);
    memory.write({ ...EMPTY_NOTE, under: DRAFT.under });
    expect(createNoteDraftMemory('alumno-1', 'clase-1').read().under).toEqual(DRAFT.under);
    memory.write({ ...EMPTY_NOTE, text: '  ' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('lo que no cuadra se toma como vacío', () => {
    for (const raw of ['{', 'null', '{"text":1}', JSON.stringify({ ...DRAFT, at: { part: 0 } })]) {
      localStorage.setItem(KEY, raw);
      expect(createNoteDraftMemory('alumno-1', 'clase-1').read()).toEqual(EMPTY_NOTE);
    }
  });

  it('sin cuenta, o con el almacenamiento bloqueado, dura mientras la clase esté abierta', () => {
    const guest = createNoteDraftMemory(null, 'clase-1');
    guest.write(DRAFT);
    expect(guest.read()).toEqual(DRAFT);
    expect(localStorage).toHaveLength(0);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Sin espacio');
    });
    const memory = createNoteDraftMemory('alumno-1', 'clase-1');
    memory.write(DRAFT);
    expect(memory.read()).toEqual(DRAFT);
  });
});
