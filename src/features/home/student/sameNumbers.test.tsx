// @vitest-environment jsdom
// Con los mismos datos, Inicio, el Calendario, Cómo vas y Repasar dicen el mismo número de tarjetas para hoy, y lo que ya
// estudiaste hoy y vuelve más tarde cuenta en mañana en todas
import 'fake-indexeddb/auto';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS, screenPath } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { createEvent } from '@/data/events/createEvent';
import { seedManualCards, seedOverdueCards } from '@/data/testing/seedCards';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { longDay } from '@/features/calendar/dayFormat';
import { formatDay } from '@/features/progress/loadFormat';
import { t } from '@/i18n/es-MX';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
beforeEach(() => {
  // Con ancho de computadora, para tener todo a la vista
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await resetApp(app?.api);
  app = undefined;
});

const OVERDUE = 3;
const FRESH = 2;
const TODAY = OVERDUE + FRESH;

/** Tres atrasadas, dos nuevas y una estudiada hace un momento que vence en diez minutos */
async function open(path: string) {
  app = await renderApp(path, {
    seed: async (api, user) => {
      await seedOverdueCards(api, user, { overdue: OVERDUE, unseen: FRESH });
      const { deckId, cardIds } = await seedManualCards(api, user, { count: 1, suspended: 0 });
      const [cardId] = cardIds;
      if (!cardId) throw new Error('falta la tarjeta');
      await api.recordEvent(
        createEvent(
          'card_reviewed',
          {
            cardId,
            deckId,
            source: 'card',
            rating: 'again',
            confidence: null,
            msToReveal: 3000,
            msToRate: 2000,
            stateBefore: null,
            stateAfter: {
              due: new Date(Date.now() + 60_000).toISOString(),
              stability: 1,
              difficulty: 6,
              scheduledDays: 0,
              learningSteps: 1,
              reps: 1,
              lapses: 0,
              state: 'learning',
              lastReview: new Date().toISOString(),
            },
          },
          { userId: user.id, tz: user.timeZone },
        ),
      );
    },
  });
  return app;
}

const go = (path: string) => act(() => app?.router.navigate(path));
const numberIn = (text: string | null | undefined) => Number(/\d+/.exec(text ?? '')?.[0]);

describe.runIf(isPregradoBuild())('La misma cifra de tarjetas en todas las pantallas', () => {
  it('hoy dice lo mismo en Inicio, Calendario, Cómo vas y Repasar', async () => {
    const { user } = await open(SCREENS.home.path);
    const today = studyDayOf(new Date(), user.timeZone);

    const home = within(
      await screen.findByRole('region', { name: homeStudentLaneText.study.title }, WAIT),
    );
    expect(
      await home.findByRole('link', { name: `Repasar ${TODAY} tarjetas` }, WAIT),
    ).toBeVisible();

    await go(screenPath('calendar'));
    const day = within(
      await screen.findByRole('region', { name: studentCalendarText.day.title }, WAIT),
    );
    expect(await day.findByText(t.calendar.pills.reviews(OVERDUE), undefined, WAIT)).toBeVisible();
    expect(day.getByText(studentCalendarText.day.andNew(FRESH))).toBeVisible();
    // Lo de hoy es lo que falta y no una proyección
    expect(day.queryByText(studentCalendarText.day.projected)).toBeNull();

    await go(screenPath('progress'));
    const load = within(
      await screen.findByRole('region', { name: progressStudentText.load.title }, WAIT),
    );
    const row = load.getByRole('row', { name: new RegExp(`^${formatDay(today)}`) });
    const [reviews, fresh] = within(row).getAllByRole('cell');
    expect([numberIn(reviews?.textContent), numberIn(fresh?.textContent)]).toEqual([
      OVERDUE,
      FRESH,
    ]);
    // Y dice qué parte es real y cuál se supone
    expect(load.getByText(progressStudentText.load.projected)).toBeVisible();

    await go(screenPath('review'));
    expect(
      await screen.findByRole('button', { name: t.reviewSetup.start(TODAY) }, WAIT),
    ).toBeVisible();
  });

  it('la que estudiaste hoy y vuelve hoy mismo cuenta en mañana, y ese día dice que es una proyección', async () => {
    const { user } = await open(screenPath('progress'));
    const tomorrow = addDays(studyDayOf(new Date(), user.timeZone), 1);
    const load = within(
      await screen.findByRole('region', { name: progressStudentText.load.title }, WAIT),
    );
    const row = load.getByRole('row', { name: new RegExp(`^${formatDay(tomorrow)}`) });
    const planned = numberIn(within(row).getAllByRole('cell')[0]?.textContent);
    expect(planned).toBeGreaterThanOrEqual(1);

    await go(screenPath('calendar'));
    const day = within(
      await screen.findByRole('region', { name: studentCalendarText.day.title }, WAIT),
    );
    const cell = within(screen.getByRole('table', { name: /^Calendario de/ })).getByRole('button', {
      name: new RegExp(`^${longDay(tomorrow)}`),
    });
    act(() => {
      cell.click();
    });
    expect(await day.findByText(t.calendar.pills.reviews(planned), undefined, WAIT)).toBeVisible();
    expect(day.getByText(studentCalendarText.day.projected)).toBeVisible();
  });
});
