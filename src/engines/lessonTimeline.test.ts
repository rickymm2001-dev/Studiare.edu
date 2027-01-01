// Los apuntes por minuto del video. El orden, la nota que va sonando, los cambios sin tocar lo demás y la línea que se
// acaba de empezar a escribir
import { describe, expect, it } from 'vitest';
import type { MomentMap } from './lessonMoments';
import {
  activeEntryId,
  appendNote,
  appendUnder,
  arrivedLineIds,
  cardGap,
  convertNote,
  editLine,
  lessonTimeline,
  momentChanges,
  momentsAfterUndo,
  momentsOfBranch,
  momentsWithoutBranch,
  newlyWrittenLine,
  putNoteBack,
  removeNote,
  withoutHalfMark,
  writtenLineIds,
} from './lessonTimeline';
import type { OutlineNode } from './outline';

const line = (id: string, text: string, children: OutlineNode[] = []): OutlineNode => ({
  id,
  text,
  children,
});
const at = (seconds: number, part = 1) => ({ part, seconds });

describe('lessonTimeline', () => {
  it('ordena por parte y segundo sin cambiar el apunte, y deja al final lo que no tiene minuto', () => {
    const nodes = [
      line('sin', 'Sin minuto'),
      line('b', 'Dos'),
      line('a', 'Uno'),
      line('c', 'Tres'),
    ];
    const moments: MomentMap = { a: at(10), b: at(90), c: at(5, 2) };
    expect(lessonTimeline(nodes, moments).map((entry) => entry.id)).toEqual(['a', 'b', 'c', 'sin']);
    expect(nodes.map((node) => node.id)).toEqual(['sin', 'b', 'a', 'c']);
  });

  it('dos notas del mismo minuto quedan como están en el apunte', () => {
    const nodes = [line('b', 'Primero'), line('a', 'Segundo')];
    expect(lessonTimeline(nodes, { a: at(60), b: at(60) }).map((entry) => entry.id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('trae lo que cuelga con su nivel y no enseña las líneas vacías', () => {
    const nodes = [
      line('a', 'Ciclo', [line('b', 'Fase uno', [line('c', 'Detalle')]), line('d', '  ')]),
      line('e', ''),
      line('f', '', [line('g', '')]),
    ];
    const entries = lessonTimeline(nodes, undefined);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.lines).toEqual([
      { id: 'b', text: 'Fase uno', depth: 1 },
      { id: 'c', text: 'Detalle', depth: 2 },
    ]);
    expect(entries[0]?.at).toBeNull();
  });

  it('una nota sin minuto toma el más temprano de lo que cuelga', () => {
    const nodes = [line('a', 'Título', [line('b', 'Uno'), line('c', 'Dos')])];
    expect(lessonTimeline(nodes, { b: at(80), c: at(40) })[0]?.at).toEqual(at(40));
    expect(lessonTimeline(nodes, { a: at(100), c: at(40) })[0]?.at).toEqual(at(100));
  });
});

describe('activeEntryId', () => {
  const entries = lessonTimeline(
    [line('a', 'Uno'), line('b', 'Dos'), line('c', 'Tres'), line('d', 'Sin minuto')],
    { a: at(10), b: at(60), c: at(5, 2) },
  );

  it('es la última de la parte actual que ya llegó', () => {
    expect(activeEntryId(entries, at(9))).toBeNull();
    expect(activeEntryId(entries, at(10))).toBe('a');
    expect(activeEntryId(entries, at(59.9))).toBe('a');
    expect(activeEntryId(entries, at(4000))).toBe('b');
    expect(activeEntryId(entries, at(4, 2))).toBeNull();
    expect(activeEntryId(entries, at(5, 2))).toBe('c');
  });

  it('sin reloj no hay ninguna', () => {
    expect(activeEntryId(entries, null)).toBeNull();
  });
});

describe('cambiar las notas', () => {
  it('agrega al final y quita la línea vacía que deja el editor', () => {
    expect(appendNote([line('a', 'Uno'), line('b', '')], line('c', 'Dos'))).toEqual([
      line('a', 'Uno'),
      line('c', 'Dos'),
    ]);
    expect(appendNote([line('x', '')], line('c', 'Dos'))).toEqual([line('c', 'Dos')]);
    // Una vacía de en medio es del alumno y se queda
    expect(
      appendNote([line('a', ''), line('b', 'Uno')], line('c', 'Dos')).map((node) => node.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('cuelga una línea de otra, y si esa ya no está la deja como nota', () => {
    const nodes = [line('a', 'Uno', [line('b', 'Dentro')]), line('z', 'Otra')];
    const next = appendUnder(nodes, 'a', line('c', 'Nueva'));
    expect(next[0]?.children.map((node) => node.id)).toEqual(['b', 'c']);
    // Lo que no cambió es el mismo objeto
    expect(next[1]).toBe(nodes[1]);
    expect(appendUnder(nodes, 'nadie', line('c', 'Nueva')).at(-1)?.id).toBe('c');
  });

  it('edita una línea en cualquier nivel y quita una nota con lo que cuelga', () => {
    const nodes = [line('a', 'Uno', [line('b', 'Dentro')]), line('c', 'Dos')];
    expect(editLine(nodes, 'b', 'Cambiada')[0]?.children[0]?.text).toBe('Cambiada');
    expect(nodes[0]?.children[0]?.text).toBe('Dentro');
    expect(removeNote(nodes, 'a')).toEqual([line('c', 'Dos')]);
  });
});

describe('cardGap', () => {
  it('dice qué le falta a la línea para dar tarjeta', () => {
    expect(cardGap('El glucógeno se guarda en el hígado', false)).toBe('none');
    expect(cardGap('Hexocinasa >> gasta un ATP', false)).toBe('complete');
    expect(cardGap('Hexocinasa >> ', false)).toBe('answer');
    expect(cardGap(' >> gasta un ATP', false)).toBe('question');
    expect(cardGap('Hexocinasa << ', false)).toBe('question');
    expect(cardGap(' << Hexocinasa', false)).toBe('answer');
    expect(cardGap('Hola :: Hello', false)).toBe('complete');
    expect(cardGap('La unidad es la {{nefrona}}', false)).toBe('complete');
    expect(cardGap('La unidad es la {{}}', false)).toBe('answer');
    expect(cardGap('Pasos >>>', false)).toBe('below');
    expect(cardGap('Pasos >>>', true)).toBe('complete');
    expect(cardGap('>>>', true)).toBe('question');
  });
});

describe('withoutHalfMark', () => {
  it('quita la marca a la que le faltó un lado y deja lo escrito', () => {
    expect(withoutHalfMark('La nefrona >>')).toBe('La nefrona');
    expect(withoutHalfMark('La nefrona ::')).toBe('La nefrona');
    expect(withoutHalfMark('>> gasta un ATP')).toBe('gasta un ATP');
    expect(withoutHalfMark('La unidad es la {{}} del riñón')).toBe('La unidad es la del riñón');
    expect(withoutHalfMark('>>>')).toBe('');
  });
});

describe('convertNote', () => {
  let count = 0;
  const makeId = () => `nueva-${++count}`;

  it('sin respuesta avisa que falta y dónde va el cursor', () => {
    const result = convertNote([line('a', 'Hexocinasa')], 'a', 'forward', makeId);
    expect(result).toMatchObject({ text: 'Hexocinasa >> ', cursor: 14, gap: 'answer' });
  });

  it('cambia una tarjeta completa de tipo y conserva su id', () => {
    const result = convertNote([line('a', 'Hola >> Hello')], 'a', 'both', makeId);
    expect(result?.nodes).toEqual([line('a', 'Hola :: Hello')]);
    expect(result?.gap).toBe('complete');
  });

  it('con la respuesta abajo la pasa a una línea hija, y sin respuesta no deja una vacía', () => {
    const moved = convertNote([line('a', 'Pasos >> Primero')], 'a', 'multiline', makeId);
    expect(moved?.nodes[0]?.text).toBe('Pasos >>>');
    expect(moved?.nodes[0]?.children.map((child) => child.text)).toEqual(['Primero']);
    expect(moved?.gap).toBe('complete');
    const empty = convertNote([line('a', 'Pasos')], 'a', 'multiline', makeId);
    expect(empty?.nodes[0]?.children).toEqual([]);
    expect(empty?.gap).toBe('below');
  });

  it('quitar la tarjeta deja el texto, y una línea que no existe no hace nada', () => {
    const result = convertNote([line('a', 'Hola >> Hello')], 'a', 'none', makeId);
    expect(result).toMatchObject({ text: 'Hola: Hello', gap: 'none' });
    expect(convertNote([line('a', 'Hola')], 'z', 'forward', makeId)).toBeNull();
  });
});

describe('newlyWrittenLine', () => {
  const before = [line('a', 'Uno'), line('b', '')];

  it('es la línea vacía en la que se empezó a escribir, o la que apareció con texto', () => {
    expect(newlyWrittenLine(before, [line('a', 'Uno'), line('b', 'D')])).toBe('b');
    expect(newlyWrittenLine(before, [line('a', 'Uno', [line('c', 'Dos')]), line('b', '')])).toBe(
      'c',
    );
  });

  it('seguir escribiendo en una línea no la vuelve a contar', () => {
    expect(newlyWrittenLine([line('a', 'Un')], [line('a', 'Uno')])).toBeNull();
  });

  it('pegar varias, borrar o partir una línea en dos no cuenta', () => {
    expect(
      newlyWrittenLine(before, [line('a', 'Uno'), line('b', 'Dos'), line('c', 'Tres')]),
    ).toBeNull();
    expect(newlyWrittenLine(before, [line('b', '')])).toBeNull();
    expect(
      newlyWrittenLine([line('a', 'Uno y dos')], [line('a', 'Uno y'), line('b', 'dos')]),
    ).toBeNull();
  });
});

describe('writtenLineIds y arrivedLineIds', () => {
  const nodes = [line('a', 'Uno', [line('b', 'Dentro')]), line('c', ' ')];

  it('dicen qué líneas tienen texto, en cualquier nivel', () => {
    expect(writtenLineIds(nodes)).toEqual(['a', 'b']);
  });

  it('dicen cuáles no estaban antes, también las que cuelgan de otra', () => {
    expect(arrivedLineIds([line('c', '')], nodes)).toEqual(['a', 'b']);
    expect(arrivedLineIds([line('a', 'Uno')], nodes)).toEqual(['b', 'c']);
    expect(arrivedLineIds(nodes, [line('a', 'Cambió')])).toEqual([]);
  });
});

describe('momentChanges', () => {
  it('dice qué minutos poner y cuáles quitar para volver a un momento de antes', () => {
    expect(
      momentChanges({ a: at(1), b: at(2), c: at(3) }, { a: at(1), b: at(9), d: at(4) }),
    ).toEqual([
      ['b', at(9)],
      ['d', at(4)],
      ['c', null],
    ]);
    expect(momentChanges(undefined, undefined)).toEqual([]);
  });
});

describe('borrar una nota y regresarla', () => {
  const nodes = [line('a', 'Uno'), line('b', 'Dos', [line('c', 'Detalle')]), line('d', 'Tres')];
  const moments: MomentMap = { a: at(1), b: at(2), c: at(3), otra: at(9) };
  const note = nodes[1] as OutlineNode;

  it('se lleva los minutos de lo que cuelga y deja los demás, también los que aquí no se ven', () => {
    expect(momentsWithoutBranch(moments, note)).toEqual({ a: at(1), otra: at(9) });
    expect(momentsOfBranch(note, moments)).toEqual({ b: at(2), c: at(3) });
    expect(momentsOfBranch(note, undefined)).toEqual({});
  });

  it('regresa a su lugar', () => {
    expect(putNoteBack(removeNote(nodes, 'b'), note, 1)).toEqual(nodes);
    // Si entre tanto el apunte quedó más corto, va al final
    expect(putNoteBack([], note, 1)).toEqual([note]);
  });
});

describe('momentsAfterUndo', () => {
  it('regresa los minutos de antes y respeta los que llegaron de otro dispositivo', () => {
    const back = { nodes: [line('a', 'Uno')], moments: { a: at(1) } };
    const current = {
      nodes: [line('a', 'Uno'), line('b', 'Dos')],
      moments: { a: at(50), b: at(60), deOtroLado: at(7) },
    };
    expect(momentsAfterUndo(current, back)).toEqual({ a: at(1), deOtroLado: at(7) });
    expect(momentsAfterUndo(back, current)).toEqual(current.moments);
  });
});
