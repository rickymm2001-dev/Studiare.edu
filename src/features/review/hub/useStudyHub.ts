// Lo que la pantalla de Repasar y Mazos saca de los datos de este dispositivo. La cola de hoy, el tiempo que pide, el árbol
// de mazos con sus cifras y cómo se abre una sesión. Cada mazo cuenta la cola que abre su propio botón Repasar. Como el
// límite diario vale completo en cada repaso, los mazos pueden sumar más que el total de arriba
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { counterKindOf, remainingCounters } from '@/engines/counters';
import { estimateCardTimes } from '@/engines/dailyLoad';
import { dailyPlan, newCardsStudiedToday } from '@/engines/dailyPlan';
import { deckChain, descendantIds } from '@/engines/deckTree';
import { isLeech } from '@/engines/fsrs';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { deckTopicOutlines } from '../../decks/topicPaths';
import { buildSnapshot } from '../../home/snapshot';
import type { ReadySession } from '../../shared/RequireSession';
import { timeSamplesOf } from '../dailyLoadData';
import { useReviewCards, type ReviewSource } from '../reviewContent';
import { returningSession, returningToday } from '../returningToday';
import { schedulerConfig } from '../schedulerConfig';
import { wholeDecks, type ReviewMode } from '../selection';
import { arrivingCards, deckStatesEnabled, deckStatesOf } from '../session/deckStates';
import { sessionRouteState } from '../session/sessionRoute';
import { buildStudyQueue } from '../session/studyQueue';
import { latestCardStates } from '../study';
import { buildHubTree, countByDeck, splitByState, type HubNode } from './hubModel';

const RULES = DEFAULT_THRESHOLDS.daily;

export function useStudyHub(session: ReadySession, source: ReviewSource) {
  const navigate = useNavigate();
  const { events, content } = source;
  const { user, settings } = session;
  const { followed, noteById, suspended, cards, unitOf, topicOfCard, inSelection } = useReviewCards(
    session,
    source,
  );
  const states = useMemo(() => latestCardStates(events), [events]);
  const config = useMemo(() => schedulerConfig(session), [session]);
  const [withStates] = useState(deckStatesEnabled);
  const deckStates = useMemo(() => deckStatesOf(content.decks, events), [content.decks, events]);
  /** Lo que abre Repasar con esas tarjetas. La sesión arma la suya con la misma función */
  const queueFor = useCallback(
    (mode: ReviewMode, picked: typeof cards) =>
      buildStudyQueue({
        cards: picked,
        events,
        config,
        timeZone: user.timeZone,
        mode,
        deckStates,
      }),
    [events, config, user.timeZone, deckStates],
  );
  /** Las que pueden llegar solas. Un mazo en pausa no da ninguna y uno en mantenimiento no da nuevas */
  const arriving = useMemo(
    () => arrivingCards(cards, deckStates, states),
    [cards, deckStates, states],
  );

  const today = useMemo(() => {
    const queue = queueFor('today', cards);
    const counters = remainingCounters(queue, (cardId) => states.get(cardId) ?? null);
    const times = estimateCardTimes(timeSamplesOf(events), {
      minReviewsToMeasure: RULES.minReviewsToMeasure,
      referenceSecondsPerReview: RULES.referenceSecondsPerReview,
      referenceSecondsPerNew: RULES.referenceSecondsPerNew,
      capSeconds: RULES.cardTimeCapSeconds,
    });
    const snapshot = buildSnapshot({ events, user, settings, now: new Date() });
    const rows = dailyPlan({
      limits: {
        reviewsPerDay: settings.reviewsPerDay,
        newCardsPerDay: settings.newCardsPerDay,
        unlimitedNewCards: settings.unlimitedNewCards,
        // Las preguntas al día son del simulador del ENARM
        questionsPerDay: 0,
      },
      done: {
        cards: snapshot.todayActivity.cards,
        newCards: newCardsStudiedToday(events, snapshot.today),
        questions: 0,
      },
    });
    return {
      counters,
      total: counters.new + counters.learning + counters.review,
      minutes:
        ((counters.learning + counters.review) * times.secondsPerReview +
          counters.new * times.secondsPerNew) /
        60,
      measured: times.measured,
      plan: {
        cards: rows.find((row) => row.key === 'cards') ?? null,
        fresh: rows.find((row) => row.key === 'newCards') ?? null,
      },
      studyDays: snapshot.streak.current,
    };
  }, [cards, events, queueFor, states, user, settings]);

  /** Con lo de hoy hecho, las que regresan hoy mismo */
  const returning = useMemo(
    () => returningToday({ cards: arriving, states, timeZone: user.timeZone, now: new Date() }),
    [arriving, states, user.timeZone],
  );

  // La sesión elige por mazo de primer nivel. Si su regla ya acepta un mazo de adentro, cada mazo se repasa solo. Se le
  // pregunta a la misma regla de la sesión, para no ofrecer aquí un repaso que allá saldría vacío
  const reviewUnitOf = useMemo(() => {
    const inner = cards.find((card) => unitOf(card.deckId) !== card.deckId);
    if (inner === undefined) return unitOf;
    const topic = topicOfCard.get(inner.id) ?? null;
    const direct = deckChain(content.decks, inner.deckId).every((deck) =>
      inSelection(inner, {
        mode: 'today',
        decks: new Set([deck.id]),
        topics: new Set(topic === null ? [] : [topic]),
        includeUntagged: true,
      }),
    );
    return direct ? (deckId: string) => deckId : unitOf;
  }, [cards, content.decks, unitOf, topicOfCard, inSelection]);

  // Los mazos que se ven, los del alumno y los que los contienen
  const decks = useMemo(() => {
    const visible = new Set(followed);
    for (const id of followed)
      for (const deck of deckChain(content.decks, id)) visible.add(deck.id);
    return content.decks.filter((deck) => visible.has(deck.id));
  }, [content.decks, followed]);
  const owned = useMemo(
    () => content.cards.filter((card) => followed.has(card.deckId)),
    [content.cards, followed],
  );
  const tree = useMemo(() => {
    const isFresh = (cardId: string) => counterKindOf(states.get(cardId) ?? null) === 'new';
    const deckOf = (list: typeof owned) => list.map((card) => card.deckId);
    return buildHubTree({
      decks,
      // Se arma igual que en la sesión, con las tarjetas de esos mazos y el límite completo
      queueOf: (units) => {
        const inside = new Set(units.flatMap((id) => [...descendantIds(content.decks, id)]));
        const picked = cards.filter((card) => inside.has(card.deckId));
        if (picked.length === 0) return new Map();
        const queue = new Set(queueFor('today', picked));
        return countByDeck(deckOf(picked.filter((card) => queue.has(card.id))));
      },
      counts: {
        fresh: countByDeck(deckOf(cards.filter((card) => isFresh(card.id)))),
        seen: countByDeck(deckOf(owned.filter((card) => !isFresh(card.id)))),
        total: countByDeck(deckOf(owned)),
        active: countByDeck(deckOf(cards)),
      },
      unitOf: reviewUnitOf,
      userId: user.id,
      looseName: studyHubText.decks.mine,
    });
  }, [decks, content.decks, cards, owned, queueFor, states, reviewUnitOf, user]);
  /** La misma lista repartida por estado, o null mientras los mazos no lo tengan */
  const groups = useMemo(
    () =>
      withStates
        ? splitByState(
            tree,
            (deckId) => deckStates.get(deckId) ?? 'active',
            (deckIds) => {
              const inside = new Set(deckIds);
              return queueFor(
                'today',
                cards.filter((card) => inside.has(card.deckId)),
              ).length;
            },
          )
        : null,
    [withStates, tree, deckStates, queueFor, cards],
  );
  const topics = useMemo(
    () => deckTopicOutlines({ decks: content.decks, notes: noteById, cards: owned }),
    [content.decks, noteById, owned],
  );
  const isPaused = (card: { deckId: string }) => deckStates.get(card.deckId) === 'paused';
  /** Las que se olvidan seguido. Las de mazos en pausa van aparte, porque hoy no se están repasando */
  const leeches = useMemo(() => {
    const all = cards.filter((card) => isLeech(states.get(card.id) ?? null, config.thresholds));
    const paused = all.filter((card) => deckStates.get(card.deckId) === 'paused').length;
    return { count: all.length - paused, paused };
  }, [cards, states, config, deckStates]);

  /** La sesión con esos mazos, o con todos. Lleva todos los temas, porque aquí no se elige por tema */
  const sessionOf = (mode: ReviewMode, units?: readonly string[]) =>
    sessionRouteState(
      wholeDecks(mode, units ?? cards.map((card) => unitOf(card.deckId)), topicOfCard),
    );
  const start = (mode: ReviewMode, units?: readonly string[]) => {
    void navigate(shellNavText.paths.reviewSession, { state: sessionOf(mode, units) });
  };
  /** Un renglón de la lista. Si su curso está repartido entre varios estados, solo las de los mazos que cuenta */
  const startNode = (mode: ReviewMode, node: HubNode) => {
    if (node.only === undefined) {
      start(mode, node.units);
      return;
    }
    const inside = new Set(node.only);
    const queue = queueFor(
      mode,
      cards.filter((card) => inside.has(card.deckId)),
    );
    void navigate(shellNavText.paths.reviewSession, {
      state: sessionRouteState(wholeDecks(mode, node.units, topicOfCard), {
        startedAt: Date.now(),
        queue,
      }),
    });
  };
  /** Con esas tarjetas y no con la cola del día, que ya no las trae */
  const startWith = (queue: readonly string[]) => {
    const selection = wholeDecks(
      'today',
      cards.map((card) => unitOf(card.deckId)),
      topicOfCard,
    );
    void navigate(shellNavText.paths.reviewSession, {
      state: returningSession(selection, queue),
    });
  };

  return {
    events,
    decks,
    /** Las tarjetas que entran al repaso, sin las suspendidas */
    cards,
    /** De esas, las que pueden llegar en el repaso del día según el estado de su mazo */
    arriving,
    /** Todas las suyas, también las suspendidas */
    owned,
    states,
    suspended,
    today,
    returning,
    tree,
    groups,
    deckStates,
    /** Por qué no puede llegar ninguna aunque tenga tarjetas, según el estado de sus mazos. null si alguna puede */
    held:
      cards.length === 0 || arriving.length > 0
        ? null
        : cards.every(isPaused)
          ? ('paused' as const)
          : cards.some(isPaused)
            ? ('mixed' as const)
            : ('maintenance' as const),
    topics,
    leeches,
    leechLapses: config.thresholds.leechLapses,
    /** Ya hay tarjetas con repasos, así que cambiar fechas sirve de algo */
    hasScheduled: arriving.some((card) => counterKindOf(states.get(card.id) ?? null) !== 'new'),
    sessionOf,
    start,
    startNode,
    startWith,
  };
}

export type StudyHub = ReturnType<typeof useStudyHub>;
