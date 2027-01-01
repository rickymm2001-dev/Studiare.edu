// @vitest-environment jsdom
// La racha de pregrado en Progreso. Dice qué cuenta y cuál de las tres cosas ya se hizo hoy
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { DayReasons, StreakState } from '@/engines/streak';
import { landingLaneText } from '@/i18n/lanes/landing';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { presetFromRouteState } from '../review/reviewPreset';
import { StudyStreakCard } from './StudyStreakCard';

afterEach(cleanup);

const text = landingLaneText.progress.streak;
const streak = (patch: Partial<StreakState> = {}): StreakState => ({
  current: 0,
  best: 0,
  freezesAvailable: 0,
  freezeDays: [],
  todayMet: false,
  closedDays: [],
  ...patch,
});
/** Lo que lleva la ruta a la que se llegó */
function RouteState() {
  return <span data-testid="ruta">{JSON.stringify(useLocation().state)}</span>;
}
const NOTHING: DayReasons = { goal: false, cards: false, lesson: false, quiz: false };

describe('StudyStreakCard', () => {
  it('dice la racha, la mejor racha y, al abrir Cómo se cuenta, qué cuenta para ella', async () => {
    render(<StudyStreakCard streak={streak({ current: 4, best: 12 })} today={NOTHING} />);
    const card = screen.getByRole('region', { name: 'Días seguidos de estudio' });
    expect(within(card).getByText('4 días')).toBeVisible();
    expect(within(card).getByText('Tu mejor marca es de 12 días seguidos.')).toBeVisible();
    expect(within(card).getByText(text.rule)).not.toBeVisible();
    await userEvent.click(within(card).getByText(progressStudentText.how));
    expect(within(card).getByText(text.rule)).toBeVisible();
    expect(text.rule).toContain('repasas al menos una tarjeta');
    expect(text.rule).toContain('una clase');
    expect(text.rule).toContain('un cuestionario');
    expect(within(card).getByText(text.deviceNote)).toBeVisible();
  });

  it('marca cuál de las tres cosas ya se hizo hoy, también para el lector de pantalla', () => {
    render(
      <StudyStreakCard
        streak={streak({ current: 1, best: 1, todayMet: true })}
        today={{ goal: false, cards: false, lesson: true, quiz: false }}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      `Repasar tarjetas${text.pending}`,
      `Ver una clase${text.done}`,
      `Enviar un cuestionario${text.pending}`,
    ]);
    expect(items.map((item) => item.dataset.done)).toEqual(['false', 'true', 'false']);
    expect(screen.getByRole('status')).toHaveTextContent(text.todayDone);
    expect(screen.getByText('1 día')).toBeVisible();
    expect(screen.getByText('Tu mejor marca es de 1 día.')).toBeVisible();
  });

  it('con el día de hoy dice cuántos de los últimos siete cuentan y empieza el repaso de una vez', async () => {
    const closed = (day: string, goalMet: boolean) => ({ day, goalMet, freezeUsed: false });
    render(
      <MemoryRouter>
        <StudyStreakCard
          streak={streak({
            todayMet: true,
            closedDays: [
              // Hace más de siete días ya no entra
              closed('2027-01-08', true),
              closed('2027-01-13', true),
              closed('2027-01-14', false),
            ],
          })}
          today={NOTHING}
          day="2027-01-15"
        />
        <RouteState />
      </MemoryRouter>,
    );
    expect(screen.getByRole('img', { name: progressStudentText.week.label(2) })).toBeVisible();
    const review = screen.getByRole('link', { name: progressStudentText.week.review });
    expect(review).toHaveAttribute('href', '/repasar');
    await userEvent.click(review);
    expect(
      presetFromRouteState(JSON.parse(screen.getByTestId('ruta').textContent || 'null')),
    ).toEqual({ mode: 'today', unitId: null, start: true });
  });

  it('sin nada hoy dice que todavía no cuenta', () => {
    render(<StudyStreakCard streak={streak({ current: 3, best: 3 })} today={NOTHING} />);
    expect(screen.getByRole('status')).toHaveTextContent(text.todayPending);
  });

  it('los textos para el alumno no llevan dos puntos', () => {
    const all = [
      text.title,
      text.days(2),
      text.best(2),
      text.rule,
      text.deviceNote,
      text.todayTitle,
      text.todayDone,
      text.todayPending,
      ...Object.values(text.items),
      text.done,
      text.pending,
    ];
    for (const line of all) expect(line).not.toContain(':');
  });
});
