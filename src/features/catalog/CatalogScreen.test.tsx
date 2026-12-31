// @vitest-environment jsdom
// Catálogo público de cursos, con cargadores inyectados y sin red
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { FLAGS_KEY } from '@/config/featureFlags';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { accessEntry, IDS, NOW, TEST_PRICES } from '@/features/store/testFixtures';
import { t } from '@/i18n/es-MX';
import { CatalogScreen } from './CatalogScreen';
import { CourseCover } from './CourseCover';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { OTHER, OTHER_PRICES, TWO_SUBJECTS } from './testCatalog';

afterEach(() => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
});

const text = t.lanes.catalog.catalog;
const ok =
  (catalog: StoreCatalog = TWO_SUBJECTS) =>
  () =>
    Promise.resolve({ ok: true as const, catalog });
const noAccess = (): Promise<MyAccessResult> => Promise.resolve({ ok: true, access: [] });
const withAccess =
  (...rows: ReturnType<typeof accessEntry>[]) =>
  () =>
    Promise.resolve({ ok: true as const, access: rows });
const now = () => NOW;

function Where() {
  const location = useLocation();
  return <span data-testid="where">{`${location.pathname}${location.search}`}</span>;
}

function open(props: Partial<Parameters<typeof CatalogScreen>[0]> = {}, entry = '/cursos') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <CatalogScreen loadCatalog={ok()} loadAccess={noAccess} now={now} {...props} />
      <Where />
    </MemoryRouter>,
  );
}

const titles = () =>
  within(screen.getByRole('list', { name: text.regionLabel }))
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);

describe('Catálogo de cursos', () => {
  it('muestra esqueletos al cargar y luego las tarjetas con su precio, sus clases y su enlace', async () => {
    open();
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible();
    await screen.findByRole('list', { name: text.regionLabel });
    expect(titles()).toEqual(['Bloque uno', 'Bloque dos', 'Alfa del corazón']);
    const link = screen.getByRole('link', { name: 'Bloque uno' });
    expect(link).toHaveAttribute('href', '/cursos/materia-de-prueba/bloque-uno');
    const card = link.closest('article') as HTMLElement;
    expect(within(card).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    expect(within(card).getByText('3 clases')).toBeVisible();
    expect(within(card).getByText('Materia de prueba')).toBeVisible();
    // El curso que no se vende lo dice
    const free = screen.getByRole('link', { name: 'Bloque dos' }).closest('article') as HTMLElement;
    expect(free).toHaveTextContent(t.lanes.catalog.card.notForSale);
  });

  it('los chips de materias se desplazan en su propio contenedor y no ensanchan la página', async () => {
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    const nav = screen.getByRole('navigation', { name: text.subjectsLabel });
    const chips = nav.querySelector('[data-subject-chips]');
    expect(chips?.className).toContain('overflow-x-auto');
    expect(chips?.className).toContain('min-w-0');
    expect(chips?.className).toContain('[scrollbar-width:none]');
    expect(nav.className).toContain('min-w-0');
    const layout = document.querySelector('[data-catalog-layout]');
    expect(layout?.className).toContain('min-w-0');
    expect(layout?.className).toContain('grid-cols-1');
  });

  it('la barra de herramientas va en una fila con buscador, conteo y orden con su etiqueta accesible', async () => {
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    const search = screen.getByRole('searchbox', { name: text.searchLabel });
    const sort = screen.getByRole('combobox', { name: text.sortLabel });
    const layout = document.querySelector('[data-catalog-layout]') as HTMLElement;
    const count = within(layout).getByRole('status');
    expect(count).toHaveTextContent(text.resultCount(3));
    // Orden en el documento: buscador, chips, conteo con orden, resultados
    const order = [
      search,
      screen.getByRole('navigation', { name: text.subjectsLabel }),
      count,
      sort,
    ];
    for (let i = 1; i < order.length; i += 1) {
      const previous = order[i - 1] as HTMLElement;
      const next = order[i] as HTMLElement;
      expect(
        previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('la portada de la tarjeta es contenida, con patrón SVG, y con imagen usa carga perezosa', async () => {
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    const cover = document.querySelector('[data-course-cover]');
    expect(cover?.className).toContain('max-h-44');
    expect(cover?.querySelector('svg pattern')).not.toBeNull();
    expect(cover?.innerHTML).not.toMatch(/gradient/i);
    cleanup();
    render(<CourseCover subjectTitle="Materia" tone="mi" imageUrl="/portada.png" />);
    const image = document.querySelector('[data-course-cover] img');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image?.className).toContain('object-cover');
  });

  it('filtra por materia con la columna, con conteos, y lo deja en la dirección', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    const nav = screen.getByRole('navigation', { name: text.subjectsLabel });
    expect(within(nav).getByRole('button', { name: /Todas las materias/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(nav).getByRole('button', { name: /Anatomía de prueba/ }));
    expect(titles()).toEqual(['Alfa del corazón']);
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos?materia=otra-materia');
    expect(screen.getByRole('status')).toHaveTextContent('1 curso');
    await user.click(within(nav).getByRole('button', { name: /Todas las materias/ }));
    expect(titles()).toHaveLength(3);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
  });

  it('?materia= elige la materia al abrir, y una desconocida avisa y muestra todo', async () => {
    open({}, '/cursos?materia=otra-materia');
    await screen.findByRole('list', { name: text.regionLabel });
    expect(titles()).toEqual(['Alfa del corazón']);
    cleanup();
    open({}, '/cursos?materia=no-existe');
    await screen.findByRole('list', { name: text.regionLabel });
    expect(screen.getByText(new RegExp(text.unknownSubjectTitle))).toBeVisible();
    expect(titles()).toHaveLength(3);
  });

  it('ordena por precio de menor a mayor con lo que no se vende al final, y por nombre', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    const select = screen.getByLabelText(text.sortLabel);
    await user.selectOptions(select, 'priceAsc');
    // Prueba, Alfa 1005 y Bloque uno 3002. Bloque dos no tiene precio
    expect(OTHER_PRICES.block).toBeLessThan(TEST_PRICES.block);
    expect(titles()).toEqual(['Alfa del corazón', 'Bloque uno', 'Bloque dos']);
    expect(screen.getByTestId('where')).toHaveTextContent('orden=priceAsc');
    await user.selectOptions(select, 'name');
    expect(titles()).toEqual(['Alfa del corazón', 'Bloque dos', 'Bloque uno']);
    await user.selectOptions(select, 'recommended');
    expect(titles()).toEqual(['Bloque uno', 'Bloque dos', 'Alfa del corazón']);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/cursos$/);
  });

  it('busca sin importar acentos ni mayúsculas, y avisa cuando nada coincide', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    await user.type(screen.getByRole('searchbox', { name: text.searchLabel }), 'CORAZON');
    expect(titles()).toEqual(['Alfa del corazón']);
    await user.clear(screen.getByRole('searchbox', { name: text.searchLabel }));
    await user.type(screen.getByRole('searchbox', { name: text.searchLabel }), 'zzz');
    expect(screen.getByText(text.noResultsTitle)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.clearFilters }));
    expect(titles()).toHaveLength(3);
  });

  it('con acceso al curso muestra Ya es tuyo, y con la materia cubre todos sus cursos', async () => {
    open({
      loadAccess: withAccess(
        accessEntry({ scope: 'block', blockId: IDS.block1, subjectId: IDS.subject }),
      ),
    });
    await screen.findByRole('list', { name: text.regionLabel });
    const owned = screen
      .getByRole('link', { name: 'Bloque uno' })
      .closest('article') as HTMLElement;
    expect(within(owned).getByText(t.lanes.catalog.card.owned)).toBeVisible();
    // Lo que ya es suyo lleva a Mis cursos, donde se abre
    expect(
      within(owned).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
    const other = screen
      .getByRole('link', { name: 'Alfa del corazón' })
      .closest('article') as HTMLElement;
    expect(within(other).queryByText(t.lanes.catalog.card.owned)).toBeNull();
    expect(
      within(other).queryByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toBeNull();
    cleanup();
    open({ loadAccess: withAccess(accessEntry()) });
    await screen.findByRole('list', { name: text.regionLabel });
    expect(screen.getAllByText(t.lanes.catalog.card.owned)).toHaveLength(2);
  });

  it('un acceso vencido ya no cuenta, y si falla el acceso se ve igual con precios', async () => {
    open({
      loadAccess: withAccess(
        accessEntry({ scope: 'block', blockId: IDS.block1, endsAt: '2027-01-10T00:00:00Z' }),
      ),
    });
    await screen.findByRole('list', { name: text.regionLabel });
    expect(screen.queryByText(t.lanes.catalog.card.owned)).toBeNull();
    cleanup();
    open({ loadAccess: () => Promise.resolve({ ok: false, reason: 'unauthorized' }) });
    expect(await screen.findByText(t.billing.price(OTHER_PRICES.block))).toBeVisible();
  });

  it('con una materia elegida, la franja de Materia completa tiene su precio y abre la compra', async () => {
    const user = userEvent.setup();
    const start = vi.fn().mockResolvedValue({ ok: false, reason: 'unavailable' });
    open({ purchase: { start, stripeHosted: true } }, '/cursos?materia=otra-materia');
    const strip = await screen.findByRole('region', {
      name: text.wholeSubject.regionLabel('Anatomía de prueba'),
    });
    expect(within(strip).getByText(t.billing.price(OTHER_PRICES.subject))).toBeVisible();
    await user.click(within(strip).getByRole('button', { name: text.wholeSubject.buy }));
    const panel = within(strip).getByRole('region', {
      name: t.lanes.commerce.purchase.regionLabel,
    });
    await user.click(within(panel).getByRole('button', { name: t.lanes.commerce.purchase.submit }));
    expect(start).toHaveBeenCalledWith(expect.any(String), 'card');
    // Sin materia elegida no hay franja
    cleanup();
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    expect(screen.queryByRole('button', { name: text.wholeSubject.buy })).toBeNull();
  });

  it('sin sesión, la franja ofrece crear la cuenta en lugar del panel de pago', async () => {
    const user = userEvent.setup();
    useCloud.setState({ state: { status: 'signed-out' } });
    open({}, '/cursos?materia=otra-materia');
    await user.click(await screen.findByRole('button', { name: text.wholeSubject.buy }));
    expect(
      screen.getByRole('link', { name: t.lanes.catalog.detail.sidebar.signUp }),
    ).toHaveAttribute('href', '/acceso/registro');
  });

  it('una materia que ya es tuya dice Ya es tuya y no ofrece comprarla', async () => {
    open(
      { loadAccess: withAccess(accessEntry({ subjectId: OTHER.subject })) },
      '/cursos?materia=otra-materia',
    );
    const strip = await screen.findByRole('region', {
      name: text.wholeSubject.regionLabel('Anatomía de prueba'),
    });
    expect(within(strip).getByText(text.wholeSubject.owned)).toBeVisible();
    expect(
      within(strip).getByRole('link', { name: t.lanes.content.store.goToMyCourses }),
    ).toHaveAttribute('href', '/mis-cursos');
    expect(within(strip).queryByRole('button')).toBeNull();
  });

  it('vacío avisa que pronto habrá cursos', async () => {
    open({ loadCatalog: ok({ subjects: [] }) });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
  });

  it('error anuncia el fallo y reintenta', async () => {
    const loadCatalog = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, catalog: TWO_SUBJECTS });
    open({ loadCatalog });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.errorTitle);
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByRole('list', { name: text.regionLabel })).toBeVisible();
    expect(loadCatalog).toHaveBeenCalledTimes(2);
  });
});

describe('Catálogo de cursos, desvío al catálogo nuevo con el carrito', () => {
  const next = {
    loadUpcoming: () => Promise.resolve([]),
    loadQuizScopes: () => Promise.resolve(null),
    detail: {
      instructorEnabled: false,
      reviewsEnabled: false,
      alumniEnabled: false,
      supportEnabled: false,
    },
  };

  it('con el carrito prendido muestra la tienda nueva, la lista de cursos y la ficha del primero', async () => {
    open({ cartEnabled: true, next });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Materia de prueba' }),
    ).toBeVisible();
    const nav = screen.getByRole('navigation', { name: courseCatalogLaneText.treeTitle });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.querySelector('[data-tree-title]')?.textContent),
    ).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    expect(screen.queryByRole('navigation', { name: text.subjectsLabel })).toBeNull();
    // El precio va junto a cada botón de agregar
    expect(document.querySelector('[data-course-catalog]')).toHaveTextContent(
      t.billing.price(TEST_PRICES.subject),
    );
  });

  it('en producción y sin copia de banderas, como un buscador o quien llega por primera vez, sale la tienda nueva', async () => {
    vi.stubEnv('VITE_APP_ENV', 'production');
    localStorage.removeItem(FLAGS_KEY);
    try {
      open({ next });
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Materia de prueba' }),
      ).toBeVisible();
      expect(document.querySelector('[data-course-catalog]')).not.toBeNull();
      expect(screen.queryByRole('navigation', { name: text.subjectsLabel })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('con el carrito apagado queda el catálogo de siempre', async () => {
    open({ cartEnabled: false });
    await screen.findByRole('list', { name: text.regionLabel });
    expect(titles()).toEqual(['Bloque uno', 'Bloque dos', 'Alfa del corazón']);
    expect(screen.getByRole('navigation', { name: text.subjectsLabel })).toBeVisible();
    expect(document.querySelector('[data-course-catalog]')).toBeNull();
    // Sin inyectar nada manda la bandera, que en desarrollo nace apagada
    cleanup();
    open();
    await screen.findByRole('list', { name: text.regionLabel });
    expect(document.querySelector('[data-course-catalog]')).toBeNull();
  });
});
