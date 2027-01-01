import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { OutlineSchema } from '../schemas/outlines';
import { DeckSchema, NoteSchema } from '../schemas/decks';
import type { EnarmDb } from '../db/database';
import { createDexieRepositories } from '../repos/dexie/createRepositories';
import { emptySyncState } from '../schemas/sync';
import { freshDb, makeUser, newId } from '../testing/fixtures';
import { deleteManualDeck } from './manualDecks';
import { saveOutline } from './outlines';
import {
  ensureCourseDecks,
  ensureLessonOutline,
  findLessonStudy,
  lessonStudyIds,
  queueQuizMistakes,
  saveLessonCard,
  setMoment,
  undoQuizMistakes,
  type LessonContext,
  type QuizMistake,
} from './lessonStudy';

const openDbs: EnarmDb[] = [];
afterEach(async () => {
  await Promise.all(openDbs.splice(0).map((db) => db.delete()));
});

function setup() {
  const db = freshDb('real');
  openDbs.push(db);
  return { api: { repos: createDexieRepositories(db) } };
}

const NOW = new Date('2026-12-10T16:00:00.000Z');
const ctx: LessonContext = {
  lessonId: '3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b',
  blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  courseTitle: 'Anatomía 1',
  lessonTitle: 'Plexo braquial',
  subjectName: 'Anatomía',
};
const mistake = (id: string, extra: Partial<QuizMistake> = {}): QuizMistake => ({
  questionId: id,
  prompt: '¿Qué nervio inerva el deltoides?',
  options: ['Axilar', 'Radial', 'Mediano'],
  correctText: 'Axilar',
  explanation: 'Sale del fascículo posterior.',
  ...extra,
});
const quiz = { id: 'q1', title: 'Cuestionario del plexo' };

describe('lessonStudy', () => {
  it('los IDs fijos son iguales en dos dispositivos y distintos por dueño', () => {
    const a = lessonStudyIds('owner-1', ctx);
    expect(lessonStudyIds('owner-1', ctx)).toEqual(a);
    expect(lessonStudyIds('owner-2', ctx)).not.toEqual(a);
    expect(new Set(Object.values(a)).size).toBe(4);
  });

  it('dos dispositivos con la misma cuenta llegan a los mismos registros', async () => {
    const user = makeUser();
    const one = setup();
    const two = setup();
    await one.api.repos.syncState.put(emptySyncState(user.id, 'auth-1'));
    await two.api.repos.syncState.put(emptySyncState(user.id, 'auth-1'));
    const a = await ensureCourseDecks(one.api, user, ctx, NOW);
    const b = await ensureCourseDecks(two.api, user, ctx, NOW);
    expect(a).toEqual(b);
    expect(a.lessonDeckId).toBe(lessonStudyIds('auth-1', ctx).lessonDeckId);
    const ids = (await one.api.repos.decks.list()).map((deck) => deck.id).sort();
    expect((await two.api.repos.decks.list()).map((deck) => deck.id).sort()).toEqual(ids);
  });

  it('crea la raíz, el mazo del curso y el de la clase, y repetir no duplica', async () => {
    const { api } = setup();
    const user = makeUser();
    const first = await ensureCourseDecks(api, user, ctx, NOW);
    const again = await ensureCourseDecks(api, user, ctx, new Date(NOW.getTime() + 1000));
    expect(again).toEqual(first);
    const decks = await api.repos.decks.list();
    expect(decks).toHaveLength(3);
    for (const entry of decks) expect(DeckSchema.safeParse(entry).success).toBe(true);
    const course = decks.find((deck) => deck.id === first.courseDeckId);
    const lesson = decks.find((deck) => deck.id === first.lessonDeckId);
    expect(course).toMatchObject({
      name: 'Anatomía 1',
      course: { blockId: ctx.blockId, lessonId: null },
    });
    expect(lesson).toMatchObject({
      parentId: first.courseDeckId,
      course: { lessonId: ctx.lessonId },
    });
    // Lo que ya existe no se reescribe
    expect(lesson?.updatedAt).toBe(NOW.toISOString());
  });

  it('revive un mazo borrado con el mismo ID', async () => {
    const { api } = setup();
    const user = makeUser();
    const { lessonDeckId } = await ensureCourseDecks(api, user, ctx, NOW);
    const deck = await api.repos.decks.get(lessonDeckId);
    if (!deck) throw new Error('falta el mazo');
    await api.repos.decks.put({
      ...deck,
      deletedAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    await ensureCourseDecks(api, user, ctx, new Date(NOW.getTime() + 5));
    expect((await api.repos.decks.get(lessonDeckId))?.name).toBe('Plexo braquial');
    expect(await api.repos.decks.listAll()).toHaveLength(3);
  });

  it('crea el apunte de la clase una sola vez, con materia libre y datos de la clase', async () => {
    const { api } = setup();
    const user = makeUser();
    const outline = await ensureLessonOutline(api, user, ctx, NOW);
    const again = await ensureLessonOutline(api, user, ctx, new Date(NOW.getTime() + 9));
    expect(again).toEqual(outline);
    expect(OutlineSchema.safeParse(outline).success).toBe(true);
    expect(outline).toMatchObject({
      subject: { kind: 'free', name: 'Anatomía' },
      lesson: { lessonId: ctx.lessonId, lessonTitle: 'Plexo braquial' },
    });
    expect(await api.repos.outlines.listAll()).toHaveLength(1);
    expect(outline.deckId).toBe(lessonStudyIds(user.id, ctx).lessonDeckId);
  });

  it('una clase con el título más largo que admite el panel también tiene su apunte', async () => {
    const { api } = setup();
    const lessonTitle = 'Regulación de la glucólisis '.repeat(6).slice(0, 160);
    const outline = await ensureLessonOutline(api, makeUser(), { ...ctx, lessonTitle }, NOW);
    expect(OutlineSchema.safeParse(outline).success).toBe(true);
    expect(lessonTitle.startsWith(outline.title)).toBe(true);
    expect(outline.lesson?.lessonTitle).toBe(lessonTitle);
  });

  // El apunte pudo nacer antes de que este navegador supiera la cuenta. La clave del dueño cambia y con ella el ID
  it('el apunte escrito antes de conocer la cuenta sigue siendo el de la clase al volver', async () => {
    const { api } = setup();
    const user = makeUser();
    const first = await ensureLessonOutline(api, user, ctx, NOW);
    const nodes = [{ id: newId(), text: 'La glucólisis ocurre en el citosol', children: [] }];
    const { outline: written } = await saveOutline(api, user, { outlineId: first.id, nodes }, NOW);
    await api.repos.syncState.put(emptySyncState(user.id, 'auth-1'));
    expect(await ensureLessonOutline(api, user, ctx, NOW)).toEqual(written);

    // También si al volver ya se había creado el vacío de la cuenta, como pasaba antes de este arreglo
    const empty = {
      ...first,
      id: lessonStudyIds('auth-1', ctx).outlineId,
      createdAt: new Date(NOW.getTime() + 9).toISOString(),
    };
    await api.repos.outlines.put(empty);
    expect(await ensureLessonOutline(api, user, ctx, NOW)).toEqual(written);
    expect((await findLessonStudy(api, user, ctx)).outlineId).toBe(written.id);

    // Con texto en el de la cuenta manda ese, y el otro se queda como está
    const own = [{ id: newId(), text: 'Escrito después', children: [] }];
    await saveOutline(api, user, { outlineId: empty.id, nodes: own }, NOW);
    expect((await ensureLessonOutline(api, user, ctx, NOW)).id).toBe(empty.id);
    expect(await api.repos.outlines.get(written.id)).toEqual(written);
  });

  it('el apunte recuperado cuyo mazo se borró pasa al mazo de la clase y se puede guardar', async () => {
    const { api } = setup();
    const user = makeUser();
    const first = await ensureLessonOutline(api, user, ctx, NOW);
    const nodes = [
      { id: newId(), text: 'La glucólisis ocurre en el citosol', children: [] },
      { id: newId(), text: 'Glucólisis :: Citosol', children: [] },
    ];
    await saveOutline(api, user, { outlineId: first.id, nodes }, NOW);
    const cardIds = (await api.repos.cards.listAll()).map((card) => card.id).sort();
    expect(cardIds.length).toBeGreaterThan(0);
    await api.repos.syncState.put(emptySyncState(user.id, 'auth-1'));
    // Mis cursos sale repetido y el alumno borra el viejo, con todo lo que cuelga de él
    await deleteManualDeck(api, user, lessonStudyIds(user.id, ctx).rootDeckId, NOW);

    const later = new Date(NOW.getTime() + 1000);
    const opened = await ensureLessonOutline(api, user, ctx, later);
    const { lessonDeckId } = lessonStudyIds('auth-1', ctx);
    expect(opened).toMatchObject({ id: first.id, deckId: lessonDeckId, nodes });
    expect(await ensureLessonOutline(api, user, ctx, later)).toEqual(opened);

    const more = [...nodes, { id: newId(), text: 'Y no usa oxígeno', children: [] }];
    const { outline } = await saveOutline(
      api,
      user,
      { outlineId: opened.id, nodes: more, expectedUpdatedAt: opened.updatedAt },
      later,
    );
    expect(outline.nodes).toEqual(more);
    // Ni apuntes ni tarjetas de más, y las tarjetas siguen con su ID en el mazo vigente
    expect(await api.repos.outlines.listAll()).toHaveLength(1);
    const cards = await api.repos.cards.listAll();
    expect(cards.map((card) => card.id).sort()).toEqual(cardIds);
    expect(cards.every((card) => card.deckId === lessonDeckId && !card.deletedAt)).toBe(true);
  });

  it('no toma como suyo el apunte de otra clase, de otro alumno ni uno borrado', async () => {
    const { api } = setup();
    const user = makeUser();
    const other = makeUser();
    const nodes = [{ id: newId(), text: 'Otra cosa', children: [] }];
    const write = async (owner: typeof user, lessonId: string) => {
      const { id } = await ensureLessonOutline(api, owner, { ...ctx, lessonId }, NOW);
      return (await saveOutline(api, owner, { outlineId: id, nodes }, NOW)).outline;
    };
    await write(user, '11111111-1111-4111-8111-111111111111');
    await write(other, ctx.lessonId);
    const gone = await write(user, ctx.lessonId);
    await api.repos.outlines.put({ ...gone, deletedAt: NOW.toISOString() });
    await api.repos.syncState.put(emptySyncState(user.id, 'auth-1'));
    const outline = await ensureLessonOutline(api, user, ctx, NOW);
    expect(outline.id).toBe(lessonStudyIds('auth-1', ctx).outlineId);
    expect(outline.nodes).toEqual([]);
  });

  it('el apunte vacío nace con la fecha más vieja, para que nunca pise al de la nube', async () => {
    const { api } = setup();
    const outline = await ensureLessonOutline(api, makeUser(), ctx, NOW);
    expect(outline.updatedAt).toBe('1970-01-01T00:00:00.000Z');
    expect(outline.createdAt).toBe(NOW.toISOString());
  });

  it('guarda una tarjeta con su minuto y etiquetada con la materia', async () => {
    const { api } = setup();
    const user = makeUser();
    const result = await saveLessonCard(
      api,
      user,
      ctx,
      { kind: 'basic', front: 'Frente', back: 'Reverso' },
      { part: 1, seconds: 125.7 },
      NOW,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(NoteSchema.safeParse(result.note).success).toBe(true);
    expect(result.note.lessonAt).toEqual({ lessonId: ctx.lessonId, part: 1, seconds: 125 });
    expect(result.note.tags.some((tag) => tag.startsWith('Materia::'))).toBe(true);
    expect(await api.repos.cards.list()).toHaveLength(1);
    const without = await saveLessonCard(
      api,
      user,
      ctx,
      { kind: 'basic', front: 'a', back: 'b' },
      null,
      NOW,
    );
    expect(without.ok && without.note.lessonAt).toBeUndefined();
    const bad = await saveLessonCard(
      api,
      user,
      ctx,
      { kind: 'basic', front: ' ', back: 'b' },
      null,
      NOW,
    );
    expect(bad).toEqual({ ok: false, error: 'empty_front' });
  });

  it('guarda y quita minutos, y los poda al guardar el texto del apunte', async () => {
    const { api } = setup();
    const user = makeUser();
    const outline = await ensureLessonOutline(api, user, ctx, NOW);
    const lineA = newId();
    const lineB = newId();
    const saved = await saveOutline(
      api,
      user,
      {
        outlineId: outline.id,
        nodes: [
          { id: lineA, text: 'Uno', children: [] },
          { id: lineB, text: 'Dos', children: [] },
        ],
      },
      new Date(NOW.getTime() + 10),
    );
    await setMoment(
      api,
      user,
      outline.id,
      lineA,
      { part: 1, seconds: 30 },
      new Date(NOW.getTime() + 20),
    );
    await setMoment(
      api,
      user,
      outline.id,
      lineB,
      { part: 1, seconds: 5 },
      new Date(NOW.getTime() + 30),
    );
    // Una línea que no existe no deja minuto
    await setMoment(
      api,
      user,
      outline.id,
      newId(),
      { part: 1, seconds: 1 },
      new Date(NOW.getTime() + 40),
    );
    let stored = await api.repos.outlines.get(outline.id);
    expect(stored?.moments).toEqual({
      [lineA]: { part: 1, seconds: 30 },
      [lineB]: { part: 1, seconds: 5 },
    });
    expect(OutlineSchema.safeParse(stored).success).toBe(true);

    await saveOutline(
      api,
      user,
      { outlineId: outline.id, nodes: [{ id: lineA, text: 'Uno', children: [] }] },
      new Date(NOW.getTime() + 50),
    );
    stored = await api.repos.outlines.get(outline.id);
    expect(stored?.moments).toEqual({ [lineA]: { part: 1, seconds: 30 } });

    await setMoment(api, user, outline.id, lineA, null, new Date(NOW.getTime() + 60));
    stored = await api.repos.outlines.get(outline.id);
    expect(stored?.moments).toBeUndefined();
    expect(saved.outline.moments).toBeUndefined();
  });

  it('setMoment rechaza apuntes ajenos o que no existen', async () => {
    const { api } = setup();
    const user = makeUser();
    const outline = await ensureLessonOutline(api, user, ctx, NOW);
    await expect(setMoment(api, makeUser(), outline.id, newId(), null)).rejects.toThrow();
    await expect(setMoment(api, user, newId(), newId(), null)).rejects.toThrow();
  });

  it('una tarjeta por falla, sin duplicar al repetir', async () => {
    const { api } = setup();
    const user = makeUser();
    const first = await queueQuizMistakes(
      api,
      user,
      ctx,
      quiz,
      [mistake('p1'), mistake('p2'), mistake('p1')],
      NOW,
    );
    expect(first.created).toHaveLength(2);
    const again = await queueQuizMistakes(
      api,
      user,
      ctx,
      quiz,
      [mistake('p1'), mistake('p2')],
      NOW,
    );
    expect(again.created).toEqual([]);
    const notes = await api.repos.notes.list();
    expect(notes).toHaveLength(2);
    expect(await api.repos.cards.list()).toHaveLength(2);
    const note = notes.find((entry) => entry.sourceGuid === 'quiz:p1');
    if (!note) throw new Error('falta la nota');
    expect(NoteSchema.safeParse(note).success).toBe(true);
    expect(note).toMatchObject({
      kind: 'basic',
      origin: 'imported',
      sourceTitle: 'Cuestionario del plexo',
      deckId: lessonStudyIds(user.id, ctx).lessonDeckId,
    });
    expect(note.kind === 'basic' && note.front).toContain('A. Axilar');
    expect(note.kind === 'basic' && note.back).toContain('Sale del fascículo posterior');
    expect(await queueQuizMistakes(api, user, ctx, quiz, [], NOW)).toEqual({ created: [] });
    // Una pregunta sin enunciado no se vuelve tarjeta
    expect(
      (await queueQuizMistakes(api, user, ctx, quiz, [mistake('p3', { prompt: ' ' })], NOW))
        .created,
    ).toEqual([]);
    // Un completar sin opciones sale solo con el enunciado
    const open = await queueQuizMistakes(
      api,
      user,
      ctx,
      quiz,
      [mistake('p4', { options: [], explanation: '' })],
      NOW,
    );
    expect(open.created).toHaveLength(1);
  });

  it('deshacer quita las tarjetas con marca de borrado y reintentar las revive con los mismos IDs', async () => {
    const { api } = setup();
    const user = makeUser();
    const { created } = await queueQuizMistakes(api, user, ctx, quiz, [mistake('p1')], NOW);
    // Una nota ajena, que deshacer no debe tocar
    const other = await saveLessonCard(
      api,
      user,
      ctx,
      { kind: 'basic', front: 'a', back: 'b' },
      null,
      NOW,
    );
    await undoQuizMistakes(
      api,
      user,
      [...created, ...created, newId(), other.ok ? other.note.id : ''],
      new Date(NOW.getTime() + 100),
    );
    const noteId = created[0] ?? '';
    expect((await api.repos.notes.getRaw(noteId))?.deletedAt).toBeTruthy();
    expect(
      (await api.repos.cards.listAll()).find((card) => card.noteId === noteId)?.deletedAt,
    ).toBeTruthy();
    expect(await api.repos.notes.list()).toHaveLength(1);
    // Deshacer dos veces no hace nada más
    await undoQuizMistakes(api, user, created, new Date(NOW.getTime() + 200));

    const again = await queueQuizMistakes(
      api,
      user,
      ctx,
      quiz,
      [mistake('p1')],
      new Date(NOW.getTime() + 300),
    );
    expect(again.created).toEqual(created);
    expect(
      (await api.repos.notes.listAll()).filter((note) => note.sourceGuid === 'quiz:p1'),
    ).toHaveLength(1);
    expect(
      (await api.repos.cards.list()).filter((card) => card.noteId === created[0]),
    ).toHaveLength(1);
  });

  it('deshacer no toca tarjetas de otro alumno', async () => {
    const { api } = setup();
    const user = makeUser();
    const { created } = await queueQuizMistakes(api, user, ctx, quiz, [mistake('p1')], NOW);
    await undoQuizMistakes(api, makeUser(), created, NOW);
    expect(await api.repos.notes.list()).toHaveLength(1);
  });

  it('findLessonStudy no crea nada y cuenta lo que hay', async () => {
    const { api } = setup();
    const user = makeUser();
    expect(await findLessonStudy(api, user, ctx)).toEqual({
      outlineId: null,
      deckId: null,
      cardCount: 0,
      noteLines: 0,
    });
    expect(await api.repos.decks.listAll()).toHaveLength(0);
    await ensureLessonOutline(api, user, ctx, NOW);
    // Un apunte recién abierto no cuenta como escrito
    expect(await findLessonStudy(api, user, ctx)).toMatchObject({ cardCount: 0, noteLines: 0 });
    const outline = await api.repos.outlines.get(lessonStudyIds(user.id, ctx).outlineId);
    if (!outline) throw new Error('falta el apunte');
    await api.repos.outlines.put({
      ...outline,
      nodes: [
        {
          id: '01J0000000000000000000000A',
          text: 'Glucólisis',
          children: [{ id: '01J0000000000000000000000B', text: 'Citosol', children: [] }],
        },
        { id: '01J0000000000000000000000C', text: '  ', children: [] },
      ],
    });
    expect(await findLessonStudy(api, user, ctx)).toMatchObject({ noteLines: 2 });
    await queueQuizMistakes(api, user, ctx, quiz, [mistake('p1')], NOW);
    await saveLessonCard(api, user, ctx, { kind: 'basic', front: 'a', back: 'b' }, null, NOW);
    const found = await findLessonStudy(api, user, ctx);
    expect(found.cardCount).toBe(2);
    expect(found.outlineId).toBe(lessonStudyIds(user.id, ctx).outlineId);
    expect(found.deckId).toBe(lessonStudyIds(user.id, ctx).lessonDeckId);
  });
});
