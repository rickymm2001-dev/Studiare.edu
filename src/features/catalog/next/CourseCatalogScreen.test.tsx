// @vitest-environment jsdom
// La tienda de cursos con la ficha del curso elegido en la misma pantalla (17 de diciembre de 2026), con cargadores
// inyectados y sin red. Un curso es la materia completa. Los precios son valores de prueba que entran por los datos
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { accessEntry, IDS, NOW, TEST_PRICES } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { TWO_SUBJECTS } from '../testCatalog';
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
const count = () => document.querySelector('[data-catalog-toolbar] [role="status"]') as HTMLElement;
const shownCourse = () => document.querySelector('[data-course-screen] h2')?.textContent ?? null;
const tree = () => screen.getByRole('navigation', { name: text.treeTitle });

/** Los títulos de la lista de la izquierda, en orden */
const listTitles = () =>
  within(tree())
    .getAllByRole('link')
    .map((link) => link.querySelector('span')?.textContent);
const itemOf = (title: string) =>
  within(tree())
    .getAllByRole('link')
    .find((link) => link.querySelector('span')?.textContent === title) as HTMLElement;

describe('Tienda de cursos, encabezado', () => {
  it('lleva el título, el texto y Pago seguro con el acceso al confirmarse el pago, con iconos y sin emojis', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible();
    expect(screen.getByText(text.lead)).toBeVisible();
    const secure = screen.getByText(text.perkSecure);
    const instant = screen.getByText(text.perkInstant);
    expect(secure.querySelector('svg')).not.toBeNull();
    expect(instant.querySelector('svg')).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    // Con OXXO o SPEI el acceso espera al pago, así que el catálogo no promete acceso inmediato
    expect(document.body.textContent).not.toMatch(/inmediato/i);
  });

  it('el título, el texto y luego el buscador, el conteo y el orden, antes de la lista y de la ficha', async () => {
    open();
    await course('Materia de prueba');
    const order = [
      screen.getByRole('heading', { level: 1, name: text.title }),
      screen.getByText(text.lead),
      screen.getByRole('searchbox', { name: shared.searchLabel }),
      count(),
      screen.getByRole('combobox', { name: shared.sortLabel }),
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
  it('en /cursos se ve la ficha del primer curso, sin Volver a la tienda, con lo incluido a la vista', async () => {
    open();
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(shared.loading);
    expect(await course('Materia de prueba')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Volver a la tienda' })).toBeNull();
    expect(screen.getByText(text.card.included)).toBeVisible();
    expect(screen.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    expect(count()).toHaveTextContent(shared.resultCount(2));
  });

  it('cada curso lleva su título con sus unidades y clases, y el elegido va marcado', async () => {
    open({ subjectSlug: 'otra-materia' }, '/cursos/otra-materia');
    await course('Anatomía de prueba');
    expect(listTitles()).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    expect(itemOf('Materia de prueba')).toHaveTextContent('2 unidades · 3 clases');
    expect(itemOf('Materia de prueba')).toHaveAttribute('href', '/cursos/materia-de-prueba');
    expect(itemOf('Anatomía de prueba')).toHaveAttribute('aria-current', 'page');
    expect(itemOf('Materia de prueba')).not.toHaveAttribute('aria-current');
    expect(screen.queryByText(text.tree.hint)).toBeNull();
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

  it('al cambiar de curso se conservan la búsqueda y el orden, no la pestaña', async () => {
    open({}, '/cursos?orden=name&tab=instructor');
    await course('Anatomía de prueba');
    expect(itemOf('Materia de prueba')).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba?orden=name',
    );
  });

  it('las evaluaciones solo se dicen si el servidor las contó', async () => {
    open();
    await course('Materia de prueba');
    expect(itemOf('Materia de prueba').textContent).not.toMatch(/evaluaci/);
    cleanup();
    open({
      loadQuizScopes: quizScopes([
        { lessonId: IDS.lesson1, blockId: null, subjectId: null },
        { lessonId: null, blockId: IDS.block2, subjectId: null },
      ]),
    });
    await course('Materia de prueba');
    await waitFor(() => {
      expect(itemOf('Materia de prueba')).toHaveTextContent(
        '2 unidades · 3 clases · 2 evaluaciones',
      );
    });
    expect(itemOf('Anatomía de prueba').textContent).not.toMatch(/evaluaci/);
  });

  it('con acceso a la materia completa la ficha lo dice', async () => {
    open({ loadAccess: () => Promise.resolve({ ok: true, access: [accessEntry()] }) });
    await course('Materia de prueba');
    expect(screen.queryByRole('button', { name: /Agregar clase/ })).toBeNull();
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
    expect(ul.className).toContain('max-lg:overflow-x-auto');
    const layout = document.querySelector('[data-catalog-layout]') as HTMLElement;
    expect(layout.className).toContain('grid-cols-1');
    expect(layout.className).toContain('min-w-0');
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
  it('sale al final de la lista con Próximamente y lleva a su registro anticipado', async () => {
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
    expect(item).toHaveAttribute('href', '/proximamente/curso-proximo');
    expect(item).toHaveTextContent(text.tree.soon);
    expect(count()).toHaveTextContent(shared.resultCount(3));
  });

  it('sin materias pero con un curso próximo no dice que está vacío', async () => {
    open({ loadCatalog: ok({ subjects: [] }), loadUpcoming: upcomingOf(UPCOMING) });
    await waitFor(() => {
      expect(listTitles()).toEqual(['Curso próximo de prueba']);
    });
    expect(screen.queryByText(shared.emptyTitle)).toBeNull();
  });
});

describe('Tienda de cursos, búsqueda, orden y estados', () => {
  it('busca por título de materia, de unidad o de clase, y la lista sigue a la búsqueda', async () => {
    const user = userEvent.setup();
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await course('Materia de prueba');
    const search = screen.getByRole('searchbox', { name: shared.searchLabel });
    await user.type(search, 'CORAZON');
    await waitFor(() => {
      expect(listTitles()).toEqual(['Anatomía de prueba']);
    });
    expect(count()).toHaveTextContent(shared.resultCount(1));
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos?q=CORAZON');
    // En /cursos la ficha sigue al primero de la lista
    expect(await course('Anatomía de prueba')).toBeVisible();
    await user.clear(search);
    await user.type(search, 'clase tres');
    await waitFor(() => {
      expect(listTitles()).toEqual(['Materia de prueba']);
    });
    await user.clear(search);
    await user.type(search, 'proximo');
    await waitFor(() => {
      expect(listTitles()).toEqual(['Curso próximo de prueba']);
    });
  });

  it('avisa cuando nada coincide y deja borrar la búsqueda', async () => {
    const user = userEvent.setup();
    open({}, '/cursos?q=zzz');
    expect(await screen.findByText(shared.noResultsTitle)).toBeVisible();
    expect(screen.getByText(text.noResultsBody)).toBeVisible();
    expect(count()).toHaveTextContent(shared.resultCount(0));
    await user.click(screen.getByRole('button', { name: text.clearSearch }));
    expect(await course('Materia de prueba')).toBeVisible();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
  });

  it('con la dirección de un curso y una búsqueda que no lo incluye, la ficha sigue a la vista', async () => {
    open({ subjectSlug: 'materia-de-prueba' }, '/cursos/materia-de-prueba?q=CORAZON');
    expect(await course('Materia de prueba')).toBeVisible();
    expect(listTitles()).toEqual(['Anatomía de prueba']);
  });

  it('ordena la lista por precio y por nombre, y lo deja en la dirección', async () => {
    const user = userEvent.setup();
    open({ loadUpcoming: upcomingOf(UPCOMING) });
    await course('Materia de prueba');
    const select = screen.getByRole('combobox', { name: shared.sortLabel });
    await user.selectOptions(select, 'priceAsc');
    await waitFor(() => {
      expect(listTitles()).toEqual([
        'Anatomía de prueba',
        'Materia de prueba',
        'Curso próximo de prueba',
      ]);
    });
    expect(screen.getByTestId('where')).toHaveTextContent('orden=priceAsc');
    await user.selectOptions(select, 'recommended');
    await waitFor(() => {
      expect(listTitles().slice(0, 2)).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    });
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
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
    expect(screen.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
  });
});
