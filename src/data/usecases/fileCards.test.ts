import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { PLANS } from '../../config/billing';
import { makeUser, testApi } from '../testing/fixtures';
import { AI_SCOPE_QUOTA_PLAN, fileDeck, QuoteNotInPassageError, saveQuotedCard } from './fileCards';
import { createManualDeck } from './manualDecks';

const disposers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

function setup() {
  const api = testApi('real');
  disposers.push(api.dispose);
  return { api, user: makeUser() };
}

const PASSAGE = 'La hexocinasa fosforila la glucosa en el citosol.\n\nUsa ATP como donador.';

describe('mazo del archivo', () => {
  it('crea un mazo propio con el nombre y lo reutiliza la siguiente vez, sin importar mayúsculas', async () => {
    const { api, user } = setup();
    const first = await fileDeck(api, user, '  Bioquímica   tema 3 ');
    expect(first).toMatchObject({ name: 'Bioquímica tema 3', ownerId: user.id, origin: 'manual' });
    const again = await fileDeck(api, user, 'bioquímica tema 3');
    expect(again.id).toBe(first.id);
    expect(await api.repos.decks.list()).toHaveLength(1);
  });

  it('no reutiliza el mazo de otro alumno ni un submazo, y pide nombre', async () => {
    const { api, user } = setup();
    const other = makeUser();
    const theirs = await createManualDeck(api, other, { name: 'Tema' });
    const parent = await createManualDeck(api, user, { name: 'Padre' });
    const child = await createManualDeck(api, user, { name: 'Tema', parentId: parent.id });
    const mine = await fileDeck(api, user, 'Tema');
    expect([theirs.id, child.id]).not.toContain(mine.id);
    await expect(fileDeck(api, user, '   ')).rejects.toThrow(RangeError);
  });
});

describe('tarjeta a mano con su cita', () => {
  it('guarda la tarjeta en borrador, con la cita, la fuente y su carta', async () => {
    const { api, user } = setup();
    const deck = await fileDeck(api, user, 'Tema');
    const note = await saveQuotedCard(api, user, {
      deckId: deck.id,
      front: '¿Qué enzima fosforila la glucosa?',
      back: 'La hexocinasa',
      quote: ' La hexocinasa fosforila   la glucosa ',
      passage: PASSAGE,
      sourceTitle: 'Tema.pdf',
    });
    expect(note).toMatchObject({
      kind: 'basic',
      origin: 'manual',
      editorialStatus: 'draft',
      sourceQuote: 'La hexocinasa fosforila la glucosa',
      sourceTitle: 'Tema.pdf',
      deckId: deck.id,
    });
    expect(await api.repos.notes.get(note.id)).toMatchObject({ id: note.id });
    const cards = await api.repos.cards.listAllForNotes([note.id]);
    expect(cards.map((card) => card.ordinal)).toEqual([0]);
  });

  it('rechaza una cita que no está en el pasaje y una tarjeta incompleta', async () => {
    const { api, user } = setup();
    const deck = await fileDeck(api, user, 'Tema');
    const base = {
      deckId: deck.id,
      front: 'Frente',
      back: 'Reverso',
      passage: PASSAGE,
      sourceTitle: 'Tema',
    };
    await expect(
      saveQuotedCard(api, user, { ...base, quote: 'La glucocinasa del hígado' }),
    ).rejects.toThrow(QuoteNotInPassageError);
    await expect(
      saveQuotedCard(api, user, { ...base, quote: 'Usa ATP', back: '  ' }),
    ).rejects.toThrow(RangeError);
    expect(await api.repos.notes.list()).toHaveLength(0);
  });

  it('no guarda en el mazo de otro alumno', async () => {
    const { api, user } = setup();
    const theirs = await createManualDeck(api, makeUser(), { name: 'Ajeno' });
    await expect(
      saveQuotedCard(api, user, {
        deckId: theirs.id,
        front: 'F',
        back: 'R',
        quote: 'Usa ATP',
        passage: PASSAGE,
        sourceTitle: 'x',
      }),
    ).rejects.toThrow();
  });
});

describe('cuota de la IA con el alcance ai', () => {
  it('cuenta como un plan de pago, con generaciones al día', () => {
    expect(PLANS[AI_SCOPE_QUOTA_PLAN].aiCardsPerDay).toBeGreaterThan(0);
  });
});
