// @vitest-environment jsdom
// Las piezas del intento, con la estructura de Moodle. Las usan el cuestionario y el simulador, así que se prueban solas
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assessmentText } from '@/i18n/lanes/assessment';
import { AttemptSummary } from './AttemptSummary';
import { QuestionInfoBox } from './QuestionInfoBox';
import { QuestionNavigator, type AttemptQuestion } from './QuestionNavigator';
import { SubmitDialog } from './SubmitDialog';
import { TimerPill } from './TimerPill';

afterEach(cleanup);

const text = assessmentText;
const items: AttemptQuestion[] = [
  { id: 'a', prompt: 'Primera', answered: true, flagged: false },
  { id: 'b', prompt: 'Segunda', answered: false, flagged: true },
  { id: 'c', prompt: 'Tercera', answered: false, flagged: false },
];

describe('QuestionInfoBox', () => {
  const box = (extra: Partial<Parameters<typeof QuestionInfoBox>[0]> = {}) => (
    <QuestionInfoBox
      number={2}
      total={3}
      answered={false}
      graded
      flagged={false}
      onToggleFlag={() => undefined}
      {...extra}
    />
  );

  it('dice el número, el estado y cuánto puntúa', () => {
    const view = render(box());
    expect(screen.getByRole('heading', { name: 'Pregunta 2 de 3' })).toBeVisible();
    expect(screen.getByText(text.question.unanswered)).toBeVisible();
    expect(screen.getByText(text.question.points)).toBeVisible();
    view.rerender(box({ answered: true, graded: false }));
    expect(screen.getByText(text.question.answered)).toBeVisible();
    expect(screen.getByText(text.question.ungraded)).toBeVisible();
    expect(screen.queryByText(text.question.points)).toBeNull();
  });

  it('marcar y quitar la marca cambian el texto del botón, no solo el color', async () => {
    const onToggleFlag = vi.fn();
    const view = render(box({ onToggleFlag }));
    await userEvent.click(screen.getByRole('button', { name: text.question.flag }));
    expect(onToggleFlag).toHaveBeenCalledTimes(1);
    view.rerender(box({ flagged: true }));
    expect(screen.getByRole('button', { name: text.question.unflag })).toBeVisible();
  });
});

describe('QuestionNavigator', () => {
  it('un cuadro por pregunta con su estado en palabras, la actual señalada y las cuentas', async () => {
    const onSelect = vi.fn();
    render(<QuestionNavigator items={items} current={1} onSelect={onSelect} />);
    const nav = within(screen.getByRole('navigation', { name: text.navigation.title }));
    expect(nav.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'Pregunta 1, respondida',
      'Pregunta 2, sin responder, marcada',
      'Pregunta 3, sin responder',
    ]);
    expect(nav.getByRole('button', { current: 'page' })).toHaveAccessibleName(/Pregunta 2/);
    expect(nav.getByText(text.navigation.answeredCount(1))).toBeVisible();
    expect(nav.getByText(text.navigation.unansweredCount(2))).toBeVisible();
    expect(nav.getByText(text.navigation.flaggedCount(1))).toBeVisible();
    await userEvent.click(nav.getByRole('button', { name: /Pregunta 3/ }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe('AttemptSummary', () => {
  const summary = (extra: Partial<Parameters<typeof AttemptSummary>[0]> = {}) => (
    <AttemptSummary
      items={items}
      sending={false}
      onSelect={() => undefined}
      onBack={() => undefined}
      onSubmit={() => undefined}
      {...extra}
    />
  );

  it('dice cuántas faltan, el estado de cada una y regresa a la que se toca', async () => {
    const onSelect = vi.fn();
    render(summary({ onSelect }));
    expect(screen.getByText(text.summary.missing(2))).toBeVisible();
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent(text.question.answered);
    expect(rows[2]).toHaveTextContent(text.summary.flagged);
    expect(rows[2]).toHaveTextContent(text.question.unanswered);
    await userEvent.click(screen.getByRole('button', { name: /Segunda/ }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('con todo respondido lo dice, y mientras envía no deja enviar otra vez', async () => {
    const onSubmit = vi.fn();
    const done = items.map((item) => ({ ...item, answered: true }));
    const view = render(summary({ items: done, onSubmit }));
    expect(screen.getByText(text.summary.allAnswered)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: text.summary.submit }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    view.rerender(summary({ items: done, onSubmit, sending: true }));
    await userEvent.click(screen.getByRole('button', { name: text.summary.submitting }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('SubmitDialog', () => {
  it('avisa cuántas faltan y que ya no se puede cambiar, y empieza en seguir', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<SubmitDialog open unanswered={2} onConfirm={onConfirm} onCancel={onCancel} />);
    const dialog = within(screen.getByRole('alertdialog', { name: text.confirm.title }));
    expect(dialog.getByText(text.confirm.body(2))).toBeVisible();
    expect(dialog.getByRole('button', { name: text.confirm.cancel })).toHaveFocus();
    await userEvent.click(dialog.getByRole('button', { name: text.summary.submit }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('TimerPill', () => {
  it('muestra el tiempo sin anunciar cada segundo y avisa una vez cuando queda poco', () => {
    const view = render(<TimerPill secondsLeft={300} totalSeconds={600} />);
    const timer = screen.getByRole('timer', { name: text.timer.label });
    expect(timer).toHaveTextContent('5:00');
    expect(timer).toHaveAttribute('aria-live', 'off');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    view.rerender(<TimerPill secondsLeft={60} totalSeconds={600} />);
    expect(screen.getByRole('status')).toHaveTextContent(text.timer.low);
    expect(screen.getByText(text.timer.low, { selector: '[aria-hidden]' })).toBeVisible();
    // La compacta esconde el rótulo en el teléfono y conserva el nombre del reloj
    view.rerender(<TimerPill secondsLeft={300} totalSeconds={600} compact />);
    expect(screen.getByText(text.timer.label)).toHaveClass('max-sm:hidden');
    expect(screen.getByRole('timer', { name: text.timer.label })).toBeVisible();
  });
});
