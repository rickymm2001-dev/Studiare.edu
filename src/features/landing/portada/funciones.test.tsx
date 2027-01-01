// @vitest-environment jsdom
// Las materias y las funciones de la portada. Las materias salen del catálogo en sus cuatro estados, las seis tarjetas y los
// momentos llevan capturas reales, las pestañas responden al teclado y la fila de herramientas pasa sola, da la vuelta y se
// detiene con el puntero, el foco, su botón y reducir movimiento
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { catalogPath, coursePath } from '@/features/store/paths';
import type { Loaded } from '@/features/store/useLoaded';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Benefits } from './Benefits';
import { MORE_INTERVAL_MS, MoreTools } from './MoreTools';
import { StudyMoments } from './StudyMoments';
import { Subjects } from './Subjects';
import { ToolCards } from './ToolCards';

const text = landingLaneText.pregrado;

const UPCOMING: UpcomingCourse = {
  slug: 'curso-proximo',
  title: 'Curso próximo de prueba',
  blurb: '',
  discountPct: 37,
  discountDays: 30,
  terms: '',
};

/** jsdom no trae matchMedia, y sin ella nada se mueve solo. Dice que no a todo, como un navegador en claro y con movimiento */
function stubMedia(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.motion;
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('materias de la portada', () => {
  const renderSubjects = (
    catalog: Loaded<StoreCatalog>,
    upcoming: readonly UpcomingCourse[] = [],
    retry: () => void = () => undefined,
  ) =>
    render(
      <MemoryRouter>
        <Subjects catalog={catalog} upcoming={upcoming} retry={retry} />
      </MemoryRouter>,
    );
  const ready: Loaded<StoreCatalog> = { status: 'ready', value: TWO_SUBJECTS };

  it('pone todas las materias del catálogo con su cuenta, y cada una lleva a su curso en la tienda', () => {
    renderSubjects(ready);
    const list = screen.getByRole('list', { name: text.subjects.listLabel });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(TWO_SUBJECTS.subjects.length);
    TWO_SUBJECTS.subjects.forEach((subject, index) => {
      const lessons = subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0);
      expect(links[index]).toHaveAttribute('href', coursePath(subject.slug));
      expect(links[index]).toHaveTextContent(subject.title);
      expect(links[index]).toHaveTextContent(text.subjects.count(lessons, subject.blocks.length));
    });
  });

  it('la tira de cada materia es su temario, un tramo por unidad y a escala de sus clases', () => {
    const { container } = renderSubjects(ready);
    const strips = container.querySelectorAll('.po-subjects__strip');
    TWO_SUBJECTS.subjects.forEach((subject, index) => {
      const parts = [...(strips[index]?.children ?? [])] as HTMLElement[];
      expect(parts.map((part) => part.style.flexGrow)).toEqual(
        subject.blocks.map((block) => String(Math.max(block.lessons.length, 1))),
      );
      expect(strips[index]).toHaveAttribute('aria-hidden', 'true');
    });
  });

  it('un curso próximo va marcado y lleva a su registro anticipado', () => {
    renderSubjects(ready, [UPCOMING]);
    const link = screen.getByRole('link', { name: new RegExp(UPCOMING.title) });
    expect(link).toHaveAttribute('href', waitlistPath(UPCOMING.slug));
    expect(link).toHaveTextContent(text.subjects.soon);
    expect(link).toHaveTextContent(text.subjects.soonHint);
    expect(link).not.toHaveTextContent(String(UPCOMING.discountPct));
  });

  it('mientras carga lo avisa y reserva el lugar, sin enlaces de mentira', () => {
    const { container } = renderSubjects({ status: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent(text.subjects.loading);
    expect(screen.getByRole('region', { name: text.subjects.title })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(container.querySelectorAll('.po-subjects__item--loading')).toHaveLength(6);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('si el catálogo falla lo dice, deja volver a cargar y los próximos se siguen viendo', () => {
    const retry = vi.fn();
    renderSubjects({ status: 'error' }, [UPCOMING], retry);
    expect(screen.getByRole('alert')).toHaveTextContent(text.subjects.errorTitle);
    fireEvent.click(screen.getByRole('button', { name: text.subjects.retry }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: new RegExp(UPCOMING.title) })).toBeInTheDocument();
  });

  it('sin materias invita a crear la cuenta en vez de dejar el hueco', () => {
    renderSubjects({ status: 'ready', value: { subjects: [] } });
    expect(screen.getByRole('heading', { name: text.subjects.emptyTitle })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
    expect(screen.getByRole('link', { name: text.catalogCta })).toHaveAttribute(
      'href',
      catalogPath,
    );
  });
});

describe('seis tarjetas de funciones', () => {
  it('cada una lleva su título, su texto y una captura real, perezosa y con su lugar apartado', () => {
    const { container } = render(<ToolCards />);
    const cards = screen.getAllByRole('article');
    const copy = Object.values(text.tools.cards);
    expect(cards).toHaveLength(6);
    expect(copy).toHaveLength(6);
    copy.forEach(({ title, text: body }, index) => {
      const card = screen.getByRole('article', { name: title });
      expect(card).toBe(cards[index]);
      expect(card).toHaveTextContent(body);
      const shots = [...card.querySelectorAll<HTMLImageElement>('img[data-shot]')];
      expect(shots.length).toBeGreaterThan(0);
      for (const shot of shots) {
        expect(shot).toHaveAttribute('loading', 'lazy');
        expect(Number(shot.getAttribute('width'))).toBeGreaterThan(0);
        expect(Number(shot.getAttribute('height'))).toBeGreaterThan(0);
        expect(shot.alt).not.toBe('');
      }
    });
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getAllByText(text.shotsNote)).toHaveLength(1);
  });
});

describe('compra y acceso', () => {
  const renderBenefits = (catalog: StoreCatalog | null, upcoming: readonly UpcomingCourse[] = []) =>
    render(
      <MemoryRouter>
        <Benefits catalog={catalog} upcoming={upcoming} />
      </MemoryRouter>,
    );

  it('los meses de acceso salen del catálogo, y sin catálogo no se inventan', () => {
    renderBenefits(null);
    expect(
      screen.getByRole('heading', { name: text.benefits.access.titleByCourse }),
    ).toBeInTheDocument();
    cleanup();
    renderBenefits(TWO_SUBJECTS);
    expect(
      screen.getByRole('heading', { name: text.benefits.access.title(12) }),
    ).toBeInTheDocument();
  });

  it('lleva a la política de devoluciones y al registro del curso próximo', () => {
    renderBenefits(TWO_SUBJECTS, [UPCOMING]);
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByRole('link', { name: text.benefits.refund.link })).toHaveAttribute(
      'href',
      LEGAL_REFUNDS_PATH,
    );
    expect(screen.getByRole('link', { name: text.benefits.soon.link })).toHaveAttribute(
      'href',
      waitlistPath(UPCOMING.slug),
    );
  });
});

describe('momentos de estudio', () => {
  const moments = Object.values(text.moments.items);
  const tab = (index: number) => screen.getByRole('tab', { name: moments[index]?.title });
  const expectActive = (index: number) => {
    moments.forEach((moment, place) => {
      expect(tab(place)).toHaveAttribute('aria-selected', String(place === index));
      expect(tab(place)).toHaveAttribute('tabindex', place === index ? '0' : '-1');
      expect(tab(place)).toHaveAccessibleDescription(moment.text);
    });
    const panels = screen.getAllByRole('tabpanel');
    expect(panels).toHaveLength(1);
    expect(panels[0]).toHaveAccessibleName(moments[index]?.title);
    expect(tab(index)).toHaveAttribute('aria-controls', panels[0]?.id);
  };

  it('abre en el primero y un clic cambia la pestaña y su captura', () => {
    render(<StudyMoments />);
    expectActive(0);
    fireEvent.click(tab(2));
    expectActive(2);
    expect(
      screen.getByRole('tabpanel').querySelector('img[data-shot="corte-mazos"]'),
    ).toBeInTheDocument();
  });

  it('con el teclado se recorren en círculo y el foco acompaña', () => {
    render(<StudyMoments />);
    const press = (key: string) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
    };
    tab(0).focus();
    for (const [key, index] of [
      ['ArrowUp', 3],
      ['ArrowDown', 0],
      ['ArrowRight', 1],
      ['ArrowLeft', 0],
      ['End', 3],
      ['Home', 0],
    ] as const) {
      press(key);
      expectActive(index);
      expect(tab(index)).toHaveFocus();
    }
  });

  it('cada momento tiene al menos una captura real con su descripción', () => {
    const { container } = render(<StudyMoments />);
    const panels = [...container.querySelectorAll('[role="tabpanel"]')];
    expect(panels).toHaveLength(moments.length);
    const shots = panels.map((panel) =>
      [...panel.querySelectorAll('img')]
        .filter((img) => img.alt !== '')
        .map((img) => img.dataset.shot),
    );
    expect(shots.every((names) => names.length > 0)).toBe(true);
    expect(new Set(shots.flat()).size).toBe(shots.flat().length);
  });
});

describe('más herramientas', () => {
  const STRIDE = 100;
  const COUNT = Object.keys(text.more.items).length;
  /** Cuánto se desliza a la vista en cada paso. Una vuelta que se nota sería un tramo de varias herramientas */
  let travelled: number[] = [];

  /** jsdom no mide. Con esto cada herramienta mide cien y caben cuatro, como en escritorio */
  function stubLayout() {
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return [...(this.parentElement?.children ?? [])].indexOf(this) * STRIDE;
    });
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(COUNT * 2 * STRIDE);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(4 * STRIDE);
    const scrollTo = vi.fn(function (this: Element, options?: ScrollToOptions | number) {
      if (typeof options !== 'object') return;
      travelled.push((options.left ?? 0) - this.scrollLeft);
      this.scrollLeft = options.left ?? 0;
    });
    Object.defineProperty(Element.prototype, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollTo,
    });
    return scrollTo;
  }

  const track = () => screen.getByRole('list', { name: text.more.listLabel });
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };
  const step = (container: HTMLElement) =>
    [...container.querySelectorAll('.po-more__strip > span')].findIndex((mark) =>
      mark.hasAttribute('data-active'),
    );

  let scrollTo: ReturnType<typeof stubLayout>;
  beforeEach(() => {
    vi.useFakeTimers();
    travelled = [];
    stubMedia();
    scrollTo = stubLayout();
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollTo');
  });

  it('la lista se lee una sola vez aunque la fila vaya dos veces', () => {
    const { container } = render(<MoreTools />);
    expect(within(track()).getAllByRole('listitem')).toHaveLength(COUNT);
    expect(container.querySelectorAll('.po-more__item')).toHaveLength(COUNT * 2);
    for (const { title } of Object.values(text.more.items)) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
  });

  it('pasa sola, da la vuelta por la copia y no regresa la fila de golpe', () => {
    const { container } = render(<MoreTools />);
    expect(scrollTo).not.toHaveBeenCalled();
    const seen: number[] = [];
    for (let turn = 0; turn < COUNT + 2; turn += 1) {
      wait(MORE_INTERVAL_MS);
      seen.push(step(container));
    }
    expect(seen).toEqual([1, 2, 3, 4, 0, 1, 2]);
    // La sexta y la séptima parada son las de la copia. Después se acaba la fila y vuelve a la misma herramienta de la lista
    expect(scrollTo.mock.calls.map(([options]) => (options as ScrollToOptions).left)).toEqual([
      100, 200, 300, 400, 500, 600, 200,
    ]);
    expect(travelled).toEqual(seen.map(() => STRIDE));
  });

  it('se detiene con el puntero encima y sigue cuando se va', () => {
    const { container } = render(<MoreTools />);
    fireEvent.pointerEnter(track());
    wait(MORE_INTERVAL_MS * 3);
    expect(step(container)).toBe(0);
    fireEvent.pointerLeave(track());
    wait(MORE_INTERVAL_MS);
    expect(step(container)).toBe(1);
  });

  it('se detiene con el foco en la fila y las flechas del teclado la mueven', () => {
    const { container } = render(<MoreTools />);
    expect(track()).toHaveAttribute('tabindex', '0');
    fireEvent.focus(track());
    wait(MORE_INTERVAL_MS * 3);
    expect(step(container)).toBe(0);
    fireEvent.keyDown(track(), { key: 'ArrowRight' });
    expect(step(container)).toBe(1);
    fireEvent.keyDown(track(), { key: 'ArrowLeft' });
    fireEvent.keyDown(track(), { key: 'ArrowLeft' });
    expect(step(container)).toBe(COUNT - 1);
    fireEvent.blur(track());
    wait(MORE_INTERVAL_MS);
    expect(step(container)).toBe(0);
  });

  it('el botón la detiene y la vuelve a echar a andar', () => {
    const { container } = render(<MoreTools />);
    fireEvent.click(screen.getByRole('button', { name: text.more.pause }));
    wait(MORE_INTERVAL_MS * 3);
    expect(step(container)).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: text.more.play }));
    wait(MORE_INTERVAL_MS);
    expect(step(container)).toBe(1);
  });

  it('las flechas van y vienen en círculo por el camino corto', () => {
    const { container } = render(<MoreTools />);
    fireEvent.click(screen.getByRole('button', { name: text.more.previous }));
    expect(step(container)).toBe(COUNT - 1);
    expect(track().scrollLeft).toBe((COUNT - 1) * STRIDE);
    fireEvent.click(screen.getByRole('button', { name: text.more.next }));
    expect(step(container)).toBe(0);
    expect(track().scrollLeft).toBe(COUNT * STRIDE);
    expect(travelled).toEqual([-STRIDE, STRIDE]);
  });

  it('después de deslizar se acomoda en la más cercana, pero no mientras el dedo sigue encima', () => {
    const { container } = render(<MoreTools />);
    fireEvent.touchStart(track());
    track().scrollLeft = 230;
    fireEvent.scroll(track());
    wait(500);
    expect(track().scrollLeft).toBe(230);
    fireEvent.touchEnd(track());
    wait(500);
    expect(track().scrollLeft).toBe(200);
    expect(step(container)).toBe(2);
  });

  it('con reducir movimiento no pasa sola ni ofrece detenerla, y las flechas saltan sin deslizar', () => {
    document.documentElement.dataset.motion = 'off';
    const { container } = render(<MoreTools />);
    wait(MORE_INTERVAL_MS * 3);
    expect(step(container)).toBe(0);
    expect(screen.queryByRole('button', { name: text.more.pause })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.more.next }));
    expect(step(container)).toBe(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: STRIDE, behavior: 'auto' });
  });
});
