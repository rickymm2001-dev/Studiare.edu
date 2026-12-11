// @vitest-environment jsdom
// Portada pública de pregrado (replanteo). Sin ENARM, sin precios escritos en el código, con el catálogo real en sus
// cuatro estados, las tres herramientas, los planes solo con su bandera y los botones que llevan al catálogo y a las
// pantallas de acceso. Los precios que aparecen son valores de prueba que entran por los datos
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoreBlock, StoreCatalog } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { TWO_SUBJECTS } from '../catalog/testCatalog';
import { CATALOG, TEST_PRICES } from '../store/testFixtures';
import { LANDING_INSTRUCTORS } from './instructors';
import { LandingScreen } from './LandingScreen';
import { PregradoLanding, type PregradoLandingProps } from './PregradoLanding';
import { pickFeaturedCourses } from './landingData';

afterEach(cleanup);

const text = landingLaneText.pregrado;
const PRICE_PATTERN = /\$\s?\d|\d\s?(MXN|pesos)/i;

const renderLanding = (props: PregradoLandingProps = {}) =>
  render(
    <MemoryRouter>
      <PregradoLanding
        loadCatalog={() => Promise.resolve(TWO_SUBJECTS)}
        loadPlans={() => Promise.resolve([])}
        plansEnabled={() => false}
        {...props}
      />
    </MemoryRouter>,
  );

/** Un catálogo con más bloques de los que caben en la portada, uno de ellos sin venderse y primero en el orden */
function bigCatalog(blocks: number): StoreCatalog {
  const [subject] = CATALOG.subjects;
  const [template] = subject?.blocks ?? [];
  if (!subject || !template) throw new Error('fixture sin materias');
  const many: StoreBlock[] = Array.from({ length: blocks }, (_, n) => ({
    ...template,
    id: `22222222-2222-4222-8222-2222222223${String(n).padStart(2, '0')}`,
    slug: `curso-${String(n)}`,
    title: `Curso ${String(n)}`,
    offer: n === 0 ? null : template.offer,
  }));
  return { subjects: [{ ...subject, blocks: many }] };
}

describe('portada pública de pregrado, texto y reglas', () => {
  it('con la audiencia de hoy pinta la portada de pregrado, con un solo h1', () => {
    render(
      <MemoryRouter>
        <LandingScreen />
      </MemoryRouter>,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(text.title);
  });

  it('el titular nombra las tres herramientas', () => {
    expect(text.title).toMatch(/repaso espaciado/i);
    expect(text.title).toMatch(/notas/i);
    expect(text.title).toMatch(/simuladores/i);
  });

  it('no habla del ENARM, de residencia ni de especialidad, con catálogo y con planes', async () => {
    const { container } = renderLanding({ plansEnabled: () => true });
    await screen.findByRole('list', { name: text.catalog.regionLabel });
    expect(container.textContent).not.toMatch(/enarm|residen|especialidad/i);
  });

  it('el código de la portada y sus textos no traen ningún precio escrito', () => {
    const files = [
      'PregradoLanding.tsx',
      'LandingNav.tsx',
      'LandingCatalog.tsx',
      'LandingPlans.tsx',
      'ToolsSection.tsx',
      'ClassComposition.tsx',
      'landingData.ts',
      '../../i18n/lanes/landing.ts',
    ];
    for (const file of files) {
      const source = readFileSync(resolve(__dirname, file), 'utf8');
      expect(PRICE_PATTERN.test(source), file).toBe(false);
    }
  });

  it('sin datos (no hay servidor) la página no muestra ningún precio', async () => {
    const { container } = renderLanding({
      loadCatalog: () => Promise.reject(new Error('sin red')),
    });
    await screen.findByRole('alert');
    expect(container.textContent).not.toMatch(PRICE_PATTERN);
  });

  it('los precios que se ven son los que traen los datos', async () => {
    renderLanding();
    await screen.findByRole('list', { name: text.catalog.regionLabel });
    expect(screen.getAllByText(t.billing.price(TEST_PRICES.block)).length).toBeGreaterThan(0);
  });

  it('sin promesas de lo que no existe, como testimonios o recompensas, y sin planes no habla de asesorías', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/asesor|crédito|recompensa|testimoni/i);
  });

  it('donde la bandera está prendida dice quién da clase, con una tarjeta por instructor', () => {
    renderLanding();
    // En desarrollo y en las vistas previas landingInstructors nace prendida. En producción, apagada
    const section = screen.getByRole('region', { name: text.instructors.title });
    expect(within(section).getAllByRole('listitem')).toHaveLength(LANDING_INSTRUCTORS.length);
    for (const instructor of LANDING_INSTRUCTORS) {
      expect(
        within(section).getByRole('heading', { level: 3, name: instructor.name }),
      ).toBeVisible();
    }
  });

  it('las preguntas frecuentes no prometen calificaciones', () => {
    renderLanding();
    const grade = text.faq.find(([question]) => question.includes('calificación'));
    expect(grade?.[1]).toMatch(/^No\./);
    expect(screen.getByText(grade?.[0] ?? '')).toBeVisible();
  });
});

describe('portada pública de pregrado, barra y héroe', () => {
  it('la barra lleva a Cursos, Cómo funciona y Preguntas, y a la derecha Entrar y Crear cuenta', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(within(nav).getByRole('link', { name: text.nav.catalog })).toHaveAttribute(
      'href',
      '/cursos',
    );
    for (const id of ['metodo', 'preguntas']) {
      expect(nav.querySelector(`a[href="#${id}"]`)).not.toBeNull();
      expect(document.getElementById(id)).not.toBeNull();
    }
    expect(document.getElementById('inicio')).not.toBeNull();
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('link', { name: text.nav.login })).toHaveAttribute(
      'href',
      accessLaneText.paths.signIn,
    );
    expect(within(bar).getByRole('link', { name: text.nav.signUp })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('el botón principal lleva al catálogo y el secundario a crear la cuenta', () => {
    renderLanding();
    for (const link of screen.getAllByRole('link', { name: text.catalogCta })) {
      expect(link).toHaveAttribute('href', '/cursos');
    }
    for (const link of screen.getAllByRole('link', { name: text.cta })) {
      expect(link).toHaveAttribute('href', accessLaneText.paths.signUp);
    }
  });

  it('la composición del héroe va marcada como ilustración', () => {
    renderLanding();
    const hero = document.getElementById('inicio');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByText(text.classArt.note)).toBeVisible();
    expect(
      within(hero as HTMLElement).getByRole('figure', { name: text.classArt.label }),
    ).toBeVisible();
  });

  it('enlaza la política de devoluciones', () => {
    renderLanding();
    for (const link of screen.getAllByRole('link', { name: text.refundsLink })) {
      expect(link).toHaveAttribute('href', '/devoluciones');
    }
  });
});

describe('portada pública de pregrado, catálogo con precios', () => {
  it('muestra tarjetas de curso reales con su precio, chips de materia y el botón de ver todos', async () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(section.querySelector('[data-catalog-slot]')).not.toBeNull();
    const list = await within(section).findByRole('list', { name: text.catalog.regionLabel });
    expect(within(list).getAllByRole('article')).toHaveLength(3);
    expect(within(list).getByText('Bloque uno')).toBeVisible();
    const chips = within(section).getByRole('list', { name: text.catalog.chipsLabel });
    expect(within(chips).getByRole('link', { name: 'Materia de prueba' })).toHaveAttribute(
      'href',
      '/cursos?materia=materia-de-prueba',
    );
    expect(within(chips).getByRole('link', { name: 'Anatomía de prueba' })).toHaveAttribute(
      'href',
      '/cursos?materia=otra-materia',
    );
    expect(within(section).getByRole('link', { name: text.catalog.all })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('muestra como máximo seis tarjetas y pone primero lo que se vende', async () => {
    const catalog = bigCatalog(9);
    expect(pickFeaturedCourses(catalog).map((course) => course.block.title)).toEqual([
      'Curso 1',
      'Curso 2',
      'Curso 3',
      'Curso 4',
      'Curso 5',
      'Curso 6',
    ]);
    renderLanding({ loadCatalog: () => Promise.resolve(catalog) });
    const list = await screen.findByRole('list', { name: text.catalog.regionLabel });
    expect(within(list).getAllByRole('article')).toHaveLength(6);
  });

  it('mientras carga muestra esqueletos y lo avisa', () => {
    renderLanding({ loadCatalog: () => new Promise(() => undefined) });
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(within(section).getByText(text.catalog.loading)).toBeInTheDocument();
    expect(within(section).queryByRole('article')).toBeNull();
  });

  it('sin cursos publicados dice Próximamente y ofrece crear la cuenta', async () => {
    renderLanding({ loadCatalog: () => Promise.resolve({ subjects: [] }) });
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(await within(section).findByText(text.catalog.placeholderBadge)).toBeVisible();
    expect(within(section).getByText(text.catalog.placeholderTitle)).toBeVisible();
    expect(within(section).getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
    expect(section.querySelector('[data-catalog-slot]')).not.toBeNull();
  });

  it('con un fallo explica qué pasó, no rompe el resto de la página y deja volver a intentar', async () => {
    const load = vi
      .fn<() => Promise<StoreCatalog>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue(TWO_SUBJECTS);
    renderLanding({ loadCatalog: load });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.catalog.errorTitle);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(text.title);
    expect(screen.getByRole('region', { name: text.methodTitle })).toBeVisible();
    fireEvent.click(within(alert).getByRole('button', { name: text.catalog.retry }));
    expect(await screen.findByRole('list', { name: text.catalog.regionLabel })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('portada pública de pregrado, herramientas y cómo funciona', () => {
  it('presenta las tres herramientas, cada una con su maqueta marcada como ilustración', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.toolsTitle });
    for (const tool of [text.tools.spaced, text.tools.notes, text.tools.simulators]) {
      const article = within(section).getByRole('article', { name: tool.title });
      expect(within(article).getByText(tool.lead)).toBeVisible();
      expect(within(article).getByRole('figure', { name: tool.mock.label })).toBeVisible();
      expect(within(article).getByText(text.mockNote)).toBeVisible();
    }
  });

  it('el simulador con IA de Max va marcado como próximamente y sin prometer calificaciones', () => {
    renderLanding();
    const article = screen.getByRole('article', { name: text.tools.simulators.title });
    const ai = within(article).getByText(text.tools.simulators.ai);
    expect(within(ai).getByText(text.soonBadge)).toBeVisible();
    expect(article.textContent).not.toMatch(/calificaci|aprobar|garant/i);
  });

  it('explica la clase en cuatro pasos', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.methodTitle });
    expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(within(section).getByText(text.method[1][0])).toBeVisible();
  });

  it('no trae sección de instructores todavía', () => {
    renderLanding();
    expect(screen.queryByRole('heading', { name: /instructor/i })).toBeNull();
  });
});

describe('portada pública de pregrado, Quiénes somos', () => {
  const person = {
    slug: 'persona-de-prueba',
    displayName: 'Persona de prueba',
    tagline: 'Línea de prueba',
    photoPath: null,
    photoUrl: null,
  };
  const teamLinks = () => screen.queryAllByRole('link', { name: text.nav.team });

  it('con perfiles publicados pinta la sección y su enlace en la barra y en el pie', async () => {
    renderLanding({
      instructorsEnabled: () => true,
      loadInstructors: () => Promise.resolve({ ok: true, instructors: [person] }),
    });
    const section = await screen.findByRole('region', { name: text.nav.team });
    expect(within(section).getByText('Persona de prueba')).toBeVisible();
    await waitFor(() => {
      expect(teamLinks()).toHaveLength(2);
    });
    for (const link of teamLinks()) {
      expect(link).toHaveAttribute('href', `#${section.id}`);
    }
    // Entre Cómo funciona y Preguntas, en el orden en que salen las secciones
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([text.nav.catalog, text.nav.method, text.nav.team, text.nav.faq]);
  });

  it('con cero perfiles o con un fallo no deja sección ni enlace', async () => {
    const none = vi.fn(() => Promise.resolve({ ok: true as const, instructors: [] }));
    const empty = renderLanding({ instructorsEnabled: () => true, loadInstructors: none });
    await waitFor(() => {
      expect(none).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: text.nav.team })).toBeNull();
    expect(teamLinks()).toHaveLength(0);
    empty.unmount();
    const broken = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'failed' as const }));
    renderLanding({ instructorsEnabled: () => true, loadInstructors: broken });
    await waitFor(() => {
      expect(broken).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: text.nav.team })).toBeNull();
    expect(teamLinks()).toHaveLength(0);
  });

  it('con la bandera apagada no pide los perfiles ni deja enlace', async () => {
    const loadInstructors = vi.fn(() =>
      Promise.resolve({ ok: true as const, instructors: [person] }),
    );
    renderLanding({ instructorsEnabled: () => false, loadInstructors });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadInstructors).not.toHaveBeenCalled();
    expect(teamLinks()).toHaveLength(0);
  });
});

describe('portada pública de pregrado, planes', () => {
  const offers: PlanOffer[] = [
    {
      productId: '66666666-6666-4666-8666-666666666661',
      plan: 'plus',
      prices: { month: 1111, year: 2222 },
    },
    {
      productId: '66666666-6666-4666-8666-666666666662',
      plan: 'pro',
      prices: { month: 3333 },
    },
  ];

  it('con la bandera apagada no pinta la sección ni el enlace de la barra', () => {
    renderLanding();
    expect(document.getElementById('planes')).toBeNull();
    expect(screen.queryAllByRole('link', { name: text.nav.plans })).toHaveLength(0);
  });

  it('por omisión lee la bandera coursePlans, que hoy está apagada', () => {
    render(
      <MemoryRouter>
        <PregradoLanding
          loadCatalog={() => Promise.resolve(TWO_SUBJECTS)}
          loadPlans={() => Promise.resolve(offers)}
        />
      </MemoryRouter>,
    );
    expect(document.getElementById('planes')).toBeNull();
  });

  it('con la bandera prendida muestra Pro, Max y Ultra con lo que abre cada uno y el precio de los datos', async () => {
    renderLanding({ plansEnabled: () => true, loadPlans: () => Promise.resolve(offers) });
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(within(nav).getByRole('link', { name: text.nav.plans })).toHaveAttribute(
      'href',
      '#planes',
    );
    const section = screen.getByRole('region', { name: text.plans.title });
    const pro = within(section).getByRole('article', { name: 'Pro' });
    const max = within(section).getByRole('article', { name: 'Max' });
    const ultra = within(section).getByRole('article', { name: 'Ultra' });
    for (const [article, tier] of [
      [pro, text.plans.tiers.pro],
      [max, text.plans.tiers.max],
      [ultra, text.plans.tiers.ultra],
    ] as const) {
      expect(within(article).getByText(tier.summary)).toBeVisible();
      for (const item of tier.items) expect(within(article).getByText(item)).toBeVisible();
    }
    // Pro es el plan plus de la base y Ultra el pro. Max todavía no llega en los datos
    expect(await within(pro).findByText(text.plans.perMonth(t.billing.price(1111)))).toBeVisible();
    expect(within(pro).getByText(text.plans.perYear(t.billing.price(2222)))).toBeVisible();
    expect(within(ultra).getByText(text.plans.perMonth(t.billing.price(3333)))).toBeVisible();
    expect(within(max).getByText(text.plans.pricePending)).toBeVisible();
  });

  it('con un fallo en los precios conserva las columnas y avisa', async () => {
    renderLanding({
      plansEnabled: () => true,
      loadPlans: () => Promise.reject(new Error('sin red')),
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.plans.errorBody);
    expect(screen.getByRole('article', { name: 'Ultra' })).toBeVisible();
  });
});
