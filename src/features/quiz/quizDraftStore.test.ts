// Las respuestas a medias guardadas en el dispositivo. Una llave por cuenta y cuestionario, lectura que aguanta basura,
// y recuperación solo para el mismo inicio y solo de lo que la pregunta todavía acepta
import { describe, expect, it } from 'vitest';
import type { OpenedQuiz } from '@/data/catalog/quizzes';
import {
  QUIZ_DRAFT_PREFIX,
  clearQuizDraft,
  readQuizDraft,
  restoreQuizDraft,
  restoreQuizPlace,
  storedAnswerCount,
  writeQuizDraft,
  type StoredQuizDraft,
} from './quizDraftStore';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

/** Un almacenamiento que falla en todo, como el de un navegador sin permiso o sin espacio */
const brokenStorage = (): Storage => ({
  getItem: () => {
    throw new Error('sin permiso');
  },
  setItem: () => {
    throw new Error('sin espacio');
  },
  removeItem: () => {
    throw new Error('sin permiso');
  },
  clear: () => undefined,
  key: () => null,
  length: 0,
});

const ACCOUNT = 'cuenta-uno';
const QUIZ = 'cuestionario-uno';
const ATTEMPT = 'inicio-uno';
const draft = (extra: Partial<StoredQuizDraft> = {}): StoredQuizDraft => ({
  attemptId: null,
  deadline: null,
  answers: { q1: 'a', q2: ['a', 'c'] },
  savedAt: 1000,
  ...extra,
});

const QUESTIONS: OpenedQuiz['questions'] = [
  {
    id: 'q1',
    kind: 'single',
    prompt: 'Una',
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
    graded: true,
  },
  {
    id: 'q2',
    kind: 'multiple',
    prompt: 'Varias',
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
    ],
    graded: true,
  },
  {
    id: 'q3',
    kind: 'true_false',
    prompt: 'Cierto',
    options: [
      { id: 'true', text: 'Verdadero' },
      { id: 'false', text: 'Falso' },
    ],
    graded: true,
  },
  { id: 'q4', kind: 'fill_blank', prompt: 'Completa', options: [], graded: true },
];
const untimed = { attemptId: null, questions: QUESTIONS };
const timed = { attemptId: ATTEMPT, questions: QUESTIONS };

describe('guardar y leer el borrador', () => {
  it('guarda con una llave por cuenta y cuestionario, y lo lee igual', () => {
    const storage = memoryStorage();
    writeQuizDraft(ACCOUNT, QUIZ, draft(), storage);
    expect(storage.getItem(`${QUIZ_DRAFT_PREFIX}${ACCOUNT}.${QUIZ}`)).not.toBeNull();
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toEqual(draft());
  });

  it('otra cuenta y otro cuestionario no lo ven', () => {
    const storage = memoryStorage();
    writeQuizDraft(ACCOUNT, QUIZ, draft(), storage);
    expect(readQuizDraft('cuenta-dos', QUIZ, storage)).toBeNull();
    expect(readQuizDraft(ACCOUNT, 'cuestionario-dos', storage)).toBeNull();
  });

  it('borrar quita solo el de esa cuenta y ese cuestionario', () => {
    const storage = memoryStorage();
    writeQuizDraft(ACCOUNT, QUIZ, draft(), storage);
    writeQuizDraft('cuenta-dos', QUIZ, draft(), storage);
    clearQuizDraft(ACCOUNT, QUIZ, storage);
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toBeNull();
    expect(readQuizDraft('cuenta-dos', QUIZ, storage)).not.toBeNull();
  });

  it('conserva el inicio y cuándo se acaba el tiempo de un cuestionario con reloj', () => {
    const storage = memoryStorage();
    writeQuizDraft(ACCOUNT, QUIZ, draft({ attemptId: ATTEMPT, deadline: 99_000 }), storage);
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toMatchObject({
      attemptId: ATTEMPT,
      deadline: 99_000,
    });
  });

  it.each([
    ['texto que no es JSON', 'no soy json'],
    ['un número', '7'],
    ['null', 'null'],
    ['un inicio que no es texto', JSON.stringify({ attemptId: 5, answers: {} })],
    ['un inicio vacío', JSON.stringify({ attemptId: '', answers: {} })],
    ['sin inicio', JSON.stringify({ answers: { q1: 'a' } })],
  ])('con %s guardado no devuelve nada', (_name, raw) => {
    const storage = memoryStorage();
    storage.setItem(`${QUIZ_DRAFT_PREFIX}${ACCOUNT}.${QUIZ}`, raw);
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toBeNull();
  });

  it('tira las respuestas que no son texto ni lista de textos y arregla los números raros', () => {
    const storage = memoryStorage();
    storage.setItem(
      `${QUIZ_DRAFT_PREFIX}${ACCOUNT}.${QUIZ}`,
      JSON.stringify({
        attemptId: null,
        deadline: 'mañana',
        savedAt: null,
        answers: { q1: 'a', q2: [1, 2], q3: { x: 1 }, q4: 9, q5: ['a'] },
      }),
    );
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toEqual({
      attemptId: null,
      deadline: null,
      savedAt: 0,
      answers: { q1: 'a', q5: ['a'] },
    });
  });

  it('sin respuestas guardadas devuelve un borrador vacío', () => {
    const storage = memoryStorage();
    storage.setItem(`${QUIZ_DRAFT_PREFIX}${ACCOUNT}.${QUIZ}`, JSON.stringify({ attemptId: null }));
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)?.answers).toEqual({});
  });

  it('sin almacenamiento, o con uno que falla, no truena', () => {
    expect(readQuizDraft(ACCOUNT, QUIZ, null)).toBeNull();
    expect(() => {
      writeQuizDraft(ACCOUNT, QUIZ, draft(), null);
      clearQuizDraft(ACCOUNT, QUIZ, null);
    }).not.toThrow();
    const broken = brokenStorage();
    expect(readQuizDraft(ACCOUNT, QUIZ, broken)).toBeNull();
    expect(() => {
      writeQuizDraft(ACCOUNT, QUIZ, draft(), broken);
      clearQuizDraft(ACCOUNT, QUIZ, broken);
    }).not.toThrow();
  });
});

describe('recuperar el borrador al abrir', () => {
  it('sin nada guardado empieza en blanco', () => {
    expect(restoreQuizDraft(null, untimed)).toEqual({});
  });

  it('sin tiempo recupera lo guardado sin tiempo', () => {
    expect(restoreQuizDraft(draft(), untimed)).toEqual({ q1: 'a', q2: ['a', 'c'] });
  });

  it('con tiempo recupera solo lo del mismo inicio', () => {
    expect(restoreQuizDraft(draft({ attemptId: ATTEMPT }), timed)).toEqual({
      q1: 'a',
      q2: ['a', 'c'],
    });
    // Otro inicio es otro intento. El anterior ya se envió o se venció
    expect(restoreQuizDraft(draft({ attemptId: 'inicio-viejo' }), timed)).toEqual({});
    // Lo guardado sin tiempo no entra a un intento con reloj, ni al revés
    expect(restoreQuizDraft(draft(), timed)).toEqual({});
    expect(restoreQuizDraft(draft({ attemptId: ATTEMPT }), untimed)).toEqual({});
  });

  it('deja fuera las preguntas que ya no existen y las opciones que ya no están', () => {
    const stored = draft({
      answers: { q1: 'z', q2: ['c', 'z', 'a', 'a'], q3: 'true', borrada: 'a' },
    });
    // Las casillas vuelven en el orden de las opciones y sin repetir
    expect(restoreQuizDraft(stored, untimed)).toEqual({ q2: ['a', 'c'], q3: 'true' });
  });

  it('no recupera una respuesta con la forma de otro tipo de pregunta', () => {
    const stored = draft({ answers: { q1: ['a'], q2: 'a', q3: ['true'], q4: ['texto'] } });
    expect(restoreQuizDraft(stored, untimed)).toEqual({});
  });

  it('una casilla sin ninguna opción vigente y un texto en blanco cuentan como sin contestar', () => {
    const stored = draft({ answers: { q2: ['z'], q4: '   ' } });
    expect(restoreQuizDraft(stored, untimed)).toEqual({});
  });

  it('el texto de completar vuelve tal cual, salvo que pase del largo que acepta el servidor', () => {
    expect(restoreQuizDraft(draft({ answers: { q4: ' Núcleo ' } }), untimed)).toEqual({
      q4: ' Núcleo ',
    });
    expect(restoreQuizDraft(draft({ answers: { q4: 'x'.repeat(500) } }), untimed)).toEqual({
      q4: 'x'.repeat(500),
    });
    expect(restoreQuizDraft(draft({ answers: { q4: 'x'.repeat(501) } }), untimed)).toEqual({});
  });
});

describe('las marcas y la página', () => {
  it('se guardan y se leen igual, y un borrador de antes no las trae', () => {
    const storage = memoryStorage();
    writeQuizDraft(ACCOUNT, QUIZ, draft({ flags: ['q2'], page: 3 }), storage);
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toEqual(draft({ flags: ['q2'], page: 3 }));
    writeQuizDraft(ACCOUNT, QUIZ, draft(), storage);
    expect(restoreQuizPlace(readQuizDraft(ACCOUNT, QUIZ, storage), untimed)).toEqual({
      flags: [],
      page: 0,
    });
  });

  it('lo que no tiene forma de marca o de página se ignora sin perder las respuestas', () => {
    const storage = memoryStorage();
    storage.setItem(
      `${QUIZ_DRAFT_PREFIX}${ACCOUNT}.${QUIZ}`,
      JSON.stringify({ ...draft(), flags: [1, null], page: -2.5 }),
    );
    expect(readQuizDraft(ACCOUNT, QUIZ, storage)).toEqual(draft());
  });

  it('solo vuelven las de preguntas que existen, en su orden, y una página que existe', () => {
    const stored = draft({ flags: ['q3', 'borrada', 'q1'], page: 3 });
    expect(restoreQuizPlace(stored, untimed)).toEqual({ flags: ['q1', 'q3'], page: 3 });
    expect(restoreQuizPlace(draft({ page: 4 }), untimed)).toEqual({ flags: [], page: 0 });
  });

  it('sin tiempo y sin respuestas que recuperar no vuelven, porque ese intento es nuevo', () => {
    const place = { flags: ['q1'], page: 2 };
    const none = { flags: [], page: 0 };
    expect(restoreQuizPlace(draft({ answers: {}, ...place }), untimed)).toEqual(none);
    expect(restoreQuizPlace(draft({ answers: { q1: 'borrada' }, ...place }), untimed)).toEqual(
      none,
    );
    // Con tiempo el intento es el mismo aunque no haya respondido nada
    expect(restoreQuizPlace(draft({ attemptId: ATTEMPT, answers: {}, ...place }), timed)).toEqual(
      place,
    );
  });

  it('no pasan a otro inicio', () => {
    const stored = draft({ attemptId: 'inicio-viejo', flags: ['q1'], page: 2 });
    expect(restoreQuizPlace(stored, timed)).toEqual({ flags: [], page: 0 });
    expect(restoreQuizPlace(null, timed)).toEqual({ flags: [], page: 0 });
  });
});

describe('contar lo guardado', () => {
  it('cuenta solo las respuestas que no están vacías', () => {
    expect(storedAnswerCount(null)).toBe(0);
    expect(storedAnswerCount(draft({ answers: {} }))).toBe(0);
    expect(
      storedAnswerCount(draft({ answers: { q1: 'a', q2: [], q3: '  ', q4: 'x', q5: ['a'] } })),
    ).toBe(3);
  });
});
