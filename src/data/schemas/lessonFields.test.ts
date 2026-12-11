import { describe, expect, it } from 'vitest';
import { newId } from '../testing/fixtures';
import { DeckSchema, NoteSchema } from './decks';
import { OutlineSchema } from './outlines';

const UUID = '3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b';
const STAMP = '2026-12-10T16:00:00.000Z';

const deck = {
  id: newId(),
  name: 'Curso',
  description: '',
  ownerId: newId(),
  origin: 'manual',
  visibility: 'private',
  isDemo: false,
  createdAt: STAMP,
};
const note = {
  id: newId(),
  deckId: newId(),
  kind: 'basic',
  front: 'a',
  back: 'b',
  tags: [],
  origin: 'imported',
  editorialStatus: 'draft',
  sourceQuote: null,
  sourceQuestionVersionId: null,
  isDemo: false,
  createdAt: STAMP,
};
const lineId = newId();
const outline = {
  id: newId(),
  ownerId: newId(),
  title: 'Clase',
  deckId: newId(),
  nodes: [{ id: lineId, text: 'x', children: [] }],
  createdAt: STAMP,
};

describe('campos de clase en los esquemas', () => {
  it('un registro sin los campos nuevos sigue siendo válido', () => {
    expect(DeckSchema.safeParse(deck).success).toBe(true);
    expect(NoteSchema.safeParse(note).success).toBe(true);
    expect(OutlineSchema.safeParse(outline).success).toBe(true);
  });

  it('uno con los campos nuevos hace ida y vuelta por JSON, como en la sincronización', () => {
    const withCourse = { ...deck, course: { blockId: UUID, lessonId: null, title: 'Anatomía' } };
    const withAt = { ...note, lessonAt: { lessonId: UUID, part: 1, seconds: 30 } };
    const withLesson = {
      ...outline,
      lesson: { lessonId: UUID, blockId: UUID, courseTitle: 'A', lessonTitle: 'B' },
      moments: { [lineId]: { part: 0, seconds: 12 } },
    };
    for (const [schema, value] of [
      [DeckSchema, withCourse],
      [NoteSchema, withAt],
      [OutlineSchema, withLesson],
    ] as const) {
      const parsed = schema.parse(value);
      expect(schema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
      expect(parsed).toMatchObject(value);
    }
  });

  it('rechaza valores mal formados y claves de más', () => {
    expect(
      DeckSchema.safeParse({ ...deck, course: { blockId: 'x', lessonId: null, title: 'a' } })
        .success,
    ).toBe(false);
    expect(
      DeckSchema.safeParse({
        ...deck,
        course: { blockId: UUID, lessonId: null, title: 'a', extra: 1 },
      }).success,
    ).toBe(false);
    expect(
      NoteSchema.safeParse({ ...note, lessonAt: { lessonId: UUID, part: -1, seconds: 3 } }).success,
    ).toBe(false);
    expect(
      NoteSchema.safeParse({ ...note, lessonAt: { lessonId: UUID, part: 0, seconds: 1.5 } })
        .success,
    ).toBe(false);
    expect(
      OutlineSchema.safeParse({ ...outline, moments: { notAnId: { part: 0, seconds: 1 } } })
        .success,
    ).toBe(false);
    expect(
      OutlineSchema.safeParse({ ...outline, moments: { [lineId]: { part: 0, seconds: -1 } } })
        .success,
    ).toBe(false);
  });
});
