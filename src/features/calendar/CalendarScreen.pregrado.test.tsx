// @vitest-environment jsdom
// El Calendario de pregrado ofrece llevar los repasos programados a un .ics. No trae el plan por semanas ni exámenes.
// Corre con la audiencia pregrado, la de por omisión
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { writeCachedDates } from '@/data/catalog/studentDates';
import { newId } from '@/data/ids';
import type { Deck } from '@/data/schemas/decks';
import { studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { recordStudyMark } from '../progress/studyMarks';

vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

const text = landingLaneText.calendar.export;
const WAIT = { timeout: 15_000 };

/** Una fecha de hoy, como la guarda este equipo después de leerla */
const sampleDate = (timeZone: string) => ({
  id: newId(),
  kind: 'partial' as const,
  subjectId: newId(),
  subjectTitle: 'Bioquímica',
  day: studyDayOf(new Date(), timeZone),
  note: 'Temas 1 a 4',
  isPrivate: false,
});

describe.runIf(isPregradoBuild())('Calendario de pregrado, archivo .ics', () => {
  it('muestra la tarjeta del .ics y no el plan por semanas hasta el examen', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const card = await screen.findByRole('region', { name: text.title }, WAIT);
    expect(card).toBeVisible();
    expect(screen.queryByRole('region', { name: t.calendar.plan.title })).toBeNull();
    expect(screen.queryByRole('button', { name: t.calendar.plan.export })).toBeNull();
    expect(document.body.textContent).not.toMatch(/examen|parcial/i);
  });

  it('con la bandera studentDates apagada no pinta fechas aunque este equipo tenga guardadas', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: (_api, user) => {
        writeCachedDates(user.id, [sampleDate(user.timeZone)]);
        return Promise.resolve();
      },
    });
    await screen.findByRole('region', { name: text.title }, WAIT);
    expect(screen.queryByRole('region', { name: studentDatesText.calendar.title })).toBeNull();
    expect(document.body.textContent).not.toMatch(/parcial/i);
  });

  it('con la bandera prendida pinta la sección, la píldora y el plan de hoy', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: (_api, user) => {
        writeStoredFlags({ studentDates: true });
        writeCachedDates(user.id, [sampleDate(user.timeZone)]);
        return Promise.resolve();
      },
    });
    const section = await screen.findByRole(
      'region',
      { name: studentDatesText.calendar.title },
      WAIT,
    );
    expect(within(section).getByText('Temas 1 a 4')).toBeVisible();
    const plan = screen.getByRole('region', { name: t.calendar.todayPlan.title });
    expect(within(plan).getByText('Parcial de Bioquímica')).toBeVisible();
    expect(screen.getByText(studentDatesText.calendar.legend)).toBeVisible();
  });

  it('sin repasos para hoy no pinta Empezar ahora, que antes llevaba a un simulador que pregrado no tiene', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await screen.findByRole('region', { name: text.title }, WAIT);
    expect(screen.queryByRole('link', { name: t.calendar.detail.start })).toBeNull();
  });

  it('con tarjetas para hoy, Empezar ahora lleva a Repasar', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: async (api, user) => {
        const now = new Date().toISOString();
        const deck: Deck = {
          id: newId(),
          name: 'Mazo de prueba',
          description: '',
          ownerId: user.id,
          origin: 'manual',
          visibility: 'private',
          isDemo: false,
          createdAt: now,
        };
        await api.repos.decks.put(deck);
        await api.repos.cards.put({
          id: newId(),
          noteId: newId(),
          deckId: deck.id,
          ordinal: 0,
          createdAt: now,
        });
      },
    });
    const start = await screen.findByRole('link', { name: t.calendar.detail.start }, WAIT);
    expect(start).toHaveAttribute('href', SCREENS.review.path);
  });

  it('Este mes no trae Sesiones hechas, que en pregrado siempre diría cero', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const month = await screen.findByRole('region', { name: t.calendar.month.title }, WAIT);
    expect(within(month).getByText(t.calendar.month.scheduled)).toBeVisible();
    expect(within(month).queryByText(t.calendar.month.sessionsDone)).toBeNull();
  });

  it('no habla de preguntas ni de sesiones, y la leyenda no trae Sesiones hechas', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await screen.findByRole('region', { name: text.title }, WAIT);
    expect(screen.queryByText(t.calendar.legendItems.sessions)).toBeNull();
    expect(screen.getByText(landingLaneText.calendar.legendDone)).toBeVisible();
    expect(screen.getByText(landingLaneText.calendar.legend)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/pregunta|sesiones|simulador|enarm/i);
    // Sin nada hecho, hoy sí dice que todavía no hay actividad
    expect(screen.getByText(t.calendar.detailNothingToday)).toBeVisible();
  });

  it('un día con una clase vista y un cuestionario enviado no dice que no hubo actividad', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: (_api, user) => {
        recordStudyMark(user.id, 'lesson');
        recordStudyMark(user.id, 'quiz');
        return Promise.resolve();
      },
    });
    await screen.findByRole('region', { name: text.title }, WAIT);
    const day = landingLaneText.calendar.day;
    expect(screen.getByText(day.lesson)).toBeVisible();
    expect(screen.getByText(day.quiz)).toBeVisible();
    expect(screen.queryByText(t.calendar.detailNothingToday)).toBeNull();
    expect(screen.queryByText(t.calendar.todayCount(0))).toBeNull();
    // También salen en el plan de hoy y en el día de la rejilla, como lo hecho
    const plan = screen.getByRole('region', { name: t.calendar.todayPlan.title });
    expect(within(plan).getByText(day.lessonLong)).toBeVisible();
    expect(within(plan).getByText(day.quizLong)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/pregunta|sesiones|simulador|enarm/i);
  });

  it('una sesión de simulador que la cuenta traía de antes no se pinta', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: async (api, user) => {
        await api.recordEvent({
          id: newId(),
          userId: user.id,
          at: new Date().toISOString(),
          tz: user.timeZone,
          schemaVersion: 1,
          sessionId: newId(),
          type: 'session_ended',
          payload: {
            kind: 'practice',
            items: 20,
            correct: 12,
            durationMs: 600_000,
            reason: 'completed',
            xp: 0,
          },
        });
      },
    });
    await screen.findByRole('region', { name: text.title }, WAIT);
    expect(document.body.textContent).not.toMatch(/simulador|reactivo/i);
  });

  it('sin tarjetas que repasar lo dice y no ofrece un archivo vacío', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const card = await screen.findByRole('region', { name: text.title }, WAIT);
    expect(within(card).getByText(text.empty)).toBeVisible();
    expect(within(card).queryByRole('button', { name: text.action })).toBeNull();
  });

  it('con tarjetas programadas baja un .ics con un evento por día cargado', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:prueba';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    app = await renderApp(SCREENS.calendar.path, {
      seed: async (api, user) => {
        const now = new Date().toISOString();
        const deck: Deck = {
          id: newId(),
          name: 'Mazo de prueba',
          description: '',
          ownerId: user.id,
          origin: 'manual',
          visibility: 'private',
          isDemo: false,
          createdAt: now,
        };
        await api.repos.decks.put(deck);
        for (let index = 0; index < 3; index += 1) {
          await api.repos.cards.put({
            id: newId(),
            noteId: newId(),
            deckId: deck.id,
            ordinal: 0,
            createdAt: now,
          });
        }
      },
    });
    const card = await screen.findByRole('region', { name: text.title }, WAIT);
    const button = await within(card).findByRole('button', { name: text.action }, WAIT);
    expect(within(card).getByText(text.hint)).toBeVisible();
    await userEvent.setup().click(button);
    expect(click).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
    const ics = await (created[0] as Blob).text();
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics).toMatch(/UID:repasos-\d{8}@studiare/);
    expect(ics).toMatch(/SUMMARY:Studiare\. \d+ tarjetas? por repasar/);
    expect(ics).not.toMatch(/examen|parcial|enarm/i);
  });
});
