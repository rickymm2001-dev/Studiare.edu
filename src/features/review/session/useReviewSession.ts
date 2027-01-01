// Una sesión de repaso en curso, sin pantalla. La cola, el paso en el que va, calificar con el motor real de FSRS, las
// tarjetas que se olvidan seguido, los atajos y los tiempos. Cada repaso queda como evento card_reviewed con su estado
// antes y después, y los eventos solo se agregan. La usan la sesión de pregrado y la del ENARM, que se ven distinto
import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react';
import { reportClientError } from '@/app/errorReporter';
import { canUse } from '@/config/billing';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { useDataApi } from '@/data/context';
import { createEvent } from '@/data/events/createEvent';
import { newId } from '@/data/ids';
import type { FsrsCardState } from '@/data/schemas/common';
import type { Card as CardEntity, Deck, Note } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { isFromOutline } from '@/data/usecases/manualDecks';
import { setSuspended } from '@/data/usecases/organize';
import { recordV2Event } from '@/data/usecases/recordEvent';
import { remainingCounters } from '@/engines/counters';
import { scheduleReview, type FsrsRating, type SchedulerConfig } from '@/engines/fsrs';
import { leechHit } from '@/engines/leech';
import { effectiveEvents } from '@/engines/reviewUndo';
import { awardXp } from '@/engines/xp';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER, reviewStudyText } from '@/i18n/reviewStudy';
import { celebrate } from '@/ui/celebrate';
import { buildSnapshot } from '../../home/snapshot';
import type { ReadySession } from '../../shared/RequireSession';
import { useActivePlan } from '../../shared/useActivePlan';
import { useStudyClock } from '../../shared/useStudyClock';
import { buildQueue, intervalLabel } from '../queue';
import { schedulerConfig } from '../schedulerConfig';
import type { ReviewMode } from '../selection';
import { isQuestionNote, latestCardStates, reviewEndReason, volumeXpToday } from '../study';
import { useCardTimer } from '../useCardTimer';

export type Confidence = 'dont_know' | 'unsure' | 'sure';
export const CONFIDENCE_ORDER: readonly Confidence[] = ['dont_know', 'unsure', 'sure'];
export type Cause = keyof typeof t.review.causes;
/** Tope del tiempo que se registra por tarjeta. Una pausa larga no distorsiona los análisis */
const CARD_TIME_CAP_MS = DEFAULT_THRESHOLDS.daily.cardTimeCapSeconds * 1000;

/** La última calificación, con lo que había antes de ponerla. Deshacer regresa ahí */
interface LastReview {
  eventId: string;
  cardId: string;
  rating: FsrsRating;
  xp: number;
  stateBefore: FsrsCardState | null;
  confidence: Confidence | null;
  queue: string[];
  position: number;
  msToReveal: number;
  msToRate: number;
}

/** Reloj de la sesión. Solo se llama desde manejadores de eventos */
function clock(): number {
  return Date.now();
}

export interface ReviewSessionInput {
  session: ReadySession;
  cards: CardEntity[];
  mode: ReviewMode;
  notes: Note[];
  /** Mazos hechos a mano por el alumno, los únicos cuyas tarjetas se editan desde aquí */
  editableDecks: ReadonlyMap<string, Deck>;
  /** La bitácora como estaba al entrar, con la que se arma la cola */
  initialEvents: AppEvent[];
  /** La bitácora más nueva. Se lee al calificar, nunca al pintar */
  latestEvents: RefObject<AppEvent[]>;
  /** Las tarjetas con las que se sigue una sesión que se dejó a medias. Sin ellas la cola se arma al entrar */
  startQueue?: readonly string[] | undefined;
  /** Salir de la pantalla a media sesión anota su final */
  recordOnLeave?: boolean;
}

export function useReviewSession({
  session,
  cards,
  mode,
  notes,
  editableDecks,
  initialEvents,
  latestEvents,
  startQueue,
  recordOnLeave = false,
}: ReviewSessionInput) {
  const api = useDataApi();
  const { user, settings } = session;
  // Mientras carga el plan se supone el más básico, así el temporizador no aparece sin permiso
  const timerAllowed = canUse(useActivePlan(user.id) ?? 'free', 'cardTimer');
  const config: SchedulerConfig = useMemo(() => schedulerConfig(session), [session]);
  const noteById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  // Las tarjetas de la sesión se fijan al entrar. Si se suspende una a media sesión, los datos en
  // vivo la quitan de cards, pero la sesión sigue con las que tenía hasta terminar
  const [cardById] = useState(() => new Map(cards.map((card) => [card.id, card])));

  // La cola se arma una vez al entrar y no cambia mientras se repasa
  const [queue, setQueue] = useState<string[]>(() =>
    startQueue
      ? [...startQueue]
      : buildQueue({ cards, events: initialEvents, config, timeZone: user.timeZone, mode }),
  );
  const [states, setStates] = useState(() => latestCardStates(effectiveEvents(initialEvents)));
  const [position, setPosition] = useState(0);
  const [step, setStep] = useState<'confidence' | 'front' | 'back' | 'cause' | 'leech' | 'done'>(
    settings.cardConfidenceStep ? 'confidence' : 'front',
  );
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [pendingCause, setPendingCause] = useState<string | null>(null);
  // La tarjeta que acaba de volverse sanguijuela y los olvidos que lleva. Se atiende tras la causa
  const [leech, setLeech] = useState<{ cardId: string; lapses: number } | null>(null);
  // Tarjetas que se suspendieron durante esta sesión y ya no deben volver a salir
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  // La tarjeta que se está editando. advance dice si al cerrar sigue con la siguiente, como al editar
  // una sanguijuela, o se queda en la misma, como al editarla desde Acciones
  const [editing, setEditing] = useState<{ deck: Deck; noteId: string; advance: boolean } | null>(
    null,
  );
  const [leechBusy, setLeechBusy] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  // Cuántas veces puso cada calificación, para Esta sesión y para el cierre
  const [tally, setTally] = useState<Record<FsrsRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  // Tiempo activo al terminar. Se guarda porque el reloj sigue y el cierre no debe seguir contando
  const [finishedMs, setFinishedMs] = useState(0);
  // Lo último que se calificó, para el aviso del lector de pantalla
  const [lastRated, setLastRated] = useState('');
  // Lo mismo por partes, para el renglón de la anterior
  const [lastRating, setLastRating] = useState<{ rating: FsrsRating; interval: string } | null>(
    null,
  );
  // Deshacer guarda un evento que las páginas sin actualizar no leen, así que espera a su bandera (recordEvent.ts)
  const [undoAllowed] = useState(() => isFeatureEnabled('reviewEventsV2'));
  // Solo se deshace la última. Queda vacía al deshacerla o si su tarjeta sale del repaso
  const [lastReview, setLastReview] = useState<LastReview | null>(null);
  // La tarjeta a la vista es la que se acaba de deshacer, para decírselo al lector de pantalla
  const [backFromUndo, setBackFromUndo] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [xpGained, setXpGained] = useState(0);
  const [lastXp, setLastXp] = useState(0);
  const sessionId = useRef<string | null>(null);
  const shownAt = useRef(0);
  const revealedAt = useRef(0);
  const recorded = useRef<AppEvent[]>([]);
  // Lo mismo que reviewed y xpGained, pero al día. finish corre en la misma vuelta que la última
  // calificación, antes de que el estado cambie
  const totals = useRef({ reviewed: 0, xp: 0 });
  // Lo que ya se había tardado en la tarjeta que se deshizo. Se suma al volver a calificarla
  const spent = useRef<Pick<LastReview, 'msToReveal' | 'msToRate'> | null>(null);
  // Hay una calificación guardándose. Un segundo toque no cuenta otro repaso de la misma tarjeta
  const ratingBusy = useRef(false);

  // Momento en que se mostró la tarjeta actual, para medir el tiempo hasta revelar
  useEffect(() => {
    shownAt.current = clock();
  }, [position]);

  const cardId = queue[position];
  const card = cardId ? cardById.get(cardId) : undefined;
  const note = card ? noteById.get(card.noteId) : undefined;
  // Lo que falta, sin contar las tarjetas que se suspendieron en esta sesión
  const counters = useMemo(
    () =>
      remainingCounters(
        queue.slice(position).filter((id) => !removed.has(id)),
        (id) => states.get(id) ?? null,
      ),
    [queue, position, removed, states],
  );
  // Tiempo activo de estudio, con pausa tras 2.5 minutos sin actividad (D-063)
  const study = useStudyClock(step !== 'done' && card !== undefined);
  // Temporizador opcional. Solo corre mientras se ve la tarjeta y se detiene si el estudio se pausa
  const timerRuns =
    settings.cardTimer.enabled &&
    timerAllowed &&
    (step === 'front' || step === 'back' || step === 'confidence');
  const timer = useCardTimer({
    enabled: timerRuns,
    seconds: settings.cardTimer.seconds,
    resetKey: position,
    paused: study.paused,
    // Con la opción de mostrar sola la respuesta, al acabarse el tiempo se revela si aún no se veía
    onExpire: () => {
      if (settings.cardTimer.autoReveal && step === 'front') {
        revealedAt.current = clock();
        setStep('back');
      }
    },
  });
  const ctx = () => ({ userId: user.id, tz: user.timeZone, sessionId: sessionId.current });

  const ensureSession = async () => {
    if (sessionId.current) return;
    sessionId.current = newId();
    await api.recordEvent(
      createEvent('session_started', { kind: 'review', config: { source: 'review' } }, ctx()),
    );
  };

  const finish = async (
    options: { celebrate?: boolean; reason?: 'completed' | 'abandoned' } = {},
  ) => {
    setFinishedMs(study.activeMs());
    const open = sessionId.current;
    if (open) {
      const context = ctx();
      // Se suelta antes de guardar, así salir de la pantalla en ese instante no anota el final dos veces
      sessionId.current = null;
      const ended = api.recordEvent(
        createEvent(
          'session_ended',
          {
            kind: 'review',
            reason: reviewEndReason(position, queue.length, options.reason),
            items: totals.current.reviewed,
            correct: null,
            durationMs: Math.round(study.activeMs()),
            xp: totals.current.xp,
          },
          context,
        ),
      );
      try {
        await ended;
      } catch (error) {
        sessionId.current = open;
        throw error;
      }
      if (options.celebrate !== false) celebrate('session');
    }
    setStep('done');
  };

  // Salir de la pantalla a media sesión también la termina, como abandonada. Lo calificado ya quedó guardado
  const leave = useEffectEvent(() => {
    if (!recordOnLeave || !sessionId.current) return;
    const context = ctx();
    sessionId.current = null;
    const durationMs = Math.round(study.activeMs());
    void api
      .recordEvent(
        createEvent(
          'session_ended',
          {
            kind: 'review',
            reason: 'abandoned',
            items: totals.current.reviewed,
            correct: null,
            durationMs,
            xp: totals.current.xp,
          },
          context,
        ),
      )
      .catch((error: unknown) => {
        reportClientError('rejection', error);
      });
  });
  useEffect(
    () => () => {
      leave();
    },
    [],
  );

  // upcoming es la cola con la que se avanza. Quien acaba de regresar una tarjeta al final la pasa ya con ella,
  // porque el estado todavía trae la cola de antes
  const next = (skipped: ReadonlySet<string> = removed, upcoming: readonly string[] = queue) => {
    // Salta las tarjetas que se suspendieron en esta sesión
    let nextPosition = position + 1;
    while (nextPosition < upcoming.length && skipped.has(upcoming[nextPosition] as string)) {
      nextPosition += 1;
    }
    spent.current = null;
    setBackFromUndo(false);
    setPosition(nextPosition);
    setConfidence(null);
    if (nextPosition >= upcoming.length) void finish({ reason: 'completed' });
    else setStep(settings.cardConfidenceStep ? 'confidence' : 'front');
  };

  const rate = async (rating: FsrsRating) => {
    if (!card || ratingBusy.current) return;
    ratingBusy.current = true;
    setSaveFailed(false);
    try {
      await recordRating(rating);
    } catch (error) {
      // La tarjeta sigue en su lugar. Se avisa para que la vuelva a calificar y se reporta como cualquier error
      setSaveFailed(true);
      reportClientError('rejection', error);
    } finally {
      ratingBusy.current = false;
    }
  };

  const recordRating = async (rating: FsrsRating) => {
    if (!card) return;
    // Se lee antes de guardar nada, así es la bitácora de cuando se apretó la tecla
    const known = latestEvents.current;
    await ensureSession();
    const now = new Date();
    const before = states.get(card.id) ?? null;
    const outcome = scheduleReview(before, rating, now, config, card.id);
    const msToReveal = Math.min(
      spent.current?.msToReveal ?? revealedAt.current - shownAt.current,
      CARD_TIME_CAP_MS,
    );
    const msToRate = Math.min(
      (spent.current?.msToRate ?? 0) + now.getTime() - revealedAt.current,
      CARD_TIME_CAP_MS,
    );
    const reviewedEvent = await api.recordEvent(
      createEvent(
        'card_reviewed',
        {
          cardId: card.id,
          deckId: card.deckId,
          // Las tarjetas de preguntas falladas se marcan para separarlas en el análisis
          source: isQuestionNote(note) ? 'question' : 'card',
          rating,
          confidence,
          msToReveal: Math.max(0, msToReveal),
          msToRate: Math.max(0, msToRate),
          stateBefore: before,
          stateAfter: outcome.state,
          ...(mode === 'topic' ? { extra: true } : {}),
        },
        ctx(),
      ),
    );
    recorded.current.push(reviewedEvent);
    // Lo que se deshizo hoy no gasta el tope de XP del día
    const allEvents = effectiveEvents([...known, ...recorded.current]);
    const snapshot = buildSnapshot({ events: allEvents, user, settings, now });
    const awards = awardXp({
      activity: { kind: 'card', msToRate, eventId: reviewedEvent.id },
      streakDays: snapshot.streak.current,
      volumeXpToday: volumeXpToday(allEvents, snapshot.today),
    });
    let gained = 0;
    for (const award of awards) {
      const xpEvent = await api.recordEvent(createEvent('xp_awarded', award, ctx()));
      recorded.current.push(xpEvent);
      gained += award.amount;
    }
    totals.current = { reviewed: totals.current.reviewed + 1, xp: totals.current.xp + gained };
    setXpGained((value) => value + gained);
    setLastXp(gained);
    setReviewed((value) => value + 1);
    setTally((current) => ({ ...current, [rating]: current[rating] + 1 }));
    setLastRating({ rating, interval: intervalLabel(outcome.state, now) });
    setLastRated(
      reviewStudyText.session.rated(
        t.review.ratings[rating],
        t.review.interval(intervalLabel(outcome.state, now)),
      ),
    );
    setStates((current) => new Map(current).set(card.id, outcome.state));
    setLastReview({
      eventId: reviewedEvent.id,
      cardId: card.id,
      rating,
      xp: gained,
      stateBefore: before,
      confidence,
      queue,
      position,
      msToReveal: Math.max(0, msToReveal),
      msToRate: Math.max(0, msToRate),
    });
    // Una tarjeta fallada vuelve al final de la sesión
    if (rating === 'again') {
      setQueue((current) => [...current, card.id]);
      // Si este olvido la vuelve sanguijuela se atiende justo después de la causa
      const becameLeech = leechHit(
        before?.lapses ?? 0,
        outcome.state.lapses,
        config.thresholds.leechLapses,
      );
      if (becameLeech) setLeech({ cardId: card.id, lapses: outcome.state.lapses });
      // Las causas del fallo son las del ENARM y en pregrado nadie las lee, así que ahí no se preguntan. Se pasa
      // directo a la sanguijuela, si la hay, o a la tarjeta que sigue
      if (isPregradoBuild()) {
        if (becameLeech) setStep('leech');
        else next(removed, [...queue, card.id]);
        return;
      }
      setPendingCause(card.id);
      setStep('cause');
      return;
    }
    next();
  };

  /**
   * Regresa a la tarjeta que se acaba de calificar, con su respuesta a la vista. El repaso no se borra, se agrega un evento
   * que lo deshace (reviewUndo.ts) y la sesión queda como estaba antes de calificarla. Solo es false si no se pudo guardar
   */
  const undoLast = async (): Promise<boolean> => {
    // Un segundo toque mientras se guarda no es una falla
    if (!undoAllowed || !lastReview || ratingBusy.current) return true;
    ratingBusy.current = true;
    try {
      const undone = await recordV2Event(
        api,
        createEvent(
          'card_review_undone',
          { cardId: lastReview.cardId, undoes: lastReview.eventId },
          ctx(),
        ),
      );
      recorded.current.push(undone);
    } catch (error) {
      reportClientError('rejection', error);
      return false;
    } finally {
      ratingBusy.current = false;
    }
    const { cardId: undoneId, rating, stateBefore, xp } = lastReview;
    totals.current = {
      reviewed: totals.current.reviewed - 1,
      xp: totals.current.xp - xp,
    };
    spent.current = { msToReveal: lastReview.msToReveal, msToRate: lastReview.msToRate };
    revealedAt.current = clock();
    setXpGained((value) => value - xp);
    setLastXp(0);
    setReviewed((value) => value - 1);
    setTally((current) => ({ ...current, [rating]: current[rating] - 1 }));
    setStates((current) => {
      const restored = new Map(current);
      if (stateBefore) restored.set(undoneId, stateBefore);
      else restored.delete(undoneId);
      return restored;
    });
    setQueue(lastReview.queue);
    setPosition(lastReview.position);
    setConfidence(lastReview.confidence);
    setPendingCause(null);
    setLeech(null);
    setLastReview(null);
    setLastRating(null);
    setLastRated('');
    setSaveFailed(false);
    setBackFromUndo(true);
    setStep('back');
    return true;
  };

  /** Una tarjeta que salió del repaso ya no se puede regresar a calificar */
  const forgetLastReview = (id: string) => {
    setLastReview((current) => (current?.cardId === id ? null : current));
  };

  const reportCause = async (cause: Cause | null) => {
    if (cause && pendingCause) {
      await api.recordEvent(
        createEvent('cause_reported', { targetKind: 'card', targetId: pendingCause, cause }, ctx()),
      );
    }
    setPendingCause(null);
    if (leech) setStep('leech');
    else next();
  };

  const closeLeech = (skipped: ReadonlySet<string> = removed) => {
    setLeech(null);
    next(skipped);
  };

  const suspendLeech = async () => {
    if (!leech) return;
    setLeechBusy(true);
    try {
      await setSuspended(api, { id: user.id, timeZone: user.timeZone }, [leech.cardId], true, {
        reason: 'leech',
      });
      const skipped = new Set(removed).add(leech.cardId);
      setRemoved(skipped);
      forgetLastReview(leech.cardId);
      closeLeech(skipped);
    } finally {
      setLeechBusy(false);
    }
  };

  /** Quita la tarjeta de ahora de lo que falta y sigue con la que viene, sin contarla como repasada */
  const dropCurrent = () => {
    if (!card) return;
    const skipped = new Set(removed).add(card.id);
    setRemoved(skipped);
    forgetLastReview(card.id);
    setLeech(null);
    next(skipped);
  };

  /** Suspende la tarjeta de ahora y dice si se pudo */
  const suspendCurrent = async (): Promise<boolean> => {
    if (!card || ratingBusy.current) return false;
    ratingBusy.current = true;
    try {
      await setSuspended(api, { id: user.id, timeZone: user.timeZone }, [card.id], true);
      dropCurrent();
      return true;
    } catch (error) {
      reportClientError('rejection', error);
      return false;
    } finally {
      ratingBusy.current = false;
    }
  };

  const chooseConfidence = (value: Confidence) => {
    setConfidence(value);
    setStep('front');
  };

  const showAnswer = () => {
    revealedAt.current = clock();
    setStep('back');
  };

  // Todo el repaso con el teclado (D-087). Espacio o Enter muestra la respuesta, 1 a 4 califican y
  // Espacio o Enter en la respuesta es Bien. Tras fallar, 1 a 7 eligen el motivo y Espacio omite
  // Datos de la sanguijuela que se está atendiendo. Solo las tarjetas del propio alumno se editan
  const leechCard = leech ? cardById.get(leech.cardId) : undefined;
  const leechNote = leechCard ? noteById.get(leechCard.noteId) : undefined;
  const canEditLeech =
    leechCard !== undefined &&
    leechNote !== undefined &&
    leechNote.origin !== 'preloaded' &&
    !isFromOutline(leechNote) &&
    editableDecks.has(leechCard.deckId);
  const keys: Record<string, () => void> = {};
  if (step === 'confidence') {
    CONFIDENCE_ORDER.forEach((value, index) => {
      keys[String(index + 1)] = () => {
        chooseConfidence(value);
      };
    });
  } else if (step === 'front') {
    keys.space = showAnswer;
    keys.enter = showAnswer;
  } else if (step === 'back') {
    RATING_ORDER.forEach((rating, index) => {
      keys[String(index + 1)] = () => {
        void rate(rating);
      };
    });
    keys.space = () => {
      void rate('good');
    };
    keys.enter = keys.space;
  } else if (step === 'leech' && leech) {
    keys['1'] = () => {
      void suspendLeech();
    };
    if (canEditLeech) {
      keys['2'] = () => {
        const deck = editableDecks.get(leechCard.deckId);
        if (deck) setEditing({ deck, noteId: leechNote.id, advance: true });
      };
    }
    const keep = () => {
      closeLeech();
    };
    keys.space = keep;
    keys.enter = keep;
    keys.escape = keep;
  } else if (step === 'cause') {
    (Object.keys(t.review.causes) as Cause[]).forEach((cause, index) => {
      keys[String(index + 1)] = () => {
        void reportCause(cause);
      };
    });
    const skip = () => {
      void reportCause(null);
    };
    keys.space = skip;
    keys.enter = skip;
    keys.escape = skip;
  }
  // Al voltear, el foco pasa a la respuesta, y al seguir, a la pregunta nueva. El botón que se tocó ya no está, así que
  // sin esto el lector de pantalla se queda sin lugar. No le quita el foco a nada más de la pantalla
  const questionRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const isEditing = editing !== null;
  useEffect(() => {
    // Mientras se edita el foco es del editor. Al cerrarlo regresa a la tarjeta
    if (isEditing) return;
    const active = document.activeElement;
    const free =
      active === null ||
      active === document.body ||
      active.tagName === 'H1' ||
      active.closest('[data-tarjeta]') !== null;
    if (!free) return;
    if (step === 'front' || step === 'confidence') questionRef.current?.focus();
    else if (step === 'back') answerRef.current?.focus();
  }, [position, step, isEditing]);

  return {
    config,
    queue,
    states,
    position,
    step,
    card,
    note,
    counters,
    /** Lo que quedó sin calificar, sin las suspendidas */
    remaining: queue.slice(position).filter((id) => !removed.has(id)),
    leech,
    leechBusy,
    canEditLeech,
    editing,
    setEditing,
    reviewed,
    tally,
    finishedMs,
    lastRated,
    lastRating,
    /** Si la última calificación se puede deshacer desde aquí */
    canUndo: undoAllowed && lastReview !== null,
    undoAllowed,
    undoLast,
    backFromUndo,
    saveFailed,
    xpGained,
    lastXp,
    study,
    timer,
    timerRuns,
    keys,
    /** Los atajos responden si hay una tarjeta a la vista y nada encima */
    keysActive: card !== undefined && step !== 'done' && !study.paused && editing === null,
    questionRef,
    answerRef,
    chooseConfidence,
    showAnswer,
    rate,
    reportCause,
    closeLeech,
    suspendLeech,
    suspendCurrent,
    dropCurrent,
    finish,
  };
}
