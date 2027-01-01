// @vitest-environment jsdom
// El Calendario de pregrado, con la bandera studentDates apagada y prendida. El mes, la agenda, los filtros, Mi día y el .ics,
// que vive en Más opciones. No trae el plan por semanas ni exámenes del ENARM.
// Corre con la audiencia pregrado, la de por omisión
import 'fake-indexeddb/auto';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { writeCachedDates } from '@/data/catalog/studentDates';
import { newId } from '@/data/ids';
import type { Deck } from '@/data/schemas/decks';
import { seedManualCards } from '@/data/testing/seedCards';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { recordStudyMark } from '../progress/studyMarks';
import { CALENDAR_PREFS_KEY_PREFIX } from './calendarPrefs';
import { longDay } from './dayFormat';

vi.setConfig({ testTimeout: 30_000 });

let app: RenderedApp | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  cleanup();
  await resetApp(app?.api);
  localStorage.clear();
  app = undefined;
});

const text = landingLaneText.calendar.export;
const own = studentCalendarText;
const WAIT = { timeout: 15_000 };

const ready = () => screen.findByRole('region', { name: own.day.title }, WAIT);
/** Abre el .ics desde Más opciones */
const openExport = async () => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: own.more }, WAIT));
  await user.click(await screen.findByRole('menuitem', { name: own.exportItem }));
  return screen.findByRole('dialog', { name: text.title });
};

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

describe.runIf(isPregradoBuild())('Calendario de pregrado', () => {
  it('con la bandera apagada no hay fechas, ni sus filtros, ni manera de agregar, ni el plan hasta el examen', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /agregar/i })).toBeNull();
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
    await ready();
    expect(screen.queryByRole('region', { name: studentDatesText.calendar.title })).toBeNull();
    expect(document.body.textContent).not.toMatch(/parcial/i);
  });

  it('con la bandera prendida pinta la sección, la píldora, Mi día y el filtro de la materia', async () => {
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
    const day = screen.getByRole('region', { name: own.day.title });
    expect(within(day).getByText('Parcial de Bioquímica')).toBeVisible();
    const today = longDay(studyDayOf(new Date(), app.user.timeZone));
    const cell = () =>
      within(screen.getByRole('table', { name: /^Calendario de/ })).getByRole('button', {
        name: new RegExp(`^${today}`),
      });
    expect(cell()).toHaveAccessibleName(/Parcial de Bioquímica/);

    // Apagar la materia la quita del mes y no de Mi día, y se recuerda en este navegador
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Bioquímica' }));
    expect(cell()).not.toHaveAccessibleName(/Parcial/);
    expect(within(day).getByText('Parcial de Bioquímica')).toBeVisible();
    expect(localStorage.getItem(`${CALENDAR_PREFS_KEY_PREFIX}${app.user.id}`)).toContain(
      'subject:',
    );
    expect(screen.getByRole('switch', { name: own.calendars.onlyExams })).not.toBeChecked();

    // Donde las casillas no están a la vista, un renglón lo avisa y Ver todo las prende
    expect(screen.getByText(own.filtered.some)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: own.filtered.showAll }));
    expect(cell()).toHaveAccessibleName(/Parcial de Bioquímica/);
    expect(screen.queryByText(own.filtered.some)).toBeNull();
    expect(document.activeElement).toHaveAttribute('id', 'calendario-centro');
    await user.click(screen.getByRole('switch', { name: own.calendars.onlyExams }));
    expect(screen.getByText(own.filtered.onlyExams)).toBeInTheDocument();
  });

  it('en una laptop se va la columna izquierda y Mi día queda al lado del mes', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const day = await ready();
    // jsdom no mide, así que se fijan los cortes. A 1280 px el contenido mide unos 62rem
    const table = screen.getByRole('table', { name: /^Calendario de/ });
    const center = table.closest('section');
    const surface = center?.parentElement;
    expect(surface).toHaveClass(
      '@[56rem]:grid-cols-[minmax(0,1fr)_15.75rem]',
      '@[66rem]:grid-cols-[13rem_minmax(0,1fr)_15.75rem]',
    );
    expect(center?.previousElementSibling).toHaveClass('hidden', '@[66rem]:flex');
    expect(center?.previousElementSibling).not.toHaveClass('@[56rem]:flex');
    expect(center?.nextElementSibling).toContainElement(day);
    expect(center?.nextElementSibling?.className).not.toContain('col-span');
  });

  it('sin repasos para hoy no pinta Empezar ahora, que antes llevaba a un simulador que pregrado no tiene', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    expect(screen.queryByRole('link', { name: t.calendar.detail.start })).toBeNull();
  });

  it('con tarjetas para hoy, Empezar ahora abre la sesión de una vez, y Atrás regresa al Calendario', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: async (api, user) => {
        await seedManualCards(api, user, { count: 1, suspended: 0 });
      },
    });
    const start = await screen.findByRole('link', { name: t.calendar.detail.start }, WAIT);
    expect(start).toHaveAttribute('href', SCREENS.review.path);
    const { router } = app;
    await userEvent.setup().click(start);
    expect(await screen.findByText(t.review.progress(1, 1), undefined, WAIT)).toBeVisible();
    expect(router.state.location.pathname).toBe(shellNavText.paths.reviewSession);
    await act(() => router.navigate(-1));
    await screen.findByRole('link', { name: t.calendar.detail.start }, WAIT);
    expect(router.state.location.pathname).toBe(SCREENS.calendar.path);
  });

  it('hoy cuenta lo mismo que Repasar, que no junta el mismo día dos tarjetas de una nota', async () => {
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
        const noteId = newId();
        for (const ordinal of [0, 1]) {
          await api.repos.cards.put({
            id: newId(),
            noteId,
            deckId: deck.id,
            ordinal,
            createdAt: now,
          });
        }
      },
    });
    await screen.findByRole('link', { name: t.calendar.detail.start }, WAIT);
    const day = within(screen.getByRole('region', { name: own.day.title }));
    expect(day.getByText(t.calendar.pills.newCards(1))).toBeVisible();
    expect(day.queryByText(t.calendar.pills.newCards(2))).toBeNull();
  });

  it('Este mes dice la carga del mes, sin Sesiones hechas, que en pregrado siempre diría cero', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const month = await screen.findByRole('region', { name: t.calendar.month.title }, WAIT);
    expect(month).toHaveTextContent('No hay tarjetas previstas en');
    expect(within(month).queryByText(t.calendar.month.sessionsDone)).toBeNull();
  });

  it('no habla de preguntas ni de sesiones, y la leyenda no trae Sesiones hechas', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    expect(screen.queryByText(t.calendar.legendItems.sessions)).toBeNull();
    expect(screen.getByText(landingLaneText.calendar.legendDone)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/pregunta|sesiones|simulador|enarm/i);
    // Sin nada hecho, hoy sí dice que todavía no hay actividad
    expect(screen.getByText(t.calendar.detailNothingToday)).toBeVisible();
    // Cómo se lee está en Más opciones
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: own.more }));
    await user.click(await screen.findByRole('menuitem', { name: own.helpItem }));
    const help = await screen.findByRole('dialog', { name: own.helpItem });
    expect(within(help).getByText(landingLaneText.calendar.legend)).toBeVisible();
    expect(help.textContent).not.toMatch(/pregunta|sesiones|simulador|enarm|parcial/i);
  });

  it('un día con una clase vista y un cuestionario enviado no dice que no hubo actividad', async () => {
    app = await renderApp(SCREENS.calendar.path, {
      seed: (_api, user) => {
        recordStudyMark(user.id, 'lesson');
        recordStudyMark(user.id, 'quiz');
        return Promise.resolve();
      },
    });
    await ready();
    const day = landingLaneText.calendar.day;
    expect(screen.getByText(day.lesson)).toBeVisible();
    expect(screen.getByText(day.quiz)).toBeVisible();
    expect(screen.queryByText(t.calendar.detailNothingToday)).toBeNull();
    // También salen en el día de la rejilla
    expect(
      screen.getAllByRole('button', { name: new RegExp(`${day.lessonLong}. ${day.quizLong}`) }),
    ).toHaveLength(1);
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
    await ready();
    expect(document.body.textContent).not.toMatch(/simulador|reactivo/i);
  });

  it('sin tarjetas que repasar lo dice y no ofrece un archivo vacío', async () => {
    app = await renderApp(SCREENS.calendar.path);
    const card = await openExport();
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
    await screen.findByRole('link', { name: t.calendar.detail.start }, WAIT);
    const card = await openExport();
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

  it('la semana entera cabe en cualquier ancho, siete columnas iguales sin ancho mínimo ni desplazamiento', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    const table = screen.getByRole('table', { name: /^Calendario de/ });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(7);
    for (const row of within(table).getAllByRole('row').slice(1)) {
      expect(within(row).getAllByRole('button')).toHaveLength(7);
    }
    expect(table).toHaveClass('table-fixed', 'w-full');
    for (let node: HTMLElement | null = table; node; node = node.parentElement) {
      expect(node.className).not.toMatch(/overflow-x-auto|min-w-\[/);
    }
  });

  it('con el teclado se cambia de día y de mes, y el foco y Mi día van con él', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    const today = studyDayOf(new Date(), app.user.timeZone);
    const table = screen.getByRole('table', { name: /^Calendario de/ });
    const user = userEvent.setup();
    const start = table.querySelector<HTMLButtonElement>(`[data-day="${today}"]`);
    act(() => {
      start?.focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAttribute('data-day', addDays(today, 1));
    await user.keyboard('{ArrowLeft}{PageDown}');
    const next = (document.activeElement as HTMLElement).dataset.day ?? '';
    expect(next.slice(0, 7) > today.slice(0, 7)).toBe(true);
    const day = screen.getByRole('region', { name: own.day.title });
    expect(within(day).getByText(longDay(next))).toBeInTheDocument();
    // Solo un día entra con el tabulador
    expect(table.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: t.calendar.today }));
    expect(within(day).getByText(longDay(today))).toBeInTheDocument();
  });

  it('la Agenda se elige y se recuerda, y sin nada lo dice', async () => {
    app = await renderApp(SCREENS.calendar.path);
    await ready();
    await userEvent.setup().click(screen.getByRole('button', { name: own.view.agenda }));
    expect(screen.getByText(own.agenda.empty)).toBeVisible();
    expect(screen.getByRole('button', { name: own.agendaNext })).toBeVisible();
    expect(screen.queryByRole('table', { name: /^Calendario de/ })).toBeNull();
    expect(localStorage.getItem(`${CALENDAR_PREFS_KEY_PREFIX}${app.user.id}`)).toContain('agenda');
  });
});
