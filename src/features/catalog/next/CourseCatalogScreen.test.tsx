// @vitest-environment jsdom
// Catálogo de cursos nuevo (lámina 18), con cargadores inyectados y sin red. Un curso es la materia completa. Los
// precios y el descuento son valores de prueba que entran por los datos
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { accessEntry, IDS, NOW, TEST_PRICES } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { OTHER, OTHER_PRICES, TWO_SUBJECTS } from '../testCatalog';
import type { QuizScope } from './CourseCatalogModel';
import { CourseCatalogScreen, type CourseCatalogScreenProps } from './CourseCatalogScreen';

afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

const shared = t.lanes.catalog.catalog;
const text = courseCatalogLaneText;

const UPCOMING: UpcomingCourse = {
  slug: 'curso-proximo',
  title: 'Curso próximo de prueba',
  blurb: '',
  discountPct: 37,
  discountDays: 30,
  terms: '',
};

const ok =
  (catalog: StoreCatalog = TWO_SUBJECTS) =>
  () =>
    Promise.resolve({ ok: true as const, catalog });
const noAccess = (): Promise<MyAccessResult> => Promise.resolve({ ok: true, access: [] });
const quizScopes = (scopes: QuizScope[] | null) => () => Promise.resolve(scopes);
const upcomingOf =
  (...courses: UpcomingCourse[]) =>
  () =>
    Promise.resolve(courses);

function Where() {
  const location = useLocation();
  return <span data-testid="where">{`${location.pathname}${location.search}`}</span>;
}

function open(props: CourseCatalogScreenProps = {}, entry = '/cursos') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <CourseCatalogScreen
        loadCatalog={ok()}
        loadAccess={noAccess}
        loadUpcoming={upcomingOf()}
        loadQuizScopes={quizScopes(null)}
        now={() => NOW}
        {...props}
      />
      <Where />
    </MemoryRouter>,
  );
}

const list = () => screen.findByRole('list', { name: shared.regionLabel });
const cardTitles = async () =>
  within(await list())
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
const cardOf = (title: string) => {
  const cards = screen.getByRole('list', { name: shared.regionLabel });
  const heading = within(cards).getByRole('heading', { level: 3, name: title });
  return heading.closest('article') as HTMLElement;
};
const tree = () => screen.getByRole('navigation', { name: text.treeTitle });

describe('Catálogo de cursos nuevo, encabezado y tarjetas', () => {
  it('lleva el título, el texto y Pago seguro con Acceso inmediato, con iconos y sin emojis', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible();
    expect(screen.getByText(text.lead)).toBeVisible();
    const secure = screen.getByText(text.perkSecure);
    const instant = screen.getByText(text.perkInstant);
    expect(secure.querySelector('svg')).not.toBeNull();
    expect(instant.querySelector('svg')).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('muestra esqueletos al cargar y luego una tarjeta por curso, que es la materia, con sus conteos', async () => {
    open();
    expect(screen.getByRole('status')).toHaveTextContent(shared.loading);
    expect(await cardTitles()).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    const card = cardOf('Materia de prueba');
    expect(card).toHaveTextContent('Materia de prueba · 2 unidades · 3 clases');
    expect(card).toHaveTextContent(text.card.included);
    expect(cardOf('Anatomía de prueba')).toHaveTextContent(
      'Anatomía de prueba · 1 unidad · 1 clase',
    );
    expect(screen.getByRole('status')).toHaveTextContent(shared.resultCount(2));
  });

  it('los precios por clase y del curso completo salen del catálogo, con el formato de la app', async () => {
    open();
    await list();
    const card = within(cardOf('Materia de prueba'));
    expect(card.getByText(text.card.perLesson)).toBeVisible();
    expect(card.getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    expect(card.getByText(text.card.fullCourse)).toBeVisible();
    expect(card.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    // Sin clases sueltas a la venta solo sale el curso completo
    const other = within(cardOf('Anatomía de prueba'));
    expect(other.queryByText(text.card.perLesson)).toBeNull();
    expect(other.getByText(t.billing.price(OTHER_PRICES.subject))).toBeVisible();
  });

  it('el enlace de la tarjeta lleva a la ficha del curso', async () => {
    open();
    await list();
    const link = within(cardOf('Materia de prueba')).getByRole('link', {
      name: text.card.seeAllOf('Materia de prueba'),
    });
    expect(link).toHaveTextContent(text.card.seeAll);
    expect(link).toHaveAttribute('href', '/cursos/materia-de-prueba');
  });

  it('un curso que no se vende lo dice con el texto de siempre, y solo con unidades a la venta dice desde', async () => {
    const [subject] = TWO_SUBJECTS.subjects;
    if (!subject) throw new Error('fixture sin materias');
    const noLessonOffers = subject.blocks.map((block) => ({
      ...block,
      lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
    }));
    const onlyUnits: StoreSubject = { ...subject, offer: null, blocks: noLessonOffers };
    const nothing: StoreSubject = {
      ...subject,
      id: OTHER.subject,
      slug: 'sin-venta',
      title: 'Materia sin venta',
      offer: null,
      blocks: noLessonOffers.map((block) => ({ ...block, offer: null })),
    };
    open({ loadCatalog: ok({ subjects: [onlyUnits, nothing] }) });
    await list();
    const first = within(cardOf('Materia de prueba'));
    expect(first.getByText(text.card.perUnitFrom)).toBeVisible();
    expect(first.getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    const second = within(cardOf('Materia sin venta'));
    expect(second.getByText(t.lanes.catalog.card.notForSale)).toBeVisible();
    expect(
      second.getByRole('link', { name: text.card.seeAllOf('Materia sin venta') }),
    ).toBeVisible();
  });

  it('las evaluaciones solo se dicen si el servidor las contó', async () => {
    open();
    await list();
    expect(cardOf('Materia de prueba').textContent).not.toMatch(/evaluaci/);
    cleanup();
    open({
      loadQuizScopes: quizScopes([
        { lessonId: IDS.lesson1, blockId: null, subjectId: null },
        { lessonId: null, blockId: IDS.block2, subjectId: null },
      ]),
    });
    await list();
    expect(await screen.findByText(/2 evaluaciones/)).toBeVisible();
    expect(cardOf('Materia de prueba')).toHaveTextContent(
      'Materia de prueba · 2 unidades · 3 clases · 2 evaluaciones',
    );
    // Un curso sin cuestionarios publicados no presume cero
    expect(cardOf('Anatomía de prueba').textContent).not.toMatch(/evaluaci/);
    cleanup();
    open({ loadQuizScopes: () => Promise.reject(new Error('sin servidor')) });
    await list();
    expect(cardOf('Materia de prueba').textContent).not.toMatch(/evaluaci/);
  });

  it('con acceso a la materia completa dice Ya es tuyo, y con una sola unidad no', async () => {
    open({
      loadAccess: () => Promise.resolve({ ok: true, access: [accessEntry()] }),
    });
    await list();
    expect(within(cardOf('Materia de prueba')).getByText(text.card.owned)).toBeVisible();
    expect(within(cardOf('Anatomía de prueba')).queryByText(text.card.owned)).toBeNull();
    cleanup();
    open({
      loadAccess: () =>
        Promise.resolve({
          ok: true,
          access: [accessEntry({ scope: 'block', blockId: IDS.block1 })],
        }),
    });
    await list();
    expect(screen.queryByText(text.card.owned)).toBeNull();
  });

  it('los encabezados van en orden, un h1, dos h2 y los cursos en h3', async () => {
    open();
    await list();
    const levels = screen
      .getAllByRole('heading')
      .map((heading) => `${heading.tagName} ${heading.textContent}`);
    expect(levels).toEqual([
      `H1 ${text.title}`,
      `H2 ${text.treeTitle}`,
      'H3 Materia de prueba',
      'H3 Anatomía de prueba',
      `H2 ${text.listTitle}`,
      'H3 Materia de prueba',
      'H3 Anatomía de prueba',
    ]);
  });
});

describe('Catálogo de cursos nuevo, temario en árbol', () => {
  it('cada curso lleva su título y Ver todas las unidades con su número, y el primero nace abierto', async () => {
    open();
    await list();
    const nav = within(tree());
    expect(nav.getByRole('link', { name: 'Materia de prueba' })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba',
    );
    const first = nav.getByRole('button', { name: text.tree.unitsOf('Materia de prueba', 2) });
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(first).toHaveTextContent(`${text.tree.seeUnits} (2)`);
    const second = nav.getByRole('button', { name: text.tree.unitsOf('Anatomía de prueba', 1) });
    expect(second).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(second.getAttribute('aria-controls') ?? '')).not.toBeVisible();
    expect(nav.queryByRole('link', { name: /Alfa del corazón/ })).toBeNull();
  });

  it('las unidades abren y cierran con su botón, y la unidad y sus clases llevan a la ficha en esa unidad', async () => {
    const user = userEvent.setup();
    open();
    await list();
    const nav = within(tree());
    const unit = nav.getByRole('link', { name: 'Bloque uno (3 clases)' });
    expect(unit).toHaveAttribute('href', '/cursos/materia-de-prueba?unidad=bloque-uno');
    expect(nav.queryByRole('link', { name: 'Clase dos' })).toBeNull();
    const toggle = nav.getByRole('button', { name: text.tree.lessonsOf('Bloque uno') });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const lessons = nav.getByRole('list', { name: text.tree.lessonsListOf('Bloque uno') });
    expect(
      within(lessons)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Clase uno', 'Clase dos', 'Clase tres']);
    expect(nav.getByRole('link', { name: 'Clase dos' })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba?unidad=bloque-uno',
    );
    await user.click(toggle);
    expect(nav.queryByRole('link', { name: 'Clase dos' })).toBeNull();
    // Una unidad sin clases no tiene nada que abrir
    expect(nav.getByRole('link', { name: 'Bloque dos (0 clases)' })).toBeVisible();
    expect(nav.queryByRole('button', { name: text.tree.lessonsOf('Bloque dos') })).toBeNull();
    // Y Ver todas las unidades se cierra
    const units = nav.getByRole('button', { name: text.tree.unitsOf('Materia de prueba', 2) });
    await user.click(units);
    expect(units).toHaveAttribute('aria-expanded', 'false');
    expect(nav.queryByRole('link', { name: /Bloque uno/ })).toBeNull();
  });

  it('en el teléfono el temario va plegado bajo un botón que lo abre', async () => {
    const user = userEvent.setup();
    open();
    await list();
    const toggle = screen.getByRole('button', { name: text.treeToggle });
    const panel = document.querySelector('[data-tree-panel]') as HTMLElement;
    expect(toggle.className).toContain('lg:hidden');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', panel.id);
    expect(panel.className).toContain('max-lg:hidden');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel.className).not.toContain('max-lg:hidden');
    // Una sola columna en el teléfono y nada que ensanche la página
    const layout = document.querySelector('[data-catalog-layout]') as HTMLElement;
    expect(layout.className).toContain('grid-cols-1');
    expect(layout.className).toContain('min-w-0');
  });
});

describe('Catálogo de cursos nuevo, curso próximo', () => {
  it('sale al final en las tarjetas y en el árbol, con su registro anticipado y el descuento del servidor', async () => {
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await list();
    const card = (await screen.findByText(text.upcoming.interest)).closest(
      'article',
    ) as HTMLElement;
    expect(await cardTitles()).toEqual([
      'Materia de prueba',
      'Anatomía de prueba',
      'Curso próximo de prueba',
    ]);
    expect(card).toHaveTextContent(`Curso próximo de prueba · ${text.upcoming.soon}`);
    const link = within(card).getByRole('link');
    expect(link).toHaveTextContent(
      `${text.upcoming.earlyLead} ${text.upcoming.earlyJoin} ${text.upcoming.earlyDiscount(37)}`,
    );
    expect(link).toHaveAttribute('href', '/proximamente/curso-proximo');
    expect(within(card).getByText(text.upcoming.working)).toBeVisible();
    expect(within(card).getByText(text.upcoming.boost)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(shared.resultCount(3));
    const item = within(tree()).getByRole('link', { name: 'Curso próximo de prueba' });
    expect(item).toHaveAttribute('href', '/proximamente/curso-proximo');
    expect(item.closest('li')).toHaveTextContent(text.tree.soon);
  });

  it('sin descuento en el servidor no promete ninguno', async () => {
    open({ loadUpcoming: upcomingOf({ ...UPCOMING, discountPct: 0 }) });
    await list();
    const card = (await screen.findByText(text.upcoming.interest)).closest(
      'article',
    ) as HTMLElement;
    expect(within(card).getByRole('link')).toHaveTextContent(text.upcoming.earlyLead);
    expect(card.textContent).not.toMatch(/descuento|%/);
  });

  it('sin materias pero con un curso próximo no dice que está vacío', async () => {
    open({ loadCatalog: ok({ subjects: [] }), loadUpcoming: upcomingOf(UPCOMING) });
    expect(await cardTitles()).toEqual(['Curso próximo de prueba']);
    expect(screen.queryByText(shared.emptyTitle)).toBeNull();
  });
});

describe('Catálogo de cursos nuevo, búsqueda, orden y estados', () => {
  it('busca por título de materia, de unidad o de clase, y abre en el árbol la rama donde está', async () => {
    const user = userEvent.setup();
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await list();
    const search = screen.getByRole('searchbox', { name: shared.searchLabel });
    await user.type(search, 'CORAZON');
    expect(await cardTitles()).toEqual(['Anatomía de prueba']);
    expect(screen.getByRole('status')).toHaveTextContent(shared.resultCount(1));
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos?q=CORAZON');
    expect(within(tree()).getByRole('link', { name: /Alfa del corazón/ })).toBeVisible();
    expect(within(tree()).queryByRole('link', { name: 'Materia de prueba' })).toBeNull();
    await user.clear(search);
    await user.type(search, 'clase tres');
    expect(await cardTitles()).toEqual(['Materia de prueba']);
    expect(within(tree()).getByRole('link', { name: 'Clase tres' })).toBeVisible();
    await user.clear(search);
    await user.type(search, 'proximo');
    expect(await cardTitles()).toEqual(['Curso próximo de prueba']);
  });

  it('avisa cuando nada coincide y deja borrar la búsqueda', async () => {
    const user = userEvent.setup();
    open({}, '/cursos?q=zzz');
    expect(await screen.findByText(shared.noResultsTitle)).toBeVisible();
    expect(screen.getByText(text.noResultsBody)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(shared.resultCount(0));
    await user.click(screen.getByRole('button', { name: text.clearSearch }));
    expect(await cardTitles()).toHaveLength(2);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
  });

  it('ordena las tarjetas por precio y por nombre, y lo deja en la dirección', async () => {
    const user = userEvent.setup();
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await list();
    const select = screen.getByRole('combobox', { name: shared.sortLabel });
    await user.selectOptions(select, 'priceAsc');
    expect(await cardTitles()).toEqual([
      'Anatomía de prueba',
      'Materia de prueba',
      'Curso próximo de prueba',
    ]);
    expect(screen.getByTestId('where')).toHaveTextContent('orden=priceAsc');
    await user.selectOptions(select, 'name');
    expect((await cardTitles()).slice(0, 2)).toEqual(['Anatomía de prueba', 'Materia de prueba']);
    await user.selectOptions(select, 'recommended');
    expect((await cardTitles()).slice(0, 2)).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
  });

  it('el buscador, el conteo y el orden van en ese orden, antes del temario y de las tarjetas', async () => {
    open();
    const cards = await list();
    const order = [
      screen.getByRole('searchbox', { name: shared.searchLabel }),
      screen.getByRole('status'),
      screen.getByRole('combobox', { name: shared.sortLabel }),
      tree(),
      cards,
    ];
    for (let i = 1; i < order.length; i += 1) {
      const previous = order[i - 1] as HTMLElement;
      const next = order[i] as HTMLElement;
      expect(
        previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('?materia= ya no filtra, lleva a la ficha de ese curso', async () => {
    open({}, '/cursos?materia=otra-materia');
    await waitFor(() => {
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos\/otra-materia$/);
    });
  });

  it('vacío avisa que pronto habrá cursos', async () => {
    open({ loadCatalog: ok({ subjects: [] }) });
    expect(await screen.findByText(shared.emptyTitle)).toBeVisible();
  });

  it('error anuncia el fallo y reintenta', async () => {
    const loadCatalog = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, catalog: TWO_SUBJECTS });
    open({ loadCatalog });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(shared.errorTitle);
    fireEvent.click(within(alert).getByRole('button'));
    expect(await cardTitles()).toHaveLength(2);
    expect(loadCatalog).toHaveBeenCalledTimes(2);
  });

  it('si falla el acceso se ve igual, con precios', async () => {
    open({ loadAccess: () => Promise.resolve({ ok: false, reason: 'unauthorized' }) });
    await list();
    expect(screen.getByText(t.billing.price(OTHER_PRICES.subject))).toBeVisible();
  });
});
