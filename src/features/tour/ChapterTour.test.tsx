// @vitest-environment jsdom
// El recorrido de pregrado por capítulos, con pantallas de mentira. Los pasos sobre el menú (el primer capítulo) los
// cubren Tour.test.tsx y pregradoTour.test.ts
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import * as featureFlags from '@/config/featureFlags';
import { tourTexts } from '@/i18n/tour';
import { ChapterTour } from './ChapterTour';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { COLOR_TONES, dateTone } from '../calendar/dateMarks';
import { ColorPractice, DatePractice } from './practice/CalendarPractice';
import { CHAPTER_IDS, markChapterSeen, readProgress, saveResume } from './chapters';
import { markTourPending, readTourState } from './steps';
import { TourHost } from './TourHost';
import { useTourRequest } from './tourRequest';

// Lo que el menú sabe de los créditos por invitar. Su propio hook pide un router y la nube
const invite = vi.hoisted(() => ({ withoutCredits: false }));
vi.mock('@/app/layout/useInviteWithoutCredits', () => ({
  useInviteWithoutCredits: () => invite.withoutCredits,
}));

const USER = 'ana';
const text = tourTexts.chapters;
const onDone = vi.fn();
const navigate = vi.fn();

const tour = (trigger: 'auto' | 'settings', pathname: string) => (
  <ChapterTour
    trigger={trigger}
    userId={USER}
    onDone={onDone}
    pathname={pathname}
    navigate={navigate}
  />
);
const renderTour = (trigger: 'auto' | 'settings' = 'settings', pathname = '/') =>
  render(tour(trigger, pathname));

const chapterButton = (name: string) =>
  within(screen.getByRole('list', { name: text.listLabel })).getByRole('button', {
    name: new RegExp(`^${name} `),
  });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  onDone.mockClear();
  navigate.mockClear();
  invite.withoutCredits = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Una pantalla de mentira con su marca. Lo que trae data-shown ocupa lugar y guarda si se le dio a la vista */
function fakePage(screenKey: string, html: string) {
  const page = document.createElement('div');
  page.setAttribute('data-tour-screen', screenKey);
  page.innerHTML = html;
  document.body.append(page);
  const scrolled = vi.fn();
  for (const element of page.querySelectorAll<HTMLElement>('[data-shown]')) {
    element.scrollIntoView = () => {
      scrolled(element.dataset.shown);
    };
    vi.spyOn(element, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 10, 10),
    ] as unknown as DOMRectList);
  }
  return { page, scrolled };
}

describe('lista de capítulos', () => {
  it('abre con los seis capítulos y saltarla deja al alumno como visto sin moverlo', async () => {
    markTourPending(USER);
    renderTour('auto');
    expect(screen.getByRole('dialog', { name: text.title })).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: text.listLabel })).getAllByRole('button'),
    ).toHaveLength(6);
    await press(text.skipAll);
    expect(onDone).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
    expect(readTourState().handled).toEqual([USER]);
  });

  it('abierta desde Ayuda o Cuenta se cierra, no se salta', async () => {
    renderTour();
    expect(screen.queryByRole('button', { name: text.skipAll })).toBeNull();
    await press(text.close);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('con todo visto no dice que sigas donde te quedaste ni ofrece empezar', () => {
    for (const id of CHAPTER_IDS) markChapterSeen(USER, id);
    renderTour();
    expect(screen.getByRole('dialog', { name: text.title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.start })).toBeNull();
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

describe('Conoce Studiare', () => {
  const basics = (step: number) =>
    screen.findByRole(
      'dialog',
      { name: new RegExp(`^${text.progress(text.names.basics.name, step, 6)} `) },
      { timeout: 5000 },
    );

  it('saltar el capítulo pasa al siguiente sin cerrar el recorrido', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.basics.name));
    await basics(1);
    expect(screen.queryByRole('button', { name: tourTexts.skip })).toBeNull();
    await press(text.skipChapter);
    expect(
      screen.getByRole('dialog', { name: new RegExp(text.steps.lesson.note.title) }),
    ).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  }, 20_000);

  it('se retoma donde iba y al terminarlo queda visto', async () => {
    saveResume(USER, 'basics', 5);
    renderTour();
    await press(text.resume(6));
    await basics(6);
    // El paso señala algo de otra pantalla y el botón hace caso cuando ya se ve
    // Sin matchMedia es un teléfono, así que se lee lo que se hace con el dedo
    await screen.findByText(text.steps.basics.search.phoneText, undefined, { timeout: 5000 });
    await vi.waitFor(
      async () => {
        await press(tourTexts.finish);
        expect(screen.getByRole('dialog', { name: text.names.basics.done })).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole('dialog', { name: text.names.basics.done })).toBeInTheDocument();
    expect(readProgress(USER)).toEqual({ seen: ['basics'] });
    expect(onDone).not.toHaveBeenCalled();
  }, 20_000);

  it('a quien lo recibe al registrarse, salir lo lleva a Inicio', async () => {
    renderTour('auto');
    await userEvent.click(chapterButton(text.names.basics.name));
    await basics(1);
    await press(text.leave);
    expect(onDone).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenLastCalledWith('/');
  }, 20_000);

  it('quien lo pidió en Ayuda y sale con Escape se queda en Ayuda, no en Inicio', async () => {
    const { rerender } = renderTour('settings', '/ayuda');
    await userEvent.click(chapterButton(text.names.basics.name));
    await basics(1);
    // El primer paso se ve en Inicio
    expect(navigate).toHaveBeenLastCalledWith('/');
    rerender(tour('settings', '/'));
    await userEvent.keyboard('{Escape}');
    expect(onDone).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenLastCalledWith('/ayuda');
  }, 20_000);
});

describe('el anfitrión', () => {
  it.runIf(isPregradoBuild())('con el menú de pregrado abre los capítulos', () => {
    const nav = document.createElement('nav');
    nav.innerHTML = '<a data-tour="nav-catalog"></a>';
    document.body.append(nav);
    useTourRequest.setState({ trigger: 'settings' });
    render(<TourHost userId={USER} pathname="/" navigate={navigate} />);
    expect(screen.getByRole('dialog', { name: text.title })).toBeInTheDocument();
    useTourRequest.getState().clear();
    nav.remove();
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
    await press(text.nextChapter(text.names.tools.name));
    expect(
      screen.getByRole('dialog', { name: new RegExp(text.steps.tools.indent.title) }),
    ).toBeInTheDocument();
  }, 20_000);

  it('las prácticas de las herramientas responden y no guardan nada', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.tools.name));
    const before = localStorage.length;
    await press(lessonStudyPanelText.composer.indent);
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.indented);
    await press(lessonStudyPanelText.composer.outdent);
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.outdented);

    // En la caja Tab mete y Mayús con Tab saca. Sin nada que mover la tecla sigue su camino
    const line = screen.getByRole('textbox', { name: text.practice.childField });
    await userEvent.click(line);
    await userEvent.keyboard('{Tab}');
    expect(line).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.indented);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(line).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.outdented);
    await userEvent.keyboard('{Tab}{Tab}');
    expect(
      screen.getByRole('button', { name: lessonStudyPanelText.composer.indent }),
    ).toHaveFocus();
    await press(tourTexts.next);
    // Las tarjetas salen del mismo motor que los apuntes
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.cardsOut(1));
    await press('::');
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.cardsOut(2));
    await press(tourTexts.next);
    await press(lessonStudyPanelText.composer.minute);
    expect(screen.getByRole('status')).toHaveTextContent(text.practice.minuteSaved);
    expect(localStorage.length).toBe(before);
  });

  it('sin fechas encendidas el Calendario no enseña a anotar ninguna', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.calendar.name));
    await screen.findByText(text.steps.calendar.month.text, undefined, { timeout: 5000 });
    // El botón hace caso hasta que el paso está listo. Sin la pantalla pintada, tras la espera
    await vi.waitFor(
      async () => {
        if (screen.queryByText(text.steps.calendar.month.text)) await press(tourTexts.next);
        expect(screen.getByRole('dialog').textContent).toContain(text.steps.calendar.views.text);
      },
      { timeout: 12_000 },
    );
  }, 20_000);

  it('Escape sale y recuerda el paso', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.lesson.name));
    await press(tourTexts.next);
    await userEvent.keyboard('{Escape}');
    expect(onDone).toHaveBeenCalledOnce();
    expect(readProgress(USER).at).toEqual({ chapter: 'lesson', step: 1, key: 'card' });
    expect(readTourState().handled).toEqual([USER]);
  });

  it('los botones van al pie, fuera de lo que se desplaza, en la lista, en un paso y en el cierre', async () => {
    renderTour();
    const scroller = () => screen.getByRole('dialog').querySelector('.overflow-y-auto');
    const outside = (name: string) => {
      const button = screen.getByRole('button', { name });
      expect(scroller()).not.toBeNull();
      expect(scroller()).not.toContainElement(button);
    };
    expect(screen.getByRole('dialog')).not.toHaveClass('overflow-y-auto');
    outside(text.start);
    outside(text.close);
    await userEvent.click(chapterButton(text.names.lesson.name));
    outside(tourTexts.next);
    outside(text.skipChapter);
    for (let step = 0; step < 4; step += 1) await press(tourTexts.next);
    await screen.findByRole('button', { name: tourTexts.finish }, { timeout: 5000 });
    outside(tourTexts.back);
    await press(tourTexts.finish);
    expect(scroller()).toContainElement(screen.getByText(text.learned));
    outside(text.showChapters);
  }, 20_000);

  it('al salir, el foco vuelve a Ver el recorrido, y si ya no está en pantalla va al título', async () => {
    const page = document.createElement('div');
    page.setAttribute('data-tour-screen', 'help');
    page.innerHTML = '<h1 tabindex="-1">Ayuda</h1><button>Ver el recorrido</button>';
    document.body.append(page);
    const opener = page.querySelector('button') as HTMLButtonElement;
    vi.spyOn(opener, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 10, 10),
    ] as unknown as DOMRectList);
    for (const stays of [true, false]) {
      opener.focus();
      const view = renderTour();
      if (!stays) opener.remove();
      onDone.mockImplementationOnce(() => {
        view.unmount();
      });
      await press(text.close);
      await vi.waitFor(() => {
        expect(stays ? opener : page.querySelector('h1')).toHaveFocus();
      });
    }
    page.remove();
  });

  it('si un paso ya cambió de pantalla, al salir regresa a donde se pidió y el foco va a su botón', async () => {
    const page = document.createElement('main');
    page.id = 'contenido';
    page.innerHTML = '<h1 tabindex="-1">Repasar</h1>';
    document.body.append(page);
    const { rerender } = renderTour('settings', '/ayuda');
    await userEvent.click(chapterButton(text.names.lesson.name));
    // El capítulo lo llevó a otra pantalla
    rerender(tour('settings', '/repasar'));
    navigate.mockImplementationOnce(() => {
      page.innerHTML =
        '<h1 tabindex="-1">Ayuda</h1><button data-tour-request="">Ver el recorrido</button>';
      vi.spyOn(page.querySelector('button') as HTMLElement, 'getClientRects').mockReturnValue([
        new DOMRect(0, 0, 10, 10),
      ] as unknown as DOMRectList);
    });
    onDone.mockImplementationOnce(cleanup);
    await userEvent.keyboard('{Escape}');
    expect(navigate).toHaveBeenLastCalledWith('/ayuda');
    await vi.waitFor(() => {
      expect(page.querySelector('button')).toHaveFocus();
    });
    page.remove();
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

describe('lo que cambia con el alumno y con su equipo', () => {
  const step = (chapter: string, title: string) =>
    screen.findByRole(
      'dialog',
      { name: new RegExp(`^${chapter}, paso \\d+ de \\d+ .*${title}`) },
      { timeout: 5000 },
    );

  it('sin cursos, el paso de Mis cursos señala su entrada del menú', async () => {
    const { page, scrolled } = fakePage(
      'myCourses',
      '<a data-tour="nav-myCourses" data-shown="menu"></a>',
    );
    saveResume(USER, 'basics', 3, 'myCourses');
    renderTour('settings', '/mis-cursos');
    await press(text.resume(4));
    await step(text.names.basics.name, text.steps.basics.myCourses.title);
    await vi.waitFor(
      () => {
        expect(scrolled).toHaveBeenCalledWith('menu');
      },
      { timeout: 5000 },
    );
    page.remove();
  }, 20_000);

  it('mientras busca lo que señala, Siguiente dice que no está disponible', async () => {
    renderTour();
    await userEvent.click(chapterButton(text.names.basics.name));
    const next = screen.getByRole('button', { name: tourTexts.next });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    expect(next).not.toBeDisabled();
    await vi.waitFor(
      () => {
        expect(next).not.toHaveAttribute('aria-disabled');
      },
      { timeout: 5000 },
    );
  }, 20_000);

  it('sin teclado no hay paso de atajos, y con él sí', async () => {
    saveResume(USER, 'tools', 2, 'minute');
    renderTour();
    await press(text.resume(3));
    await press(tourTexts.next);
    // El que sigue a Minuto es la guía, que abre Apuntes
    await step(text.names.tools.name, text.steps.tools.guide.title);
    cleanup();
    localStorage.clear();

    stubViewport('wide');
    saveResume(USER, 'tools', 2, 'minute');
    renderTour();
    await press(text.resume(3));
    await press(tourTexts.next);
    expect(
      screen.getByRole('dialog', { name: new RegExp(text.steps.tools.shortcuts.title) }),
    ).toBeInTheDocument();
  });

  it('retoma por la clave del paso aunque los números se hayan recorrido', async () => {
    saveResume(USER, 'tools', 5, 'guide');
    renderTour();
    await press(text.resume(4));
    expect(
      screen.getByRole('dialog', { name: new RegExp(text.steps.tools.guide.title) }),
    ).toBeInTheDocument();
    expect(readProgress(USER).at).toEqual({ chapter: 'tools', step: 3, key: 'guide' });
  });

  it.each([
    [false, 'inviteRewards'],
    [true, 'invite'],
  ] as const)(
    'sin créditos para la cuenta %s, invitar es %s',
    async (withoutCredits, key) => {
      vi.spyOn(featureFlags, 'isFeatureEnabled').mockReturnValue(true);
      invite.withoutCredits = withoutCredits;
      saveResume(USER, 'account', 3, key);
      renderTour();
      await press(text.resume(4));
      await step(text.names.account.name, text.steps.account[key].title);
      vi.restoreAllMocks();
    },
    20_000,
  );

  it('el último paso de la cuenta abre Ayuda y señala Ver el recorrido', async () => {
    const button = document.createElement('button');
    button.setAttribute('data-tour-request', '');
    const scrolled = vi.fn();
    button.scrollIntoView = scrolled;
    vi.spyOn(button, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 10, 10),
    ] as unknown as DOMRectList);
    document.body.append(button);
    saveResume(USER, 'account', 4, 'again');
    renderTour();
    await userEvent.click(chapterButton(text.names.account.name));
    await vi.waitFor(
      () => {
        expect(scrolled).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );
    expect(navigate).toHaveBeenLastCalledWith('/ayuda');
    button.remove();
  }, 20_000);
});

describe('las prácticas del Calendario', () => {
  const practice = text.practice;

  it('la fecha de ejemplo lleva el fondo suave y la tinta de su tono', async () => {
    render(<ColorPractice />);
    const chip = screen.getByText(practice.colorExample);
    const ofSubject = dateTone({ color: null, subjectTitle: practice.exampleSubject });
    expect(chip).toHaveClass(...SUBJECT_TONE_CLASSES[ofSubject].chip.split(' '));
    await userEvent.click(screen.getByRole('radio', { name: calendarDatesText.colors.navy }));
    expect(chip).toHaveClass(...SUBJECT_TONE_CLASSES[COLOR_TONES.navy].chip.split(' '));
    expect(screen.getByRole('radio', { name: calendarDatesText.colorAuto })).toBeInTheDocument();
  });

  it('empieza sin día elegido y el campo sale al tocar uno', async () => {
    render(<DatePractice />);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
    const day = screen.getByRole('button', { name: practice.day(16) });
    await userEvent.click(day);
    expect(day).toHaveClass('bg-primary-soft', 'border-indicator');
    await userEvent.type(screen.getByRole('textbox', { name: practice.dateField }), 'Final{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent(practice.dateSaved(16));
  });
});
