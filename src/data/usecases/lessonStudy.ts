// Estudio alrededor de una clase (Clase como centro, docs/CLASE_COMO_CENTRO.md). Cada clase tiene sus
// mazos, su apunte y sus tarjetas, todo con IDs fijos que salen de la clave del dueño (la misma de Mis
// errores, errorOwnerKey), así dos dispositivos llegan al mismo registro y repetir no duplica.
//
//   Mis cursos (raíz) > mazo del curso (blockId) > mazo de la clase (lessonId) + apunte de la clase
//
// Lo que cambia respecto al contrato del documento es que cada función recibe api y user primero,
// como el resto de los casos de uso, porque sin ellos no hay base ni clave de dueño.
import { stableUlid } from '@/demo/stableId';
import { hasWrittenText } from '../../engines/outlineMerge';
import { pruneMoments, withMoment, type LessonMoment } from '../../engines/lessonMoments';
import { subjectTags, type OutlineSubject } from '../../engines/outline';
import { OUTLINE_LIMITS } from '../../engines/outlineLimits';
import type { DataApi } from '../context';
import { isLive, type Card, type Deck, type Note } from '../schemas/decks';
import type { Outline } from '../schemas/outlines';
import type { User } from '../schemas/people';
import { errorOwnerKey, errorOwnerKeys } from './errorCards';
import {
  cardOrdinals,
  FIELD_MAX,
  manualNoteOf,
  reconcileCards,
  validateDraft,
  contentOf,
  type DraftError,
  type NoteDraft,
} from './manualDecks';
import { moveOutline, withOutlineLock } from './outlines';

type Api = Pick<DataApi, 'repos'>;
type Actor = Pick<User, 'id'>;

/** Nombre del mazo raíz donde cuelgan los cursos */
export const COURSES_ROOT_DECK_NAME = 'Mis cursos';

/** Prefijo de sourceGuid de las tarjetas que salen de una falla de cuestionario */
export const QUIZ_GUID_PREFIX = 'quiz:';

/** Momento fijo de los IDs. Lo que cambia entre alumnos y clases es la parte aleatoria */
const ID_TIME = Date.UTC(2026, 11, 10);

export interface LessonContext {
  lessonId: string;
  blockId: string;
  courseTitle: string;
  lessonTitle: string;
  /** Materia libre del apunte, sus tarjetas salen etiquetadas con ella */
  subjectName: string;
}

export type { LessonMoment };

/** Los IDs fijos de lo que el alumno tiene de una clase */
export function lessonStudyIds(
  ownerKey: string,
  ctx: Pick<LessonContext, 'blockId' | 'lessonId'>,
): { rootDeckId: string; courseDeckId: string; lessonDeckId: string; outlineId: string } {
  return {
    rootDeckId: stableUlid(`lesson-root|${ownerKey}`, ID_TIME),
    courseDeckId: stableUlid(`lesson-course|${ownerKey}|${ctx.blockId}`, ID_TIME),
    lessonDeckId: stableUlid(`lesson-deck|${ownerKey}|${ctx.lessonId}`, ID_TIME),
    outlineId: stableUlid(`lesson-outline|${ownerKey}|${ctx.lessonId}`, ID_TIME),
  };
}

const quizNoteId = (ownerKey: string, lessonId: string, questionId: string) =>
  stableUlid(`lesson-quiz-note|${ownerKey}|${lessonId}|${questionId}`, ID_TIME);
const quizCardId = (ownerKey: string, lessonId: string, questionId: string) =>
  stableUlid(`lesson-quiz-card|${ownerKey}|${lessonId}|${questionId}`, ID_TIME);

const clip = (text: string, max: number) => text.trim().slice(0, max);

const subjectOf = (ctx: Pick<LessonContext, 'subjectName'>): OutlineSubject => ({
  kind: 'free',
  name: ctx.subjectName,
});

/** Crea el mazo con ese ID, o lo revive si estaba borrado. Uno vivo no se toca */
async function ensureDeck(
  api: Api,
  user: Actor,
  wanted: Pick<Deck, 'id' | 'name' | 'parentId' | 'course'>,
  now: Date,
): Promise<Deck> {
  const found = await api.repos.decks.getRaw(wanted.id);
  const stamp = now.toISOString();
  if (found && isLive(found)) return found;
  return api.repos.decks.put({
    ...(found ?? {}),
    ...wanted,
    description: found?.description ?? '',
    ownerId: user.id,
    origin: 'manual',
    visibility: 'private',
    isDemo: false,
    createdAt: found?.createdAt ?? stamp,
    updatedAt: stamp,
    deletedAt: null,
  });
}

/** Mis cursos, el mazo del curso y el de la clase. Repetir no crea nada */
export async function ensureCourseDecks(
  api: Api,
  user: Actor,
  ctx: LessonContext,
  now: Date = new Date(),
): Promise<{ courseDeckId: string; lessonDeckId: string }> {
  const ids = lessonStudyIds(await errorOwnerKey(api, user.id), ctx);
  await ensureDeck(
    api,
    user,
    { id: ids.rootDeckId, name: COURSES_ROOT_DECK_NAME, parentId: null },
    now,
  );
  await ensureDeck(
    api,
    user,
    {
      id: ids.courseDeckId,
      name: clip(ctx.courseTitle, 120),
      parentId: ids.rootDeckId,
      course: { blockId: ctx.blockId, lessonId: null, title: clip(ctx.courseTitle, 200) },
    },
    now,
  );
  await ensureDeck(
    api,
    user,
    {
      id: ids.lessonDeckId,
      name: clip(ctx.lessonTitle, 120),
      parentId: ids.courseDeckId,
      course: { blockId: ctx.blockId, lessonId: ctx.lessonId, title: clip(ctx.lessonTitle, 200) },
    },
    now,
  );
  return { courseDeckId: ids.courseDeckId, lessonDeckId: ids.lessonDeckId };
}

/**
 * Un apunte con texto de esa clase que nació con otra clave de dueño, en este dispositivo antes de saber la cuenta o
 * en otro. Se reconoce por su clase y no por su ID. Si hay varios, el más antiguo, igual en todos los dispositivos
 */
async function writtenLessonOutline(
  api: Api,
  user: Actor,
  lessonId: string,
): Promise<Outline | undefined> {
  const written = (await api.repos.outlines.list()).filter(
    (outline) =>
      outline.ownerId === user.id &&
      outline.lesson?.lessonId === lessonId &&
      hasWrittenText(outline.nodes),
  );
  return written.sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  )[0];
}

/**
 * El apunte de la clase, con materia libre y colgado del mazo de la clase. Repetir no crea nada. Si el de la cuenta
 * no tiene texto y hay otro de la misma clase que sí, se abre ese. Si el mazo del recuperado ya no existe, pasa al de la clase, porque sin mazo no se puede
 * guardar. Nada se borra
 */
export async function ensureLessonOutline(
  api: Api,
  user: Actor,
  ctx: LessonContext,
  now: Date = new Date(),
): Promise<Outline> {
  const { lessonDeckId } = await ensureCourseDecks(api, user, ctx, now);
  const { outlineId } = lessonStudyIds(await errorOwnerKey(api, user.id), ctx);
  const outline = await withOutlineLock(outlineId, async () => {
    const found = await api.repos.outlines.getRaw(outlineId);
    const live = found && isLive(found) ? found : undefined;
    if (live && hasWrittenText(live.nodes)) return live;
    const written = await writtenLessonOutline(api, user, ctx.lessonId);
    if (written) return written;
    if (live) return live;
    const stamp = now.toISOString();
    // Uno borrado revive sin líneas ni minutos. Si las líneas vuelven, sus notas reviven por ID
    return api.repos.outlines.put({
      id: outlineId,
      ownerId: user.id,
      // El título de una clase puede ser más largo que el de un apunte
      title: clip(ctx.lessonTitle, OUTLINE_LIMITS.maxTitleLength),
      deckId: lessonDeckId,
      subject: subjectOf(ctx),
      nodes: [],
      lesson: {
        lessonId: ctx.lessonId,
        blockId: ctx.blockId,
        courseTitle: clip(ctx.courseTitle, 200),
        lessonTitle: clip(ctx.lessonTitle, 200),
      },
      createdAt: found?.createdAt ?? stamp,
      // Vacío lleva la fecha más vieja posible. Así, si este apunte ya existe en la nube y todavía no
      // baja, lo de la nube gana. La fecha real llega con la primera línea que escriba el alumno
      updatedAt: new Date(0).toISOString(),
      deletedAt: null,
    });
  });
  // Fuera del candado del apunte de la cuenta, porque moveOutline toma el del recuperado
  if (outline.id === outlineId || (await api.repos.decks.get(outline.deckId))) return outline;
  return (await moveOutline(api, user, outline.id, lessonDeckId, now)).outline;
}

export type SaveResult = { ok: true; note: Note } | { ok: false; error: DraftError };

/** Guarda una tarjeta nueva en el mazo de la clase, con el minuto donde nació si lo hay */
export async function saveLessonCard(
  api: Api,
  user: Actor,
  ctx: LessonContext,
  draft: NoteDraft,
  at: LessonMoment | null,
  now: Date = new Date(),
): Promise<SaveResult> {
  const error = validateDraft(draft);
  if (error) return { ok: false, error };
  const { lessonDeckId } = await ensureCourseDecks(api, user, ctx, now);
  const stamp = now.toISOString();
  const base = manualNoteOf({
    deckId: lessonDeckId,
    draft,
    tags: subjectTags(subjectOf(ctx)),
    outline: null,
    stamp,
  });
  const note: Note = at
    ? {
        ...base,
        lessonAt: {
          lessonId: ctx.lessonId,
          part: Math.max(0, Math.floor(at.part)),
          seconds: Math.max(0, Math.floor(at.seconds)),
        },
      }
    : base;
  await api.repos.notes.put(note);
  await api.repos.cards.putMany(reconcileCards(note, cardOrdinals(draft), [], false, stamp));
  return { ok: true, note };
}

/** Pone o quita (null) el minuto de una línea del apunte. Una línea que no existe no guarda nada */
export async function setMoment(
  api: Api,
  user: Actor,
  outlineId: string,
  nodeId: string,
  at: LessonMoment | null,
  now: Date = new Date(),
): Promise<void> {
  await withOutlineLock(outlineId, async () => {
    const outline = await api.repos.outlines.get(outlineId);
    if (!outline) throw new Error('No se encontró el apunte');
    if (outline.ownerId !== user.id)
      throw new Error('Solo puedes cambiar los apuntes que escribiste tú');
    const next = pruneMoments(withMoment(outline.moments, nodeId, at), outline.nodes);
    if (JSON.stringify(next ?? null) === JSON.stringify(outline.moments ?? null)) return;
    const { moments: _old, ...rest } = outline;
    await api.repos.outlines.put({
      ...rest,
      ...(next ? { moments: next } : {}),
      updatedAt: now.toISOString(),
    });
  });
}

/** Lo que se necesita de una pregunta fallada para armar su tarjeta. La correcta ya viene calificada */
export interface QuizMistake {
  questionId: string;
  prompt: string;
  /** Texto de cada opción, en el orden en que se mostraron. Vacío en una pregunta de completar */
  options: readonly string[];
  /** La respuesta correcta como texto */
  correctText: string;
  explanation: string;
}

const letter = (index: number) => String.fromCharCode(65 + index);

function mistakeDraft(mistake: QuizMistake): NoteDraft {
  const options = mistake.options.map((text, index) => `${letter(index)}. ${text}`);
  const front = [mistake.prompt.trim(), ...(options.length > 0 ? ['', ...options] : [])].join('\n');
  const back = [
    mistake.correctText.trim(),
    ...(mistake.explanation.trim() ? ['', mistake.explanation.trim()] : []),
  ].join('\n');
  return { kind: 'basic', front: clip(front, FIELD_MAX), back: clip(back, FIELD_MAX) };
}

/**
 * Una tarjeta básica por pregunta fallada en el mazo de la clase. Los IDs son fijos, así reintentar o
 * fallar la misma pregunta otra vez no duplica nada. Una tarjeta que el alumno borró revive con su
 * historial. Devuelve los IDs de las notas que quedaron nuevas o revividas
 */
export async function queueQuizMistakes(
  api: Api,
  user: Actor,
  ctx: LessonContext,
  quiz: { id: string; title: string },
  mistakes: readonly QuizMistake[],
  now: Date = new Date(),
): Promise<{ created: string[] }> {
  const seen = new Set<string>();
  const unique = mistakes.filter((mistake) => {
    if (seen.has(mistake.questionId)) return false;
    seen.add(mistake.questionId);
    // Sin enunciado o sin respuesta no hay tarjeta que valga
    if (mistake.prompt.trim() === '' || mistake.correctText.trim() === '') return false;
    return validateDraft(mistakeDraft(mistake)) === null;
  });
  if (unique.length === 0) return { created: [] };

  const { lessonDeckId } = await ensureCourseDecks(api, user, ctx, now);
  const ownerKey = await errorOwnerKey(api, user.id);
  const tags = subjectTags(subjectOf(ctx));
  const created: string[] = [];
  const notes: Note[] = [];
  const cards: Card[] = [];
  let offset = 0;
  for (const mistake of unique) {
    const noteId = quizNoteId(ownerKey, ctx.lessonId, mistake.questionId);
    const cardId = quizCardId(ownerKey, ctx.lessonId, mistake.questionId);
    const [note, card] = await Promise.all([
      api.repos.notes.getRaw(noteId),
      api.repos.cards.getRaw(cardId),
    ]);
    if (note && isLive(note) && card && isLive(card)) continue;
    // Un milisegundo de diferencia por tarjeta conserva el orden en que se fallaron
    const stamp = new Date(now.getTime() + offset).toISOString();
    offset += 1;
    const draft = mistakeDraft(mistake);
    notes.push({
      ...contentOf(draft),
      id: noteId,
      deckId: lessonDeckId,
      tags: [...tags],
      origin: 'imported',
      editorialStatus: 'draft',
      sourceQuote: null,
      sourceQuestionVersionId: null,
      sourceGuid: `${QUIZ_GUID_PREFIX}${mistake.questionId}`.slice(0, 200),
      sourceTitle: clip(quiz.title, 200) || null,
      isDemo: false,
      createdAt: note?.createdAt ?? stamp,
      updatedAt: stamp,
      deletedAt: null,
    });
    cards.push({
      id: cardId,
      noteId,
      deckId: lessonDeckId,
      ordinal: 0,
      createdAt: card?.createdAt ?? stamp,
      updatedAt: stamp,
      deletedAt: null,
    });
    created.push(noteId);
  }
  // La nota primero y la carta después. Si se corta entre las dos, el siguiente intento la completa
  if (notes.length > 0) await api.repos.notes.putMany(notes);
  if (cards.length > 0) await api.repos.cards.putMany(cards);
  return { created };
}

/**
 * Deshace queueQuizMistakes. Borra con marca de borrado, igual que el editor de mazos, así los
 * eventos de repaso quedan intactos en la bitácora y, si la falla se repite, la tarjeta revive con su
 * historial. Solo toca tarjetas que salieron de un cuestionario y son del alumno
 */
export async function undoQuizMistakes(
  api: Api,
  user: Actor,
  noteIds: readonly string[],
  now: Date = new Date(),
): Promise<void> {
  const stamp = now.toISOString();
  for (const noteId of new Set(noteIds)) {
    const note = await api.repos.notes.getRaw(noteId);
    if (!note || !isLive(note)) continue;
    if (note.sourceGuid?.startsWith(QUIZ_GUID_PREFIX) !== true) continue;
    const deck = await api.repos.decks.getRaw(note.deckId);
    if (deck?.ownerId !== user.id) continue;
    const cards = (await api.repos.cards.listAllForNotes([noteId])).filter(isLive);
    if (cards.length > 0) {
      await api.repos.cards.putMany(
        cards.map((card) => ({ ...card, deletedAt: stamp, updatedAt: stamp })),
      );
    }
    await api.repos.notes.put({ ...note, deletedAt: stamp, updatedAt: stamp });
  }
}

/** Las líneas con texto de un apunte, contando las que cuelgan de otras */
function writtenLines(nodes: readonly { text: string; children: readonly unknown[] }[]): number {
  let count = 0;
  const pending = [...nodes];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (node.text.trim() !== '') count += 1;
    pending.push(...(node.children as typeof nodes));
  }
  return count;
}

/** Lo que el alumno ya tiene de esa clase con una clave de dueño */
async function studyWithKey(
  api: Api,
  ownerKey: string,
  ctx: Pick<LessonContext, 'blockId' | 'lessonId'>,
): Promise<{
  outlineId: string | null;
  deckId: string | null;
  cardCount: number;
  noteLines: number;
}> {
  const ids = lessonStudyIds(ownerKey, ctx);
  const [outline, deck] = await Promise.all([
    api.repos.outlines.get(ids.outlineId),
    api.repos.decks.get(ids.lessonDeckId),
  ]);
  const noteLines = outline && !outline.deletedAt ? writtenLines(outline.nodes) : 0;
  if (!deck) return { outlineId: outline?.id ?? null, deckId: null, cardCount: 0, noteLines };
  const notes = (await api.repos.notes.listAllByDeck(deck.id)).filter(isLive);
  const cards =
    notes.length === 0 ? [] : await api.repos.cards.listAllForNotes(notes.map((note) => note.id));
  return {
    outlineId: outline?.id ?? null,
    deckId: deck.id,
    cardCount: cards.filter(isLive).length,
    noteLines,
  };
}

/**
 * Lo que el alumno ya tiene de esa clase, sin crear nada. Sirve para la vista sin acceso y para la ruta de la clase.
 * Se buscan las dos claves con las que este dispositivo pudo armar el apunte y el mazo, la de la cuenta y la local,
 * porque la de la cuenta llega con la primera sincronización y el panel pudo crearlos antes con la local
 */
export async function findLessonStudy(
  api: Api,
  user: Actor,
  ctx: Pick<LessonContext, 'blockId' | 'lessonId'>,
): Promise<{
  outlineId: string | null;
  deckId: string | null;
  cardCount: number;
  noteLines: number;
}> {
  const ownerKey = await errorOwnerKey(api, user.id);
  const found = await Promise.all(
    errorOwnerKeys(user.id, ownerKey).map((key) => studyWithKey(api, key, ctx)),
  );
  const [first, ...rest] = found;
  if (!first) return { outlineId: null, deckId: null, cardCount: 0, noteLines: 0 };
  // El apunte es el mismo que abre ensureLessonOutline
  const written =
    first.noteLines > 0 ? undefined : await writtenLessonOutline(api, user, ctx.lessonId);
  // La primera clave manda en los ids. Lo que se cuenta suma lo de las dos
  const all = rest.reduce(
    (all, other) => ({
      outlineId: all.outlineId ?? other.outlineId,
      deckId: all.deckId ?? other.deckId,
      cardCount: all.cardCount + other.cardCount,
      noteLines: Math.max(all.noteLines, other.noteLines),
    }),
    first,
  );
  return written ? { ...all, outlineId: written.id, noteLines: writtenLines(written.nodes) } : all;
}
