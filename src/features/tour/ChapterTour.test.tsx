// @vitest-environment jsdom
// El recorrido de pregrado por capítulos, con pantallas de mentira. Los pasos sobre el menú (el primer capítulo) los
// cubren Tour.test.tsx y pregradoTour.test.ts
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourTexts } from '@/i18n/tour';
import { ChapterTour } from './ChapterTour';
import { readProgress, saveResume } from './chapters';
import { markTourPending, readTourState } from './steps';

const USER = 'ana';
const text = tourTexts.chapters;
const onDone = vi.fn();
const navigate = vi.fn();

function renderTour() {
  return render(
    <ChapterTour
      trigger="settings"
      userId={USER}
      onDone={onDone}
      pathname="/"
      navigate={navigate}
    />,
  );
}

const chapterButton = (name: string) =>
  within(screen.getByRole('list', { name: text.listLabel })).getByRole('button', {
    name: new RegExp(`^${name} `),
  });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  onDone.mockClear();
  navigate.mockClear();
});
afterEach(cleanup);

describe('lista de capítulos', () => {
  it('abre con los tres capítulos y saltarla deja al alumno como visto sin moverlo', async () => {
    markTourPending(USER);
    renderTour();
    expect(screen.getByRole('dialog', { name: text.title })).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: text.listLabel })).getAllByRole('button'),
    ).toHaveLength(3);
    await press(text.skipAll);
    expect(onDone).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
    expect(readTourState().handled).toEqual([USER]);
  });

  it('retoma donde se quedó', async () => {
    saveResume(USER, 'lesson', 2);
    renderTour();
    expect(screen.getByRole('dialog', { name: text.resumeTitle })).toBeInTheDocument();
    await press(text.resume(3));
    expect(
      screen.getByRole('dialog', { name: new RegExp(text.steps.lesson.doubt.title) }),
    ).toBeInTheDocument();
  });
});

describe('un capítulo', () => {
  it('se recorre con sus prácticas, cierra con lo aprendido y queda visto', async () => {
    markTourPending(USER);
    renderTour();
    await userEvent.click(chapterButton(text.names.lesson.name));

    const field = screen.getByRole('textbox', { name: text.practice.noteField });
    await userEvent.type(field, 'Mi nota{Enter}');
    expect(screen.getByText('Mi nota')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.noteSaved);
    await press(tourTexts.next);
    await press(text.practice.makeCard);
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.cardMade);
    await press(tourTexts.next);
    await press(tourTexts.next);
    await press(text.practice.markSeen);
    await press(tourTexts.next);

    // El último paso abre Apuntes. Sin la pantalla pintada va al centro tras la espera
    expect(navigate).toHaveBeenCalledWith('/apuntes');
    await screen.findByText(text.steps.lesson.folders.text, undefined, { timeout: 5000 });
    // El alumno no queda como visto a la mitad, o el marco desmontaría el recorrido
    expect(readTourState().handled).toEqual([]);
    await press(tourTexts.finish);

    expect(screen.getByRole('dialog', { name: text.names.lesson.done })).toBeInTheDocument();
    expect(readProgress(USER)).toEqual({ seen: ['lesson'] });
    await press(text.nextChapter(text.names.review.name));
    await screen.findByText(text.steps.review.today.text, undefined, { timeout: 5000 });
  }, 20_000);

  it('Escape sale y recuerda el paso', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.lesson.name));
    await press(tourTexts.next);
    await userEvent.keyboard('{Escape}');
    expect(onDone).toHaveBeenCalledOnce();
    expect(readProgress(USER).at).toEqual({ chapter: 'lesson', step: 1 });
    expect(readTourState().handled).toEqual([USER]);
  });

  it('señala lo que hay en la pantalla y deja practicar una tarjeta', async () => {
    const page = document.createElement('div');
    page.setAttribute('data-tour-screen', 'review');
    page.innerHTML = '<section aria-labelledby="resumen-repaso">Hoy</section>';
    document.body.append(page);
    const section = page.querySelector('section') as HTMLElement;
    const scrolled = vi.fn();
    section.scrollIntoView = scrolled;
    vi.spyOn(section, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 10, 10),
    ] as unknown as DOMRectList);
    renderTour();
    await userEvent.click(chapterButton(text.names.review.name));
    await vi.waitFor(
      () => {
        expect(scrolled).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );
    await press(tourTexts.next);
    await press(text.practice.reveal);
    await press('Bien');
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.rated('Bien'));
    await press(tourTexts.next);
    await press(text.practice.suspend);
    await press(text.practice.undo);
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.restored);
    act(() => {
      page.remove();
    });
  }, 20_000);
});
