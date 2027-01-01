// @vitest-environment jsdom
// Progreso de pregrado dice la racha y qué cuenta para ella. Un día cuenta con repasar tarjetas, ver una clase o
// enviar un cuestionario. Corre con la audiencia pregrado, la de por omisión
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { makeUser } from '@/data/testing/fixtures';
import { landingLaneText } from '@/i18n/lanes/landing';
import { t } from '@/i18n/es-MX';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { recordStudyMark } from './studyMarks';

vi.setConfig({ testTimeout: 30_000 });

/** El ancho de la ventana. jsdom no trae matchMedia, y sin él la pantalla se ve como en el teléfono */
function screenWidth(rem: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: rem >= Number(/min-width: ([\d.]+)rem/.exec(query)?.[1] ?? Infinity),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

let app: RenderedApp | undefined;
beforeEach(() => {
  screenWidth(90);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await resetApp(app?.api);
  app = undefined;
});

const text = landingLaneText.progress.streak;
const WAIT = { timeout: 15_000 };
const card = () => screen.findByRole('region', { name: text.title }, WAIT);

describe.runIf(isPregradoBuild())('Progreso de pregrado, racha', () => {
  it('dice qué cuenta para la racha, y sin estudio de hoy que todavía no cuenta', async () => {
    app = await renderApp(SCREENS.progress.path);
    const streak = await card();
    await userEvent.click(within(streak).getByText(progressStudentText.how));
    expect(within(streak).getByText(text.rule)).toBeVisible();
    expect(within(streak).getByText(text.days(0))).toBeVisible();
    expect(within(streak).getByRole('status')).toHaveTextContent(text.todayPending);
    expect(
      within(streak)
        .getAllByRole('listitem')
        .map((item) => item.dataset.done),
    ).toEqual(['false', 'false', 'false']);
  });

  it('trae los anillos por curso, la carga que viene y el mapa de actividad', async () => {
    app = await renderApp(SCREENS.progress.path);
    await card();
    for (const name of [progressStudentText.courses.title, t.progress.futureLoad.title]) {
      expect(await screen.findByRole('region', { name }, WAIT)).toBeVisible();
    }
    expect(
      await screen.findByRole('heading', { name: progressStudentText.activity.title }, WAIT),
    ).toBeVisible();
  });

  it('en el teléfono van en dos pestañas, y el mapa es de tres meses', async () => {
    screenWidth(24);
    app = await renderApp(SCREENS.progress.path);
    await card();
    expect(
      await screen.findByRole('heading', { name: progressStudentText.activity.phoneTitle }, WAIT),
    ).toBeVisible();
    const load = { name: t.progress.futureLoad.title };
    expect(screen.queryByRole('region', load)).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: progressStudentText.tabs.load }));
    expect(await screen.findByRole('region', load, WAIT)).toBeVisible();
    expect(screen.queryByRole('region', { name: text.title })).toBeNull();
  });

  it('una clase vista hoy en este dispositivo ya cuenta, sin repasar tarjetas', async () => {
    const user = makeUser();
    recordStudyMark(user.id, 'lesson');
    app = await renderApp(SCREENS.progress.path, { user });
    const streak = await card();
    expect(await within(streak).findByText(text.days(1), undefined, WAIT)).toBeVisible();
    expect(within(streak).getByRole('status')).toHaveTextContent(text.todayDone);
    expect(
      within(streak)
        .getAllByRole('listitem')
        .map((item) => item.dataset.done),
    ).toEqual(['false', 'true', 'false']);
  });

  it('un cuestionario enviado mientras la pantalla está abierta se refleja sin recargar', async () => {
    app = await renderApp(SCREENS.progress.path);
    const streak = await card();
    expect(within(streak).getByRole('status')).toHaveTextContent(text.todayPending);
    recordStudyMark(app.user.id, 'quiz');
    expect(await within(streak).findByText(text.todayDone, undefined, WAIT)).toBeVisible();
    expect(within(streak).getByText(text.days(1))).toBeVisible();
  });
});
