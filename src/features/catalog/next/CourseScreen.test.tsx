// @vitest-environment jsdom
// Ficha nueva de un curso (la materia completa), con cargadores inyectados y sin red. El carrito es el de este
// dispositivo, así que cada prueba lo deja vacío
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { AlumniReviewsApi } from '@/data/alumniReviews/alumniReviews';
import type { AccessEntry, MyAccessResult } from '@/data/catalog/myCourses';
import type { PublicReviewsResult } from '@/data/catalog/reviews';
import type { StoreCatalog, StoreLesson } from '@/data/catalog/storeCatalog';
import { addToCart, CART_MAX_LINES, readCart, resetCartMemory } from '@/data/commerce/cartStore';
import { longDate } from '@/features/billing/planState';
import { OPEN_UNIT_STATE } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { CourseScreen, type CourseScreenProps } from './CourseScreen';
import { useToasts } from '@/ui/components/toastStore';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { BIO, CHEM, COURSES, KIT_PRICES, UNKNOWN_PRODUCT } from './CourseScreenTestKit';

beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
});
afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

const text = courseDetailLaneText;
const cartText = t.lanes.cart;
const NOW = new Date('2027-01-15T12:00:00Z');
const price = (mxn: number) => t.billing.price(mxn);
const minutes = (seconds: number) => contentLaneText.store.duration(seconds);
const loadCatalog = () => Promise.resolve({ ok: true as const, catalog: COURSES });
const noAccess = (): Promise<MyAccessResult> => Promise.resolve({ ok: true, access: [] });
const grant = (patch: Partial<AccessEntry>): AccessEntry => ({
  scope: 'subject',
  subjectId: BIO.subject,
  blockId: null,
  lessonId: null,
  title: null,
  subjectTitle: null,
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  source: 'purchase',
  ...patch,
});
const withAccess =
  (...rows: AccessEntry[]) =>
  (): Promise<MyAccessResult> =>
    Promise.resolve({ ok: true, access: rows });

function Where() {
  const location = useLocation();
  return <span data-testid="where">{`${location.pathname}${location.search}`}</span>;
}

function open(
  props: Partial<CourseScreenProps> = {},
  entry: InitialEntry = '/cursos/biologia-de-prueba',
) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/cursos/:subjectSlug"
          element={
            <CourseScreen
              loadCatalog={loadCatalog}
              loadAccess={noAccess}
              now={() => NOW}
              reviewsEnabled={false}
              instructorEnabled={false}
              {...props}
            />
          }
        />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

const ready = () => screen.findByRole('heading', { level: 1, name: 'Biología de prueba' });
/** El botón de una unidad. Su nombre empieza con el título y sigue con cuánto dura */
const unitToggle = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const unit = (slug: string) =>
  document.querySelector<HTMLElement>(`[data-unit="${slug}"]`) as HTMLElement;
const panelOf = (name: string) =>
  document.getElementById(unitToggle(name).getAttribute('aria-controls') ?? '') as HTMLElement;
const UNITS = ['La célula', 'El núcleo', 'El tejido'];
const openUnits = (...names: string[]) => {
  for (const name of names) fireEvent.click(unitToggle(name));
};
const lessonRow = (id: string) =>
  document.querySelector<HTMLElement>(`[data-lesson="${id}"]`) as HTMLElement;
const cartBox = () => screen.getByRole('complementary', { name: text.cart.title });
const addLesson = (title: string) =>
  screen.getByRole('button', { name: text.units.addLessonLabel(title) });
const addUnit = (title: string) =>
  screen.getByRole('button', { name: text.units.addUnitLabel(title) });
const buyCourse = () =>
  screen.getByRole('button', { name: text.units.buyCourseLabel('Biología de prueba') });

describe('Ficha nueva de un curso, cabecera y pestañas', () => {
  it('muestra Volver a la tienda, el título y la descripción, y el precio va en el renglón de compra', async () => {
    open();
    expect(await ready()).toBeVisible();
    expect(screen.getByRole('link', { name: text.backToStore })).toHaveAttribute('href', '/cursos');
    expect(screen.queryByRole('navigation', { name: text.breadcrumbLabel })).toBeNull();
    expect(screen.getByText('Descripción del curso de prueba.')).toBeVisible();
    expect(document.title).toContain('Biología de prueba');
    // El precio del curso va junto a su enlace para agregarlo
    expect(document.querySelector('[data-buy-course] [data-row-price]')).toHaveTextContent(
      price(KIT_PRICES.course),
    );
  });

  it('en computadora hay un solo Agregar curso completo, con su precio en el mismo renglón', async () => {
    stubViewport('wide');
    open();
    await ready();
    expect(document.querySelectorAll('[data-buy-course]')).toHaveLength(1);
    expect(buyCourse().closest('[data-buy-course]')).toHaveTextContent(price(KIT_PRICES.course));
    vi.unstubAllGlobals();
  });

  it('sin producto del curso no hay enlace para agregarlo completo', async () => {
    const bio = COURSES.subjects[0];
    if (!bio) throw new Error('sin curso de prueba');
    const onlyUnits = { subjects: [{ ...bio, offer: null }] };
    open({ loadCatalog: () => Promise.resolve({ ok: true as const, catalog: onlyUnits }) });
    await ready();
    expect(
      screen.queryByRole('button', { name: text.units.buyCourseLabel('Biología de prueba') }),
    ).toBeNull();
  });

  it('solo trae la pestaña Temario con las banderas apagadas, y ya no existe Contenido', async () => {
    open();
    await ready();
    expect(screen.getAllByRole('tab').map((node) => node.textContent)).toEqual([
      text.tabs.syllabus,
    ]);
    expect(screen.queryByRole('tab', { name: t.lanes.catalog.detail.tabs.content })).toBeNull();
    expect(screen.getByRole('tabpanel', { name: text.tabs.syllabus })).toBeVisible();
  });

  it('sin venta del curso completo dice que se vende por unidad o por clase, y sin nada a la venta lo dice', async () => {
    const bio = COURSES.subjects[0];
    if (!bio) throw new Error('sin curso de prueba');
    const loose = { subjects: [{ ...bio, offer: null }] };
    open({ loadCatalog: () => Promise.resolve({ ok: true, catalog: loose }) });
    await ready();
    expect(screen.getByText(text.buy.looseTitle)).toBeVisible();
    cleanup();
    const none = {
      subjects: [
        {
          ...bio,
          offer: null,
          blocks: bio.blocks.map((block) => ({
            ...block,
            offer: null,
            lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
          })),
        },
      ],
    };
    open({ loadCatalog: () => Promise.resolve({ ok: true, catalog: none }) });
    await ready();
    expect(screen.getByText(contentLaneText.store.notForSale)).toBeVisible();
    expect(screen.getByText(text.buy.notForSaleBody)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Agregar/ })).toBeNull();
  });

  it('con el curso ya suyo dice hasta cuándo dura su acceso', async () => {
    open({ loadAccess: withAccess(grant({})) });
    await ready();
    expect(document.querySelector('[data-course-ends]')).toHaveTextContent(
      contentLaneText.store.ownedUntil(longDate('2027-12-01T00:00:00Z')),
    );
  });

  it('en computadora quién da el curso va bajo el carrito, y en su pestaña no se repite', async () => {
    stubViewport('wide');
    const loadInstructor = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        instructor: {
          slug: 'ana-prueba',
          displayName: 'Ana de Prueba',
          tagline: '',
          photoPath: null,
          photoUrl: null,
        },
      }),
    );
    open({ instructorEnabled: true, loadInstructor });
    await ready();
    await screen.findByText('Ana de Prueba');
    expect(document.querySelector('[data-instructor-card]')).not.toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: t.lanes.instructors.tab.label }));
    await screen.findByText('Ana de Prueba');
    expect(document.querySelector('[data-instructor-card]')).toBeNull();
    // La tarjeta y la pestaña salen de la misma lectura
    expect(loadInstructor).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('con sus banderas trae Instructor y, al final, Reseñas, y la pestaña activa queda en la dirección', async () => {
    const loadInstructor = vi.fn().mockResolvedValue({ ok: true, instructor: null });
    const loadReviews = vi
      .fn<() => Promise<PublicReviewsResult>>()
      .mockResolvedValue({ ok: true, reviews: null });
    open(
      {
        instructorEnabled: true,
        loadInstructor,
        reviewsEnabled: true,
        reviewLoaders: { loadReviews },
      },
      '/cursos/biologia-de-prueba?unidad=unidad-b',
    );
    await ready();
    // En el teléfono no hay tarjeta, así que no se pide nada hasta abrir su pestaña
    expect(loadInstructor).not.toHaveBeenCalled();
    expect(screen.getAllByRole('tab').map((node) => node.textContent)).toEqual([
      text.tabs.syllabus,
      t.lanes.instructors.tab.label,
      text.tabs.reviews,
    ]);
    await userEvent.click(screen.getByRole('tab', { name: t.lanes.instructors.tab.label }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/cursos/biologia-de-prueba?unidad=unidad-b&tab=instructor',
    );
    expect(loadInstructor).toHaveBeenCalledWith(BIO.subject);
    expect(await screen.findByText(t.lanes.instructors.tab.empty)).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: text.tabs.syllabus }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/cursos/biologia-de-prueba?unidad=unidad-b',
    );
    expect(screen.getByTestId('where')).not.toHaveTextContent('tab=');
  });

  it('con la bandera de exalumnos la pestaña Reseñas trae sus reseñas, aunque las del curso estén apagadas', async () => {
    const loadAlumni = vi.fn<AlumniReviewsApi['forSubject']>().mockResolvedValue([
      {
        name: 'Ana de prueba',
        teachers: ['joss_millet'],
        rating: 5,
        body: 'Muy claro todo',
        createdAt: '2026-12-16T18:00:00Z',
      },
    ]);
    open({ alumniEnabled: true, loadAlumni });
    await ready();
    await userEvent.click(screen.getByRole('tab', { name: text.tabs.reviews }));
    expect(await screen.findByText('Ana de prueba')).toBeVisible();
    expect(loadAlumni).toHaveBeenCalledWith(BIO.subject);
  });

  it('?tab= abre esa pestaña, y una desconocida abre Temario', async () => {
    const loadInstructor = vi.fn().mockResolvedValue({ ok: true, instructor: null });
    open({ instructorEnabled: true, loadInstructor }, '/cursos/biologia-de-prueba?tab=instructor');
    await ready();
    expect(screen.getByRole('tab', { name: t.lanes.instructors.tab.label })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    cleanup();
    open({}, '/cursos/biologia-de-prueba?tab=content');
    await ready();
    expect(screen.getByRole('tab', { name: text.tabs.syllabus })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('Ficha nueva de un curso, unidades y clases', () => {
  it('lista las unidades con su título real, todas plegadas, bajo lo que trae el curso', async () => {
    open();
    await ready();
    expect(screen.getByRole('heading', { level: 2, name: text.units.title })).toBeVisible();
    expect(document.querySelector('[data-course-facts]')).toBeVisible();
    // Cada unidad dice cuánto suman sus clases. La que no tiene clases no dice nada
    expect(screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual([
      `La célula ${courseCatalogLaneText.card.lessons(4)}, ${minutes(2400)}`,
      `El núcleo ${courseCatalogLaneText.card.lessons(1)}, ${minutes(600)}`,
      'El tejido',
    ]);
    for (const name of UNITS) {
      expect(unitToggle(name)).toHaveAttribute('aria-expanded', 'false');
      expect(panelOf(name)).not.toBeVisible();
    }
  });

  it('al entrar todo está cerrado, y al abrir una unidad cada clase que se vende trae su precio y Agregar clase', async () => {
    open();
    await ready();
    expect(document.querySelectorAll('[data-unit] button[aria-expanded="true"]')).toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: text.units.addLessonLabel('Clase dos') }),
    ).toBeNull();
    openUnits('La célula');
    const button = addLesson('Clase dos');
    expect(button).toBeVisible();
    expect(button).toHaveTextContent(text.units.addLesson);
    expect(lessonRow(BIO.lesson2)).toHaveTextContent(price(KIT_PRICES.lesson));
    // La que no tiene precio propio no ofrece agregarla
    expect(
      screen.queryByRole('button', { name: text.units.addLessonLabel('Clase cuatro') }),
    ).toBeNull();
  });

  it.each([
    ['con ?unidad=', '/cursos/biologia-de-prueba?unidad=unidad-b', {}],
    ['con una unidad que no existe', '/cursos/biologia-de-prueba?unidad=no-existe', {}],
    [
      'con el curso ya comprado',
      '/cursos/biologia-de-prueba',
      { loadAccess: withAccess(grant({})) },
    ],
    ['dentro de la tienda', '/cursos/biologia-de-prueba', { embedded: true }],
  ])('%s todas las unidades nacen cerradas', async (_case, entry, props) => {
    open(props, entry);
    await screen.findByRole('button', { name: /^La célula/ });
    for (const name of UNITS) expect(unitToggle(name)).toHaveAttribute('aria-expanded', 'false');
  });

  it('un enlace que pide abrir su unidad la deja abierta, y solo esa', async () => {
    open(
      {},
      {
        pathname: '/cursos/biologia-de-prueba',
        search: '?unidad=unidad-b',
        state: OPEN_UNIT_STATE,
      },
    );
    await ready();
    expect(unitToggle('El núcleo')).toHaveAttribute('aria-expanded', 'true');
    expect(unitToggle('La célula')).toHaveAttribute('aria-expanded', 'false');
  });

  it('al volver a la página las unidades están cerradas otra vez', async () => {
    const view = open();
    await ready();
    openUnits('La célula');
    view.unmount();
    open();
    await ready();
    expect(unitToggle('La célula')).toHaveAttribute('aria-expanded', 'false');
  });

  it('la descripción de la unidad sale al abrirla y la de cada clase va bajo su título', async () => {
    const described: StoreCatalog = {
      subjects: COURSES.subjects.map((subject) => ({
        ...subject,
        blocks: subject.blocks.map((block) =>
          block.id === BIO.unitA
            ? {
                ...block,
                description: 'Qué se ve en la unidad.',
                lessons: block.lessons.map((lesson) =>
                  lesson.id === BIO.lesson2
                    ? { ...lesson, description: 'Qué se ve en la clase dos.' }
                    : lesson,
                ),
              }
            : block,
        ),
      })),
    };
    open({ loadCatalog: () => Promise.resolve({ ok: true as const, catalog: described }) });
    await ready();
    expect(screen.getByText('Qué se ve en la unidad.')).not.toBeVisible();
    openUnits('La célula');
    expect(screen.getByText('Qué se ve en la unidad.')).toBeVisible();
    expect(within(lessonRow(BIO.lesson2)).getByText('Qué se ve en la clase dos.')).toBeVisible();
    expect(lessonRow(BIO.lesson3).querySelector('[data-lesson-description]')).toBeNull();
  });

  it('cada unidad se abre y se cierra con su botón y no cierra las demás', async () => {
    open();
    await ready();
    openUnits('La célula');
    expect(unitToggle('La célula')).toHaveAttribute('aria-expanded', 'true');
    expect(panelOf('La célula')).toBeVisible();
    expect(
      within(panelOf('La célula'))
        .getAllByRole('listitem')
        .map((item) => item.dataset.lesson),
    ).toEqual([BIO.lesson1, BIO.lesson2, BIO.lesson3, BIO.lesson4]);
    openUnits('El núcleo');
    expect(unitToggle('La célula')).toHaveAttribute('aria-expanded', 'true');
    expect(unitToggle('El núcleo')).toHaveAttribute('aria-expanded', 'true');
    openUnits('La célula');
    expect(unitToggle('La célula')).toHaveAttribute('aria-expanded', 'false');
    expect(panelOf('La célula')).not.toBeVisible();
  });

  it('el control de cada unidad es un botón nativo que recibe el foco del teclado', async () => {
    open();
    await ready();
    const toggle = unitToggle('La célula');
    // Un button nativo responde a Enter y a la barra espaciadora sin código propio
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).not.toHaveAttribute('tabindex');
    toggle.focus();
    expect(toggle).toHaveFocus();
  });

  it('agregar una clase la guarda en el carrito, lo anuncia y el renglón dice En tu carrito con el foco', async () => {
    open();
    await ready();
    openUnits('La célula');
    fireEvent.click(addLesson('Clase dos'));
    expect(readCart()).toEqual([BIO.lesson2Product]);
    const row = lessonRow(BIO.lesson2);
    const status = row.querySelector<HTMLElement>('[data-in-cart]');
    expect(status).toHaveTextContent(text.units.inCart);
    expect(status).toHaveFocus();
    expect(
      screen
        .getAllByRole('status')
        .some((node) => node.textContent === cartText.add.added('Clase dos')),
    ).toBe(true);
    // Ahí mismo se puede quitar, sin ir al carrito. El foco vuelve al enlace de agregar
    fireEvent.click(
      within(row).getByRole('button', { name: cartText.screen.removeLabel('Clase dos') }),
    );
    expect(readCart()).toEqual([]);
    expect(addLesson('Clase dos')).toHaveFocus();
    expect(
      screen
        .getAllByRole('status')
        .some((node) => node.textContent === cartText.screen.removed('Clase dos')),
    ).toBe(true);
    // La otra clase sigue ofreciendo agregarse
    expect(addLesson('Clase tres')).toBeVisible();
  });

  it('cada clase y cada unidad que se vende dice su precio antes de agregarla, y lo que ya está en el carrito no', async () => {
    open();
    await ready();
    openUnits('La célula');
    const priceOf = (node: HTMLElement) => node.querySelector('[data-row-price]');
    expect(priceOf(lessonRow(BIO.lesson2))).toHaveTextContent(price(KIT_PRICES.lesson));
    const unitHead = addUnit('El núcleo').closest('div');
    expect(unitHead?.querySelector('[data-row-price]')).toHaveTextContent(price(KIT_PRICES.unitB));
    fireEvent.click(addLesson('Clase dos'));
    expect(priceOf(lessonRow(BIO.lesson2))).toBeNull();
  });

  it('en el teléfono Agregar curso completo va bajo la descripción, y con el curso en el carrito deja quitarlo', async () => {
    open();
    await ready();
    const top = document.querySelector<HTMLElement>('[data-buy-course]');
    expect(top).not.toBeNull();
    fireEvent.click(within(top as HTMLElement).getByRole('button', { name: /Agregar curso/ }));
    expect(readCart()).toEqual([BIO.courseProduct]);
    expect(top).toHaveTextContent(text.units.courseInCart);
    fireEvent.click(
      within(top as HTMLElement).getByRole('button', {
        name: cartText.screen.removeLabel('Biología de prueba'),
      }),
    );
    expect(readCart()).toEqual([]);
    expect(buyCourse()).toBeVisible();
  });

  it('una clase que ya estaba en el carrito sale así desde el principio, sin robar el foco', async () => {
    addToCart(BIO.lesson3Product);
    open();
    await ready();
    openUnits('La célula');
    const status = lessonRow(BIO.lesson3).querySelector<HTMLElement>('[data-in-cart]');
    expect(status).toHaveTextContent(text.units.inCart);
    expect(status).not.toHaveFocus();
  });

  it('agregar la unidad saca del carrito sus clases, lo dice a la vista y las marca como incluidas', async () => {
    useToasts.setState({ toasts: [] });
    addToCart(BIO.lesson2Product);
    addToCart(BIO.lesson3Product);
    addToCart(BIO.lesson5Product);
    open();
    await ready();
    openUnits('La célula');
    fireEvent.click(addUnit('La célula'));
    expect(readCart()).toEqual([BIO.lesson5Product, BIO.unitAProduct]);
    // El aviso sale a la vista, no solo para el lector de pantalla
    expect(useToasts.getState().toasts.map((toast) => toast.text)).toEqual([
      text.units.addedReplacing('La célula', 2),
    ]);
    expect(unit('unidad-a').querySelector('[data-in-cart]')).toHaveTextContent(text.units.inCart);
    expect(lessonRow(BIO.lesson2)).toHaveTextContent(text.units.inUnit);
    expect(lessonRow(BIO.lesson3)).toHaveTextContent(text.units.inUnit);
    expect(within(lessonRow(BIO.lesson2)).queryByRole('button')).toBeNull();
  });

  it('comprar el curso completo saca sus unidades y clases y deja lo de otros cursos', async () => {
    addToCart(BIO.lesson2Product);
    addToCart(CHEM.lessonProduct);
    addToCart(BIO.unitBProduct);
    open();
    await ready();
    openUnits('La célula');
    fireEvent.click(buyCourse());
    expect(readCart()).toEqual([CHEM.lessonProduct, BIO.courseProduct]);
    expect(
      screen.queryByRole('button', { name: text.units.buyCourseLabel('Biología de prueba') }),
    ).toBeNull();
    for (const slug of ['unidad-a', 'unidad-b']) {
      expect(within(unit(slug)).queryByRole('button', { name: /Agregar/ })).toBeNull();
    }
    expect(unit('unidad-b')).toHaveTextContent(text.units.inCourse);
    expect(lessonRow(BIO.lesson2)).toHaveTextContent(text.units.inCourse);
  });

  it('la clase de muestra lleva a verla y la que no se vende suelta dice con qué sí', async () => {
    open();
    await ready();
    openUnits('La célula');
    expect(
      within(lessonRow(BIO.lesson1)).getByRole('link', {
        name: text.units.sampleLabel('Clase uno'),
      }),
    ).toHaveAttribute('href', `/clase/${BIO.lesson1}`);
    expect(lessonRow(BIO.lesson1)).toHaveTextContent(text.units.sample);
    expect(lessonRow(BIO.lesson4)).toHaveTextContent(text.units.onlyWithUnit);
    expect(within(lessonRow(BIO.lesson4)).queryByRole('button')).toBeNull();
    expect(unit('unidad-c')).toHaveTextContent(text.units.onlyWithCourse);
    openUnits('El tejido');
    expect(unit('unidad-c')).toHaveTextContent(text.units.unitEmpty);
  });

  it('sin sesión, la clase de muestra avisa que se ve con la cuenta gratis', async () => {
    useCloud.setState({ state: { status: 'signed-out' } });
    open();
    await ready();
    openUnits('La célula');
    expect(lessonRow(BIO.lesson1)).toHaveTextContent(text.units.sampleNeedsAccount);
    // Solo la de muestra
    expect(lessonRow(BIO.lesson2)).not.toHaveTextContent(text.units.sampleNeedsAccount);
    act(() => {
      useCloud.setState({ state: { status: 'off' } });
    });
    expect(lessonRow(BIO.lesson1)).not.toHaveTextContent(text.units.sampleNeedsAccount);
  });

  it('con el curso ya comprado no ofrece agregar nada, y cada clase lleva a abrirla', async () => {
    open({ loadAccess: withAccess(grant({})) });
    await ready();
    openUnits('La célula');
    expect(screen.queryByRole('button', { name: /Agregar/ })).toBeNull();
    expect(screen.getByText(text.units.ownedCourse)).toBeVisible();
    expect(unit('unidad-a')).toHaveTextContent(text.units.ownedUnit);
    // Ya lo tienes lleva a Mis cursos, donde se abre. El curso y cada unidad
    const toMyCourses = screen.getAllByRole('link', {
      name: t.lanes.content.store.goToMyCourses,
    });
    expect(toMyCourses.length).toBeGreaterThan(1);
    for (const link of toMyCourses) expect(link).toHaveAttribute('href', '/mis-cursos');
    expect(
      within(unit('unidad-a')).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toBeVisible();
    // En el teléfono, bajo los precios, Ya lo tienes también lleva a Mis cursos
    const top = document.querySelector<HTMLElement>('[data-buy-course]');
    expect(top).toHaveTextContent(text.units.ownedCourse);
    expect(
      within(top as HTMLElement).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
    expect(
      within(lessonRow(BIO.lesson2)).getByRole('link', {
        name: text.units.openLessonLabel('Clase dos'),
      }),
    ).toHaveAttribute('href', `/clase/${BIO.lesson2}`);
  });

  it('con una unidad o una clase compradas, solo eso sale como ya tuyo', async () => {
    open({
      loadAccess: withAccess(
        grant({ scope: 'block', blockId: BIO.unitB }),
        grant({ scope: 'lesson', lessonId: BIO.lesson2 }),
      ),
    });
    await ready();
    openUnits('La célula');
    expect(buyCourse()).toBeVisible();
    expect(addUnit('La célula')).toBeVisible();
    expect(unit('unidad-b')).toHaveTextContent(text.units.ownedUnit);
    expect(
      within(unit('unidad-b')).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
    // Lo que no es suyo no lleva a Mis cursos
    expect(
      within(unit('unidad-a')).queryByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toBeNull();
    expect(within(lessonRow(BIO.lesson2)).getByRole('link')).toHaveAttribute(
      'href',
      `/clase/${BIO.lesson2}`,
    );
    expect(addLesson('Clase tres')).toBeVisible();
  });

  it('con el carrito lleno avisa junto al renglón y no agrega', async () => {
    for (let n = 0; n < CART_MAX_LINES; n += 1) {
      addToCart(`d4444444-4444-4444-8444-44444444440${String(n)}`);
    }
    open();
    await ready();
    openUnits('La célula');
    fireEvent.click(addLesson('Clase dos'));
    expect(readCart()).toHaveLength(CART_MAX_LINES);
    expect(within(lessonRow(BIO.lesson2)).getByRole('alert')).toHaveTextContent(
      cartText.add.full(CART_MAX_LINES),
    );
    expect(addLesson('Clase dos')).toBeVisible();
    expect(within(cartBox()).getByText(cartText.add.full(CART_MAX_LINES))).toBeVisible();
  });

  it('con el carrito lleno de clases del curso, comprar el curso completo sí cabe porque las reemplaza', async () => {
    addToCart(BIO.lesson2Product);
    for (let n = 1; n < CART_MAX_LINES; n += 1) {
      addToCart(`d4444444-4444-4444-8444-44444444440${String(n)}`);
    }
    open();
    await ready();
    fireEvent.click(buyCourse());
    expect(readCart()).toHaveLength(CART_MAX_LINES);
    expect(readCart()).toContain(BIO.courseProduct);
    expect(readCart()).not.toContain(BIO.lesson2Product);
  });
});

describe('Ficha nueva de un curso, la caja Tu carrito', () => {
  it('con el carrito vacío lo dice, deja Ir a pagar deshabilitado y no pone la barra del teléfono', async () => {
    open();
    await ready();
    const box = cartBox();
    expect(within(box).getByRole('heading', { level: 2, name: text.cart.title })).toBeVisible();
    expect(within(box).getByText(text.cart.empty)).toBeVisible();
    expect(within(box).queryByRole('table')).toBeNull();
    expect(within(box).getByRole('button', { name: text.cart.pay })).toBeDisabled();
    expect(within(box).queryByRole('link', { name: text.cart.pay })).toBeNull();
    expect(screen.queryByRole('region', { name: text.cart.mobileBarLabel })).toBeNull();
  });

  it('agrupa lo del carrito por curso y tipo con cantidad e importe, suma el total y lleva a /carrito', async () => {
    addToCart(BIO.lesson2Product);
    addToCart(BIO.lesson3Product);
    addToCart(CHEM.courseProduct);
    open();
    await ready();
    const box = cartBox();
    const table = within(box).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((node) => node.textContent),
    ).toEqual([text.cart.columns.quantity, text.cart.columns.item, text.cart.columns.amount]);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ['2', price(KIT_PRICES.lesson * 2)],
      ['1', price(KIT_PRICES.chemCourse)],
    ]);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((node) => node.textContent),
    ).toEqual([
      text.cart.row('Biología de prueba', text.cart.kinds.lesson),
      text.cart.row('Química de prueba', text.cart.kinds.course),
    ]);
    const total = box.querySelector('[data-cart-total]');
    expect(total).toHaveTextContent(text.cart.total);
    expect(total).toHaveTextContent(price(KIT_PRICES.lesson * 2 + KIT_PRICES.chemCourse));
    expect(within(box).getByText(text.cart.taxes)).toBeVisible();
    expect(within(box).getByRole('link', { name: text.cart.pay })).toHaveAttribute(
      'href',
      cartText.paths.cart,
    );
  });

  it('se actualiza al agregar desde el temario, con un renglón por tipo', async () => {
    open();
    await ready();
    openUnits('La célula');
    fireEvent.click(addLesson('Clase dos'));
    fireEvent.click(addUnit('El núcleo'));
    const table = within(cartBox()).getByRole('table');
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((node) => node.textContent),
    ).toEqual([
      // Una sola clase o unidad se nombra a sí misma
      text.cart.row('Clase dos', text.cart.kindOne.lesson),
      text.cart.row('El núcleo', text.cart.kindOne.unit),
    ]);
    expect(cartBox().querySelector('[data-cart-total]')).toHaveTextContent(
      price(KIT_PRICES.lesson + KIT_PRICES.unitB),
    );
  });

  it('se actualiza si el carrito cambia desde otra parte', async () => {
    open();
    await ready();
    act(() => {
      addToCart(CHEM.lessonProduct);
    });
    expect(within(cartBox()).getByRole('table')).toHaveTextContent(
      text.cart.row('Clase de enlaces', text.cart.kindOne.lesson),
    );
  });

  it('un producto que el catálogo ya no trae sale sin importe y no entra en el total', async () => {
    addToCart(UNKNOWN_PRODUCT);
    addToCart(BIO.lesson2Product);
    open();
    await ready();
    const table = within(cartBox()).getByRole('table');
    expect(within(table).getByRole('rowheader', { name: text.cart.unknownRow })).toBeVisible();
    expect(within(table).getByText(text.cart.unknownAmount)).toBeInTheDocument();
    expect(cartBox().querySelector('[data-cart-total]')).toHaveTextContent(
      price(KIT_PRICES.lesson),
    );
  });

  it('el plazo del acceso es el del producto, y con plazos distintos en el carrito no se dice ninguno', async () => {
    const months = (subject: (typeof COURSES.subjects)[number], accessMonths: number) => ({
      ...subject,
      offer: subject.offer && { ...subject.offer, accessMonths },
    });
    const benefits = () =>
      within(within(cartBox()).getByRole('list', { name: text.cart.benefitsLabel }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    const subjects = COURSES.subjects.map((subject, place) => months(subject, place === 0 ? 6 : 9));
    open({ loadCatalog: () => Promise.resolve({ ok: true, catalog: { subjects } }) });
    await ready();
    // Con el carrito vacío, el del curso de la ficha
    expect(benefits()).toContain('Acceso por 6 meses');
    act(() => {
      addToCart(CHEM.courseProduct);
    });
    expect(benefits()).toContain('Acceso por 9 meses');
    act(() => {
      addToCart(BIO.courseProduct);
    });
    expect(benefits().join(' ')).not.toMatch(/mes/);
  });

  it('trae los beneficios y la nota de devolución con el enlace a la política', async () => {
    open();
    await ready();
    const box = cartBox();
    const benefits = within(box).getByRole('list', { name: text.cart.benefitsLabel });
    expect(
      within(benefits)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([...t.lanes.content.store.includes(12)]);
    // Sin cuestionarios conocidos no se prometen
    expect(benefits).not.toHaveTextContent(t.lanes.content.store.includesQuizzes);
    expect(within(box).getByText(cartText.pay.refundNote, { exact: false })).toBeVisible();
    expect(within(box).getByRole('link', { name: cartText.pay.refundLink })).toHaveAttribute(
      'href',
      '/devoluciones',
    );
  });

  it('con algo en el carrito pone la barra del teléfono con el total y el botón', async () => {
    addToCart(BIO.unitAProduct);
    open();
    await ready();
    const bar = screen.getByRole('region', { name: text.cart.mobileBarLabel });
    expect(bar).toHaveTextContent(price(KIT_PRICES.unitA));
    expect(within(bar).getByRole('link', { name: text.cart.pay })).toHaveAttribute(
      'href',
      cartText.paths.cart,
    );
    expect(bar.className).toContain('lg:hidden');
  });

  it('no pinta ninguna forma de pago ni compra directa', async () => {
    open();
    await ready();
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
    expect(screen.queryByText(cartText.pay.methodsLabel)).toBeNull();
  });
});

describe('Ficha nueva de un curso, carga, error y curso inexistente', () => {
  it('avisa que está cargando', () => {
    open({ loadCatalog: () => new Promise(() => undefined) });
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
  });

  it('un curso desconocido muestra no encontrado con el enlace al catálogo', async () => {
    open({}, '/cursos/no-existe');
    expect(
      (await screen.findAllByText(t.lanes.catalog.detail.notFoundTitle)).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole('link', { name: t.lanes.catalog.detail.backToCatalog }),
    ).toHaveAttribute('href', '/cursos');
  });

  it('muestra el error de carga con reintento', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, catalog: COURSES });
    open({ loadCatalog: load });
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button'));
    expect(await ready()).toBeVisible();
  });

  it('si no se pudo leer el acceso, la ficha se ve igual con todo por agregar', async () => {
    open({ loadAccess: () => Promise.reject(new Error('sin red')) });
    await ready();
    expect(buyCourse()).toBeVisible();
  });
});

describe('Ficha nueva de un curso, duración y ahorro', () => {
  const bio = () => {
    const [subject] = COURSES.subjects;
    if (!subject) throw new Error('sin curso de prueba');
    return subject;
  };
  /** El catálogo de prueba con las clases de Biología cambiadas, y si se pide con otro precio de curso completo */
  const variant = (
    patch: (lesson: StoreLesson) => Partial<StoreLesson>,
    coursePriceMxn?: number,
  ): StoreCatalog => {
    const subject = bio();
    return {
      subjects: [
        {
          ...subject,
          offer:
            subject.offer && coursePriceMxn !== undefined
              ? { ...subject.offer, priceMxn: coursePriceMxn }
              : subject.offer,
          blocks: subject.blocks.map((block) => ({
            ...block,
            lessons: block.lessons.map((lesson) => ({ ...lesson, ...patch(lesson) })),
          })),
        },
      ],
    };
  };
  const using = (catalog: StoreCatalog) => () => Promise.resolve({ ok: true as const, catalog });
  const facts = () => document.querySelector<HTMLElement>('[data-course-facts]');
  const saving = () => document.querySelector<HTMLElement>('[data-course-saving]');

  it('bajo el título dice cuántas unidades y clases trae y cuánto video suman', async () => {
    open();
    await ready();
    expect(facts()).toHaveTextContent(
      [
        courseCatalogLaneText.card.units(3),
        courseCatalogLaneText.card.lessons(5),
        text.facts.video(minutes(3000)),
      ].join(''),
    );
  });

  it('cada clase dice cuánto dura, en formato corto', async () => {
    open({
      loadCatalog: using(
        variant((lesson) => (lesson.id === BIO.lesson2 ? { durationSeconds: 1080 } : {})),
      ),
    });
    await ready();
    openUnits('La célula');
    expect(lessonRow(BIO.lesson2).querySelector('[data-lesson-duration]')).toHaveTextContent(
      '18 min',
    );
    expect(lessonRow(BIO.lesson1).querySelector('[data-lesson-duration]')).toHaveTextContent(
      '10 min',
    );
  });

  it('una clase de 133860 segundos no muestra su duración y no entra a la suma de la unidad ni del curso', async () => {
    open({
      loadCatalog: using(
        variant((lesson) => (lesson.id === BIO.lesson2 ? { durationSeconds: 133860 } : {})),
      ),
    });
    await ready();
    openUnits('La célula');
    expect(lessonRow(BIO.lesson2).querySelector('[data-lesson-duration]')).toBeNull();
    expect(lessonRow(BIO.lesson3).querySelector('[data-lesson-duration]')).not.toBeNull();
    // La unidad suma las otras tres clases y avisa que el total no está completo
    expect(unit('unidad-a').querySelector('[data-unit-duration]')).toHaveTextContent(
      text.facts.unitAtLeast(minutes(1800)),
    );
    expect(facts()).toHaveTextContent(text.facts.videoAtLeast(minutes(2400)));
    expect(document.querySelector('[data-course-screen]')?.textContent).not.toMatch(/37 h/);
  });

  it('sin ninguna duración registrada no dice nada de tiempo', async () => {
    open({ loadCatalog: using(variant(() => ({ durationSeconds: null }))) });
    await ready();
    expect(document.querySelector('[data-lesson-duration]')).toBeNull();
    expect(document.querySelector('[data-unit-duration]')).toBeNull();
    expect(facts()).toHaveTextContent(
      [courseCatalogLaneText.card.units(3), courseCatalogLaneText.card.lessons(5)].join(''),
    );
    expect(facts()?.textContent).not.toMatch(/video/);
  });

  it('con todas las clases a la venta dice el ahorro frente a comprarlas por separado, con los precios del catálogo', async () => {
    // Cuatro clases de paga al precio de prueba y el curso un poco más barato que su suma
    const separate = KIT_PRICES.lesson * 4;
    const catalog = variant(
      (lesson) =>
        lesson.id === BIO.lesson4
          ? { offer: { productId: UNKNOWN_PRODUCT, priceMxn: KIT_PRICES.lesson, accessMonths: 12 } }
          : {},
      separate - 62,
    );
    open({ loadCatalog: using(catalog) });
    await ready();
    expect(saving()).toHaveAttribute('data-course-saving', 'lessons');
    expect(saving()).toHaveTextContent(
      text.saving.lessons(price(62), Math.floor((100 * 62) / separate)),
    );
  });

  it('si una clase no se vende suelta compara contra las unidades', async () => {
    const separate = KIT_PRICES.unitA + KIT_PRICES.unitB;
    open({ loadCatalog: using(variant(() => ({}), separate - 216)) });
    await ready();
    expect(saving()).toHaveAttribute('data-course-saving', 'units');
    expect(saving()).toHaveTextContent(
      text.saving.units(price(216), Math.floor((100 * 216) / separate)),
    );
  });

  it('si el curso completo no sale más barato no promete ahorro', async () => {
    open();
    await ready();
    expect(saving()).toBeNull();
  });

  it('si comprar clase por clase sale más barato que el curso no promete ahorro frente a las unidades', async () => {
    // Todas las clases a la venta. El curso cuesta un poco más que su suma y mucho menos que las dos unidades juntas
    const catalog = variant(
      (lesson) =>
        lesson.id === BIO.lesson4
          ? { offer: { productId: UNKNOWN_PRODUCT, priceMxn: KIT_PRICES.lesson, accessMonths: 12 } }
          : {},
      KIT_PRICES.lesson * 4 + 62,
    );
    open({ loadCatalog: using(catalog) });
    await ready();
    expect(saving()).toBeNull();
  });

  it('a quien ya tiene el curso no le dice cuánto ahorraría', async () => {
    const separate = KIT_PRICES.unitA + KIT_PRICES.unitB;
    open({
      loadCatalog: using(variant(() => ({}), separate - 216)),
      loadAccess: withAccess(grant({})),
    });
    await ready();
    expect(saving()).toBeNull();
  });
});

describe('Ficha nueva de un curso, lo que lee un buscador', () => {
  const description = () =>
    document.head.querySelector('meta[name="description"]')?.getAttribute('content') ?? null;
  const canonical = () =>
    document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;

  it('cada curso pone su título, su descripción y su dirección canónica, y los quita al salir', async () => {
    const view = open();
    await ready();
    // El título de la página se pinta antes de que corra el efecto que escribe en el head
    await waitFor(() => {
      expect(document.title).toBe(t.app.documentTitle('Biología de prueba'));
      expect(description()).toBe('Descripción del curso de prueba.');
      expect(canonical()).toBe(`${window.location.origin}/cursos/biologia-de-prueba`);
    });
    view.unmount();
    expect(description()).toBeNull();
    expect(canonical()).toBeNull();
  });

  it('un curso sin descripción propia arma una con su nombre y sus conteos', async () => {
    open({}, '/cursos/quimica-de-prueba');
    await screen.findByRole('heading', { level: 1, name: 'Química de prueba' });
    await waitFor(() => {
      expect(description()).toBe(
        text.seo.description(
          'Química de prueba',
          courseCatalogLaneText.card.units(1),
          courseCatalogLaneText.card.lessons(1),
        ),
      );
      expect(canonical()).toBe(`${window.location.origin}/cursos/quimica-de-prueba`);
    });
  });

  it('un curso que no existe no deja descripción ni dirección canónica', async () => {
    open({}, '/cursos/no-existe');
    await screen.findAllByText(t.lanes.catalog.detail.notFoundTitle);
    expect(description()).toBeNull();
    expect(canonical()).toBeNull();
  });
});
