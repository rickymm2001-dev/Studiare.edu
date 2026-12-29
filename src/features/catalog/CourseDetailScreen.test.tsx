// @vitest-environment jsdom
// Ficha de curso, con cargadores inyectados y sin red
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import type { PublicReviewsResult } from '@/data/catalog/reviews';
import { asksOpenUnit, OPEN_UNIT_STATE } from '@/features/store/paths';
import { accessEntry, IDS, NOW, TEST_PRICES } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
import { CourseDetailScreen, type CourseDetailScreenProps } from './CourseDetailScreen';
import { TWO_SUBJECTS } from './testCatalog';

afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

const text = t.lanes.catalog.detail;
const loadCatalog = () => Promise.resolve({ ok: true as const, catalog: TWO_SUBJECTS });
const noAccess = (): Promise<MyAccessResult> => Promise.resolve({ ok: true, access: [] });
const withAccess =
  (...rows: ReturnType<typeof accessEntry>[]) =>
  () =>
    Promise.resolve({ ok: true as const, access: rows });

function Where() {
  const location = useLocation();
  return (
    <>
      <span data-testid="where">{`${location.pathname}${location.search}`}</span>
      <span data-testid="estado">{JSON.stringify(location.state)}</span>
    </>
  );
}

function open(
  props: Partial<CourseDetailScreenProps> = {},
  entry: InitialEntry = '/cursos/materia-de-prueba/bloque-uno',
) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/cursos/:subjectSlug/:blockSlug"
          element={
            <CourseDetailScreen
              loadCatalog={loadCatalog}
              loadAccess={noAccess}
              now={() => NOW}
              {...props}
            />
          }
        />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('Ficha de curso', () => {
  it('muestra migas, título, datos, el precio de la oferta y el panel de compra', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Bloque uno' })).toBeVisible();
    const crumbs = screen.getByRole('navigation', { name: text.breadcrumbLabel });
    expect(within(crumbs).getByRole('link', { name: text.crumbCatalog })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(within(crumbs).getByRole('link', { name: 'Materia de prueba' })).toHaveAttribute(
      'href',
      '/cursos?materia=materia-de-prueba',
    );
    expect(within(crumbs).getByText('Bloque uno')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('3 clases')).toBeVisible();
    expect(screen.getByText(text.months(12))).toBeVisible();
    const sidebar = screen.getByRole('complementary', { name: text.sidebar.regionLabel });
    expect(within(sidebar).getAllByText(t.billing.price(TEST_PRICES.block)).length).toBeGreaterThan(
      0,
    );
    const panel = within(sidebar).getByRole('region', {
      name: t.lanes.commerce.purchase.regionLabel,
    });
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    // El precio sale una sola vez en la barra lateral, ya dentro del panel de compra
    expect(within(sidebar).getAllByText(t.billing.price(TEST_PRICES.block))).toHaveLength(1);
    expect(within(sidebar).queryByText(text.sidebar.priceLabel)).toBeNull();
    // La cabecera es un banner del curso con las migas y el título
    const banner = document.querySelector('[data-course-banner]');
    expect(banner?.className).toContain('bg-cream');
    expect(banner).toContainElement(crumbs);
    // La alternativa de la materia completa lleva al catálogo con la materia elegida
    expect(
      within(sidebar).getByRole('link', { name: text.sidebar.alsoLink('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
  });

  it('la pestaña Contenido trae la descripción y lo que incluye, y Reseñas no está con la bandera apagada', async () => {
    open();
    await screen.findByRole('heading', { level: 1, name: 'Bloque uno' });
    expect(screen.getAllByRole('tab').map((node) => node.textContent)).toEqual([
      text.tabs.content,
      text.tabs.syllabus,
    ]);
    const panel = screen.getByRole('tabpanel', { name: text.tabs.content });
    expect(within(panel).getByText('Primer bloque')).toBeVisible();
    expect(
      within(panel).getByRole('heading', { name: t.lanes.content.store.includesTitle }),
    ).toBeVisible();
    expect(screen.queryByRole('tab', { name: text.tabs.reviews })).toBeNull();
  });

  it('las pestañas se mueven con las flechas, Inicio y Fin, y la activa queda en la dirección', async () => {
    const user = userEvent.setup();
    open({
      reviewsEnabled: true,
      reviewLoaders: {
        loadReviews: () => Promise.resolve({ ok: true, reviews: null }),
        loadMine: () => Promise.resolve({ ok: false, reason: 'unauthorized' }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Bloque uno' });
    expect(screen.getByRole('tablist', { name: text.tabsLabel })).toBeVisible();
    expect(tab(text.tabs.content)).toHaveAttribute('aria-selected', 'true');
    expect(tab(text.tabs.syllabus)).toHaveAttribute('tabindex', '-1');
    tab(text.tabs.content).focus();
    await user.keyboard('{ArrowRight}');
    expect(tab(text.tabs.syllabus)).toHaveAttribute('aria-selected', 'true');
    expect(tab(text.tabs.syllabus)).toHaveFocus();
    expect(screen.getByTestId('where')).toHaveTextContent('?tab=syllabus');
    expect(screen.getByRole('tabpanel', { name: text.tabs.syllabus })).toBeVisible();
    await user.keyboard('{End}');
    expect(tab(text.tabs.reviews)).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(tab(text.tabs.content)).toHaveFocus();
    expect(screen.getByTestId('where')).not.toHaveTextContent('tab=');
    await user.keyboard('{ArrowLeft}');
    expect(tab(text.tabs.reviews)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(tab(text.tabs.content)).toHaveFocus();
    // Un clic también cambia
    await user.click(tab(text.tabs.syllabus));
    expect(tab(text.tabs.syllabus)).toHaveAttribute('aria-selected', 'true');
  });

  it('?tab= abre la pestaña, y una desconocida abre Contenido', async () => {
    open({}, '/cursos/materia-de-prueba/bloque-uno?tab=syllabus');
    await screen.findByRole('heading', { level: 1, name: 'Bloque uno' });
    expect(tab(text.tabs.syllabus)).toHaveAttribute('aria-selected', 'true');
    cleanup();
    open({}, '/cursos/materia-de-prueba/bloque-uno?tab=instructor');
    await screen.findByRole('heading', { level: 1, name: 'Bloque uno' });
    expect(tab(text.tabs.content)).toHaveAttribute('aria-selected', 'true');
  });

  it('el temario lista las clases en orden, con duración, candado y enlace solo a la de muestra', async () => {
    open({}, '/cursos/materia-de-prueba/bloque-uno?tab=syllabus');
    const panel = await screen.findByRole('tabpanel', { name: text.tabs.syllabus });
    const items = within(panel).getAllByRole('listitem');
    expect(items.map((item) => within(item).getAllByRole('heading')[0]?.textContent)).toEqual([
      'Clase uno',
      'Clase dos',
      'Clase tres',
    ]);
    expect(within(panel).getByText('10 min')).toBeVisible();
    expect(within(panel).getByRole('link', { name: 'Clase uno' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    expect(within(panel).queryByRole('link', { name: 'Clase dos' })).toBeNull();
    expect(within(panel).getAllByText(text.lockedLabel)).toHaveLength(2);
  });

  it('la clase que se vende suelta muestra su precio y abre su propio panel de compra', async () => {
    const user = userEvent.setup();
    const start = vi.fn().mockResolvedValue({ ok: false, reason: 'unavailable' });
    open(
      { purchase: { start, stripeHosted: true } },
      '/cursos/materia-de-prueba/bloque-uno?tab=syllabus',
    );
    const panel = await screen.findByRole('tabpanel', { name: text.tabs.syllabus });
    expect(within(panel).getAllByText(text.singleLesson)).toHaveLength(1);
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    await user.click(within(panel).getByRole('button', { name: text.buyLesson }));
    const purchase = within(panel).getByRole('region', {
      name: t.lanes.commerce.purchase.regionLabel,
    });
    await user.click(
      within(purchase).getByRole('button', { name: t.lanes.commerce.purchase.submit }),
    );
    expect(start).toHaveBeenCalledWith('44444444-4444-4444-8444-444444444443', 'card');
    await user.click(within(panel).getByRole('button', { name: text.closeLesson }));
    expect(
      within(panel).queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('con acceso al curso no ofrece comprarlo, dice Ya es tuyo, abre las clases y lleva a la primera', async () => {
    open(
      { loadAccess: withAccess(accessEntry({ scope: 'block', blockId: IDS.block1 })) },
      '/cursos/materia-de-prueba/bloque-uno?tab=syllabus',
    );
    const sidebar = await screen.findByRole('complementary', { name: text.sidebar.regionLabel });
    expect(within(sidebar).getByText(t.lanes.content.store.owned)).toBeVisible();
    expect(within(sidebar).getByRole('link', { name: text.sidebar.goToCourse })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    // Ya es tuyo lleva también a Mis cursos
    expect(
      within(sidebar).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
    const panel = screen.getByRole('tabpanel', { name: text.tabs.syllabus });
    expect(within(panel).getByRole('link', { name: 'Clase dos' })).toBeVisible();
    expect(within(panel).queryByRole('button', { name: text.buyLesson })).toBeNull();
    expect(within(panel).queryByText(text.lockedLabel)).toBeNull();
    // Con la materia completa no se ofrece la alternativa
    expect(within(sidebar).queryByText(text.sidebar.alsoTitle)).toBeNull();
  });

  it('con la bandera de reseñas prendida muestra la calificación y la pestaña Reseñas', async () => {
    const reviews: PublicReviewsResult = {
      ok: true,
      reviews: { average: 4.5, count: 2, reviews: [] },
    };
    const user = userEvent.setup();
    open({
      reviewsEnabled: true,
      reviewLoaders: {
        loadReviews: () => Promise.resolve(reviews),
        loadMine: () => Promise.resolve({ ok: false, reason: 'unauthorized' }),
      },
    });
    expect(await screen.findByLabelText(text.ratingLabel(4.5, 2))).toBeVisible();
    await user.click(tab(text.tabs.reviews));
    expect(screen.getByText(text.reviewsNote('Materia de prueba'))).toBeVisible();
    expect(screen.getByTestId('where')).toHaveTextContent('tab=reviews');
  });

  it('sin sesión, la compra lleva a crear la cuenta o entrar y recuerda la ficha', async () => {
    useCloud.setState({ state: { status: 'signed-out' } });
    open();
    const sidebar = await screen.findByRole('complementary', { name: text.sidebar.regionLabel });
    expect(within(sidebar).getByText(text.sidebar.signInTitle)).toBeVisible();
    expect(within(sidebar).getByRole('link', { name: text.sidebar.signUp })).toHaveAttribute(
      'href',
      '/acceso/registro',
    );
    expect(within(sidebar).getByRole('link', { name: text.sidebar.signIn })).toHaveAttribute(
      'href',
      '/acceso/entrar',
    );
    expect(
      within(sidebar).queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
    // La barra de abajo del teléfono, con el precio y el mismo destino
    const bar = screen.getByRole('region', { name: text.mobileBar.label });
    expect(within(bar).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    expect(within(bar).getByRole('link', { name: text.mobileBar.signUp })).toBeVisible();
    // En la barra lateral el precio sale una sola vez
    expect(within(sidebar).getAllByText(t.billing.price(TEST_PRICES.block))).toHaveLength(1);
  });

  it('con sesión, la barra de abajo lleva al panel de compra', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const user = userEvent.setup();
    open();
    const bar = await screen.findByRole('region', { name: text.mobileBar.label });
    await user.click(within(bar).getByRole('button', { name: text.mobileBar.buy }));
    expect(scroll).toHaveBeenCalled();
  });

  it('suyo y sin clases publicadas, la barra de abajo lleva a Mis cursos', async () => {
    const [first, ...rest] = TWO_SUBJECTS.subjects;
    if (!first) throw new Error('falta la materia de prueba');
    const empty = {
      subjects: [
        {
          ...first,
          blocks: first.blocks.map((block) =>
            block.id === IDS.block1 ? { ...block, lessons: [] } : block,
          ),
        },
        ...rest,
      ],
    };
    open({
      loadCatalog: () => Promise.resolve({ ok: true as const, catalog: empty }),
      loadAccess: withAccess(accessEntry({ scope: 'block', blockId: IDS.block1 })),
    });
    const bar = await screen.findByRole('region', { name: text.mobileBar.label });
    expect(within(bar).queryByRole('link', { name: text.mobileBar.goToCourse })).toBeNull();
    expect(
      within(bar).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
  });

  it('un curso que no se vende dice que no está a la venta y no ofrece compra', async () => {
    open({}, '/cursos/materia-de-prueba/bloque-dos');
    await screen.findByRole('heading', { level: 1, name: 'Bloque dos' });
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
    expect(screen.queryByRole('region', { name: text.mobileBar.label })).toBeNull();
    expect(screen.getAllByText(t.lanes.catalog.card.notForSale).length).toBeGreaterThan(0);
    expect(screen.getByText(text.sidebar.notForSaleBody)).toBeVisible();
    // Sin precio no se listan las formas de pago ni lo que trae la compra, y nada invita a pagar o a crear cuenta
    expect(screen.queryByRole('list', { name: t.lanes.content.store.factsLabel })).toBeNull();
    expect(screen.queryByText(t.lanes.content.store.includesTitle)).toBeNull();
    expect(screen.queryByRole('link', { name: text.sidebar.signUp })).toBeNull();
    expect(screen.getByText(text.aboutTitle)).toBeVisible();
  });

  it('un curso desconocido muestra no encontrado con el enlace al catálogo', async () => {
    open({}, '/cursos/materia-de-prueba/no-existe');
    expect((await screen.findAllByText(text.notFoundTitle)).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: text.backToCatalog })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('muestra el error de carga con reintento', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, catalog: TWO_SUBJECTS });
    open({ loadCatalog: load });
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bloque uno' })).toBeVisible();
  });

  // Con el carrito prendido (bandera courseCart) el curso es la materia completa y esta dirección lleva a su ficha
  it('con el carrito prendido lleva a la ficha nueva del curso con la unidad desplegada, sin cargar nada', () => {
    const load = vi.fn(loadCatalog);
    open({ cartEnabled: true, loadCatalog: load });
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/cursos/materia-de-prueba?unidad=bloque-uno',
    );
    expect(load).not.toHaveBeenCalled();
  });

  it('con el carrito prendido no pierde lo que el enlace pidió, como abrir la unidad', () => {
    open(
      { cartEnabled: true },
      { pathname: '/cursos/materia-de-prueba/bloque-uno', state: OPEN_UNIT_STATE },
    );
    expect(asksOpenUnit(JSON.parse(screen.getByTestId('estado').textContent))).toBe(true);
  });

  it('con el carrito prendido conserva la pestaña de Instructor o de Reseñas y suelta las que ya no existen', () => {
    open({ cartEnabled: true }, '/cursos/materia-de-prueba/bloque-uno?tab=reviews');
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/cursos/materia-de-prueba?unidad=bloque-uno&tab=reviews',
    );
    cleanup();
    open({ cartEnabled: true }, '/cursos/materia-de-prueba/bloque-uno?tab=syllabus');
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/cursos/materia-de-prueba?unidad=bloque-uno',
    );
    expect(screen.getByTestId('where')).not.toHaveTextContent('tab=');
  });
});
