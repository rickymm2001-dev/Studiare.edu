// @vitest-environment jsdom
// La tienda de cursos con la ficha del curso elegido en la misma pantalla (17 de diciembre de 2026), con cargadores
// inyectados y sin red. Un curso es la materia completa. Los precios son valores de prueba que entran por los datos
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { addToCart, resetCartMemory } from '@/data/commerce/cartStore';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { accessEntry, IDS, NOW, TEST_PRICES } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { TWO_SUBJECTS } from '../testCatalog';
import type { QuizScope } from './CourseCatalogModel';
import { CourseCatalogScreen, type CourseCatalogScreenProps } from './CourseCatalogScreen';

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetCartMemory();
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
        detail={{
          instructorEnabled: false,
          reviewsEnabled: false,
          alumniEnabled: false,
          supportEnabled: false,
        }}
        {...props}
      />
      <Where />
    </MemoryRouter>,
  );
}

/** El curso que se ve a la derecha, por su título */
const course = (title: string) => screen.findByRole('heading', { level: 2, name: title });
const shownCourse = () => document.querySelector('[data-course-screen] h2')?.textContent ?? null;
const tree = () => screen.getByRole('navigation', { name: text.treeTitle });

/** Los títulos de la lista de la izquierda, en orden */
const listTitles = () =>
  within(tree())
    .getAllByRole('link')
    .map((link) => link.querySelector('[data-tree-title]')?.textContent);
const itemOf = (title: string) =>
  within(tree())
    .getAllByRole('link')
    .find((link) => link.querySelector('[data-tree-title]')?.textContent === title) as HTMLElement;
const noteOf = (title: string) => itemOf(title).querySelector('[data-tree-note]')?.textContent;

describe('Tienda de cursos, encabezado', () => {
  it('lleva el título Tienda y su explicación, sin buscador, conteo, orden ni iconos', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible();
    expect(text.title).toBe('Tienda');
    const lead = screen.getByText(text.lead);
    expect(lead).toBeVisible();
    await course('Materia de prueba');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    // La explicación va antes de la lista, y la lista antes de la ficha
    const order = [
      lead,
      tree(),
      screen.getByRole('heading', { level: 2, name: 'Materia de prueba' }),
    ];
    for (let i = 1; i < order.length; i += 1) {
      const previous = order[i - 1] as HTMLElement;
      const next = order[i] as HTMLElement;
      expect(
        previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});

describe('Tienda de cursos, lista de la izquierda y ficha', () => {
  it('en /cursos se ve la ficha del primer curso, sin Volver a la tienda, con el precio del curso junto a su enlace', async () => {
    open();
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(shared.loading);
    expect(await course('Materia de prueba')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Volver a la tienda' })).toBeNull();
    expect(document.querySelector('[data-buy-course] [data-row-price]')).toHaveTextContent(
      t.billing.price(TEST_PRICES.subject),
    );
  });

  it('cada curso lleva su título y su precio, y el elegido va marcado', async () => {
    open({ subjectSlug: 'otra-materia' }, '/cursos/otra-materia');
    await course('Anatomía de prueba');
    expect(listTitles()).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    expect(noteOf('Materia de prueba')).toBe(t.billing.price(TEST_PRICES.subject));
    expect(itemOf('Materia de prueba')).toHaveAttribute('href', '/cursos/materia-de-prueba');
    expect(itemOf('Anatomía de prueba')).toHaveAttribute('aria-current', 'page');
    expect(itemOf('Materia de prueba')).not.toHaveAttribute('aria-current');
  });

  it('con la dirección del curso se ve ese curso, y un curso que no existe lo dice', async () => {
    open({ subjectSlug: 'otra-materia' });
    expect(await course('Anatomía de prueba')).toBeVisible();
    expect(shownCourse()).toBe('Anatomía de prueba');
    cleanup();
    open({ subjectSlug: 'no-existe' });
    expect(await screen.findByText(t.lanes.catalog.detail.notFoundTitle)).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('las evaluaciones solo se dicen en la ficha si el servidor las contó', async () => {
    const facts = () => document.querySelector('[data-course-facts]');
    open();
    await course('Materia de prueba');
    expect(facts()?.textContent).not.toMatch(/evaluaci/);
    cleanup();
    open({
      loadQuizScopes: quizScopes([
        { lessonId: IDS.lesson1, blockId: null, subjectId: null },
        { lessonId: null, blockId: IDS.block2, subjectId: null },
      ]),
    });
    await course('Materia de prueba');
    await waitFor(() => {
      expect(facts()).toHaveTextContent(/2 unidades.*3 clases.*2 evaluaciones/);
    });
  });

  it('con acceso a la materia completa la ficha lo dice', async () => {
    open({ loadAccess: () => Promise.resolve({ ok: true, access: [accessEntry()] }) });
    await course('Materia de prueba');
    expect(screen.queryByRole('button', { name: /Agregar clase/ })).toBeNull();
    expect(noteOf('Materia de prueba')).toBe(text.tree.owned);
  });

  it('con una sola unidad comprada la lista dice cuántas tiene', async () => {
    open({
      loadAccess: () =>
        Promise.resolve({
          ok: true,
          access: [accessEntry({ scope: 'block', subjectId: null, blockId: IDS.block1 })],
        }),
    });
    await course('Materia de prueba');
    expect(noteOf('Materia de prueba')).toBe(text.tree.ownedUnits(1));
  });

  it('los encabezados van en orden, un h1 y los demás en h2 o más abajo', async () => {
    open();
    await course('Materia de prueba');
    const levels = screen.getAllByRole('heading').map((heading) => heading.tagName);
    expect(levels[0]).toBe('H1');
    expect(levels.filter((level) => level === 'H1')).toHaveLength(1);
  });

  it('en el teléfono la lista va en una fila que se desliza y la página no se ensancha', async () => {
    open();
    await course('Materia de prueba');
    const ul = tree().querySelector('ul') as HTMLElement;
    expect(ul.className).toContain('max-xl:overflow-x-auto');
    const layout = document.querySelector('[data-catalog-layout]') as HTMLElement;
    expect(layout.className).toContain('grid-cols-1');
    expect(layout.className).toContain('min-w-0');
  });

  it('en esa fila un título muy largo cabe en la pantalla, en dos renglones', async () => {
    open();
    await course('Materia de prueba');
    const item = itemOf('Materia de prueba');
    expect(item.className).toContain('max-xl:max-w-[min(17rem,100vw-5rem)]');
    expect(item.className).not.toContain('whitespace-nowrap');
    expect(item.querySelector('[data-tree-title]')?.className).toContain('max-xl:line-clamp-2');
  });

  it('en esa fila el curso de la dirección queda a la vista, y la página no se mueve', async () => {
    // Cada curso mide 300 px y la ventana 360. jsdom no mide, así que las medidas se ponen aquí
    const ITEM = 300;
    const VIEW = 360;
    const isRow = (node: Element) => node.tagName === 'UL' && node.closest('nav') !== null;
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return isRow(this) ? VIEW : 0;
    });
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return isRow(this) ? this.children.length * ITEM : 0;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const item = this.closest('li');
      const row = item?.parentElement;
      if (!item || !row || !isRow(row)) return new DOMRect(0, 0, isRow(this) ? VIEW : 0, 44);
      return new DOMRect([...row.children].indexOf(item) * ITEM - row.scrollLeft, 0, ITEM, 44);
    });
    const scrollPage = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const row = () => tree().querySelector('ul') as HTMLElement;

    const first = open();
    await course('Materia de prueba');
    expect(row().scrollLeft).toBeLessThanOrEqual(0);
    first.unmount();

    open({ subjectSlug: 'otra-materia' }, '/cursos/otra-materia');
    await course('Anatomía de prueba');
    const chosen = itemOf('Anatomía de prueba').getBoundingClientRect();
    expect(chosen.left).toBeGreaterThanOrEqual(0);
    expect(chosen.right).toBeLessThanOrEqual(VIEW);
    expect(row().scrollLeft).toBeGreaterThan(0);
    expect(scrollPage).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe('Tienda de cursos, lo que lee un buscador', () => {
  const description = () =>
    document.head.querySelector('meta[name="description"]')?.getAttribute('content') ?? null;
  const canonical = () =>
    document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;

  it('en /cursos el título, la descripción y la dirección canónica son los de la tienda, no los del primer curso', async () => {
    const view = open();
    await course('Materia de prueba');
    expect(document.title).toBe(t.app.documentTitle(text.title));
    expect(description()).toBe(text.seo.description);
    expect(canonical()).toBe(`${window.location.origin}/cursos`);
    view.unmount();
    expect(description()).toBeNull();
    expect(canonical()).toBeNull();
  });

  it('con un curso en la dirección, cada curso pone su título, su descripción y su dirección canónica', async () => {
    open({ subjectSlug: 'otra-materia' }, '/cursos/otra-materia');
    await course('Anatomía de prueba');
    expect(document.title).toBe(t.app.documentTitle('Anatomía de prueba'));
    expect(description()).toBe('Otra materia de prueba');
    expect(canonical()).toBe(`${window.location.origin}/cursos/otra-materia`);
    cleanup();
    open({ subjectSlug: 'materia-de-prueba' }, '/cursos/materia-de-prueba');
    await course('Materia de prueba');
    expect(document.title).toBe(t.app.documentTitle('Materia de prueba'));
    expect(description()).toBe('Descripción de la materia de prueba');
    expect(canonical()).toBe(`${window.location.origin}/cursos/materia-de-prueba`);
  });

  it('un curso que no existe no toma la descripción ni la dirección canónica de otro', async () => {
    open({ subjectSlug: 'no-existe' }, '/cursos/no-existe');
    await screen.findByText(t.lanes.catalog.detail.notFoundTitle);
    expect(document.title).toBe(t.app.documentTitle(text.title));
    expect(description()).toBeNull();
    expect(canonical()).toBeNull();
  });

  it('la ficha dentro de la tienda dice cuánto video trae el curso', async () => {
    open();
    await course('Materia de prueba');
    // Dos de las tres clases traen duración, así que el total lo avisa
    expect(document.querySelector('[data-course-facts]')).toHaveTextContent(
      /más de 40 min de video/,
    );
  });
});

describe('Tienda de cursos, curso próximo', () => {
  it('sale al final de la lista con Próximamente y abre ahí mismo su cuestionario, con el carrito a un lado', async () => {
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await course('Materia de prueba');
    await waitFor(() => {
      expect(listTitles()).toEqual([
        'Materia de prueba',
        'Anatomía de prueba',
        'Curso próximo de prueba',
      ]);
    });
    const item = itemOf('Curso próximo de prueba');
    expect(item).toHaveAttribute('href', '/cursos?proximo=curso-proximo');
    expect(item).toHaveTextContent(text.tree.soon);
    await userEvent.click(item);
    expect(await course('Curso próximo de prueba')).toBeVisible();
    expect(screen.getByRole('form', { name: waitlistLaneText.form.title })).toBeVisible();
    expect(screen.getByText(waitlistLaneText.card.discountLine(37))).toBeVisible();
    expect(itemOf('Curso próximo de prueba')).toHaveAttribute('aria-current', 'page');
    expect(itemOf('Materia de prueba')).not.toHaveAttribute('aria-current');
    expect(document.querySelector('[data-course-screen]')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Tu carrito' })).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('manda el registro del curso que se ve, con los datos de la persona', async () => {
    const join = vi.fn(() => Promise.resolve({ ok: true as const }));
    open(
      {
        loadUpcoming: upcomingOf(UPCOMING),
        waitlist: { join, readCode: () => Promise.resolve(null), supportEmail: null },
      },
      '/cursos?proximo=curso-proximo',
    );
    const form = await screen.findByRole('form', { name: waitlistLaneText.form.title });
    const user = userEvent.setup();
    await user.type(within(form).getByLabelText(waitlistLaneText.form.name), 'Ana');
    await user.type(within(form).getByLabelText(waitlistLaneText.form.email), 'ana@ejemplo.mx');
    await user.click(
      within(form).getByRole('radio', { name: waitlistLaneText.interests.personal }),
    );
    await user.click(within(form).getByRole('checkbox', { name: waitlistLaneText.form.consent }));
    await user.click(within(form).getByRole('button', { name: waitlistLaneText.form.submit }));
    expect(await screen.findByText(waitlistLaneText.done.title)).toBeVisible();
    expect(join).toHaveBeenCalledWith(
      'curso-proximo',
      expect.objectContaining({ email: 'ana@ejemplo.mx' }),
    );
  });

  it('mientras llegan los cursos próximos no pinta otro en lugar del pedido, y si no existe deja el primero', async () => {
    let release: (courses: UpcomingCourse[]) => void = () => undefined;
    const pending = new Promise<UpcomingCourse[]>((resolve) => {
      release = resolve;
    });
    open({ loadUpcoming: () => pending }, '/cursos?proximo=ya-no-existe');
    await screen.findByRole('link', { name: /Materia de prueba/ });
    expect(shownCourse()).toBeNull();
    release([UPCOMING]);
    expect(await course('Materia de prueba')).toBeVisible();
  });

  it('las condiciones del registro van antes del cuestionario', async () => {
    open(
      { loadUpcoming: upcomingOf({ ...UPCOMING, terms: 'Condiciones de prueba.' }) },
      '/cursos?proximo=curso-proximo',
    );
    const form = await screen.findByRole('form', { name: waitlistLaneText.form.title });
    expect(
      screen.getByText('Condiciones de prueba.').compareDocumentPosition(form) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('con un curso en la dirección manda ese curso, aunque venga ?proximo=', async () => {
    open(
      { subjectSlug: 'otra-materia', loadUpcoming: upcomingOf(UPCOMING) },
      '/cursos/otra-materia?proximo=curso-proximo',
    );
    expect(await course('Anatomía de prueba')).toBeVisible();
    await screen.findByRole('link', { name: /Curso próximo de prueba/ });
    expect(shownCourse()).toBe('Anatomía de prueba');
    expect(screen.queryByRole('form', { name: waitlistLaneText.form.title })).toBeNull();
  });

  it('sin materias pero con un curso próximo no dice que está vacío y se ve su cuestionario', async () => {
    open({ loadCatalog: ok({ subjects: [] }), loadUpcoming: upcomingOf(UPCOMING) });
    await waitFor(() => {
      expect(listTitles()).toEqual(['Curso próximo de prueba']);
    });
    expect(screen.queryByText(shared.emptyTitle)).toBeNull();
    expect(screen.getByRole('form', { name: waitlistLaneText.form.title })).toBeVisible();
  });
});

describe('Tienda de cursos, la barra fija del carrito y la franja del pie', () => {
  const GAP = 'max-lg:pb-20';
  const root = () => document.querySelector('[data-course-catalog]') as HTMLElement;

  it.each([
    ['un curso', '/cursos', '[data-course-screen]'],
    ['un curso próximo', '/cursos?proximo=curso-proximo', '[data-upcoming-course]'],
  ])('con %s, el hueco de la barra va después de la franja y solo ahí', async (_, entry, inner) => {
    addToCart(TWO_SUBJECTS.subjects[0]?.offer?.productId ?? '');
    open({ loadUpcoming: upcomingOf(UPCOMING) }, entry);
    await waitFor(() => {
      expect(document.querySelector(inner)).not.toBeNull();
    });
    // Con poca altura no sale ni la barra ni su hueco. El total y el botón quedan en la caja Tu carrito
    expect(document.querySelector('[data-course-cart-bar]')).toHaveClass(
      '[@media(max-height:500px)]:hidden',
    );
    expect(document.querySelector('[data-course-cart]')).not.toBeNull();
    expect(root()).toHaveClass(GAP, '[@media(max-height:500px)]:pb-0');
    expect(root()).toContainElement(document.querySelector('[data-trust-strip]'));
    expect(document.querySelector(inner)).not.toHaveClass(GAP);
  });

  it('con el carrito vacío no hay hueco', async () => {
    open();
    await course('Materia de prueba');
    expect(root()).not.toHaveClass(GAP);
  });
});

describe('Tienda de cursos, estados', () => {
  it('un enlace guardado con una búsqueda o un orden de antes abre la tienda completa', async () => {
    open({}, '/cursos?q=zzz&orden=name');
    await course('Materia de prueba');
    expect(listTitles()).toEqual(['Materia de prueba', 'Anatomía de prueba']);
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
    expect(await course('Materia de prueba')).toBeVisible();
    expect(loadCatalog).toHaveBeenCalledTimes(2);
  });

  it('si falla el acceso se ve igual, con precios', async () => {
    open({ loadAccess: () => Promise.resolve({ ok: false, reason: 'unauthorized' }) });
    await course('Materia de prueba');
    expect(document.querySelector('[data-buy-course] [data-row-price]')).toHaveTextContent(
      t.billing.price(TEST_PRICES.subject),
    );
  });
});
