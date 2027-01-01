// La cola de una sesión de repaso y el texto de cuándo vuelve cada tarjeta. La usan la pantalla de elegir, para contar, y la
// sesión, para armarse al entrar
import type { FsrsCardState } from '@/data/schemas/common';
import type { Card as CardEntity } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { buildDailyQueue, type SchedulerConfig } from '@/engines/fsrs';
import { studyDayOf } from '@/engines/studyDay';
import { buildTopicQueue } from '@/engines/topicStudy';
import { t } from '@/i18n/es-MX';
import type { ReviewMode } from './selection';
import { latestCardStates, reviewedToday } from './study';

/** Cola del día para unas tarjetas y un modo. Repasos vencidos primero y luego las nuevas */
export function buildQueue(input: {
  cards: CardEntity[];
  events: AppEvent[];
  config: SchedulerConfig;
  timeZone: string;
  mode: ReviewMode;
}): string[] {
  const now = new Date();
  const states = latestCardStates(input.events);
  // Estudiar un tema es aparte de la cola del día, con todas las tarjetas elegidas y sin límite diario
  if (input.mode === 'topic') {
    return buildTopicQueue({
      cards: input.cards.map((card) => ({
        cardId: card.id,
        noteId: card.noteId,
        state: states.get(card.id) ?? null,
      })),
      now,
    });
  }
  const noteOfCard = new Map(input.cards.map((card) => [card.id, card.noteId]));
  const daily = buildDailyQueue({
    cards: input.cards.map((card) => ({
      cardId: card.id,
      noteId: card.noteId,
      state: states.get(card.id) ?? null,
    })),
    now,
    config: input.config,
    reviewedToday: reviewedToday(input.events, studyDayOf(now, input.timeZone), noteOfCard),
  });
  const picked =
    input.mode === 'due'
      ? daily.reviews
      : input.mode === 'new'
        ? daily.newCards
        : [...daily.reviews, ...daily.newCards];
  return picked.map((card) => card.cardId);
}

export function intervalLabel(state: FsrsCardState, now: Date): string {
  const minutes = Math.max(1, Math.round((new Date(state.due).getTime() - now.getTime()) / 60000));
  if (minutes < 60) return t.review.minutes(minutes);
  if (minutes < 60 * 24) return t.review.hours(Math.round(minutes / 60));
  return t.review.days(Math.round(minutes / (60 * 24)));
}
