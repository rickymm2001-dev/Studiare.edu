import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { EnarmDb } from '../db/database';
import { createDexieRepositories } from '../repos/dexie/createRepositories';
import { freshDb, makeUser, newId } from '../testing/fixtures';
import { knownNotes, saveLessonNotes } from './lessonNotes';
import { ensureLessonOutline, type LessonContext } from './lessonStudy';
import { saveOutline } from './outlines';

const openDbs: EnarmDb[] = [];
afterEach(async () => {
  await Promise.all(openDbs.splice(0).map((db) => db.delete()));
});

const ctx: LessonContext = {
  lessonId: '3f2b8c1e-5a4d-4e7f-9b1a-2c3d4e5f6a7b',
  blockId: '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  courseTitle: 'Anatomía 1',
  lessonTitle: 'Plexo braquial',
  subjectName: 'Anatomía',
};
const line = (text: string, id = newId()) => ({ id, text, children: [] });

async function setup() {
  const db = freshDb('real');
  openDbs.push(db);
  const api = { repos: createDexieRepositories(db) };
  const user = makeUser();
  const outline = await ensureLessonOutline(api, user, ctx);
  const stored = async () =>
    (await api.repos.outlines.get(outline.id))?.nodes.map((node) => node.text);
  return { api, user, outline, stored };
}

describe('saveLessonNotes', () => {
  it('una línea vacía en un apunte vacío no escribe nada', async () => {
    const { api, user, outline } = await setup();
    const known = knownNotes(outline);
    expect(await saveLessonNotes(api, user, outline.id, known, [line('')])).toBeNull();
    expect((await api.repos.outlines.get(outline.id))?.updatedAt).toBe(outline.updatedAt);
  });

  it('si lo guardado cambió, conserva las dos versiones y sigue juntándolas', async () => {
    const { api, user, outline, stored } = await setup();
    const known = knownNotes(outline);
    const typed = line('Escrito aquí');
    await saveOutline(
      api,
      user,
      { outlineId: outline.id, nodes: [line('Llegó de la nube')] },
      new Date('2026-12-21T10:00:00.000Z'),
    );
    await saveLessonNotes(api, user, outline.id, known, [typed]);
    expect(await stored()).toEqual(['Llegó de la nube', 'Escrito aquí']);
    await saveLessonNotes(api, user, outline.id, known, [{ ...typed, text: 'Escrito aquí, más' }]);
    expect(await stored()).toEqual(['Llegó de la nube', 'Escrito aquí, más']);
    expect(known.behind).toBe(true);
  });

  it('la misma línea cambiada en los dos lados se guarda dos veces, sin copias de más', async () => {
    const { api, user, outline, stored } = await setup();
    const known = knownNotes(outline);
    const shared = line('Base');
    await saveLessonNotes(api, user, outline.id, known, [shared]);
    await saveOutline(
      api,
      user,
      { outlineId: outline.id, nodes: [{ ...shared, text: 'Otro lado' }] },
      new Date(Date.now() + 1000),
    );
    await saveLessonNotes(api, user, outline.id, known, [{ ...shared, text: 'Mi lado' }]);
    await saveLessonNotes(api, user, outline.id, known, [{ ...shared, text: 'Mi lado largo' }]);
    expect(await stored()).toEqual(['Otro lado', 'Mi lado largo']);
  });
});
