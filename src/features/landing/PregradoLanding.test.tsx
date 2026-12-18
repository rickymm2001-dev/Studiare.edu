// @vitest-environment jsdom
// Portada pública de pregrado (replanteo). Sin ENARM, sin precios escritos en el código, con el catálogo real en sus
// cuatro estados, las tres herramientas, los planes solo con su bandera y los botones que llevan al catálogo y a las
// pantallas de acceso. Los precios que aparecen son valores de prueba que entran por los datos
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { TWO_SUBJECTS } from '../catalog/testCatalog';
import { CATALOG, TEST_PRICES } from '../store/testFixtures';
import { LandingScreen } from './LandingScreen';
import { PregradoLanding, type PregradoLandingProps } from './PregradoLanding';
import {
  FEATURED_SUBJECT_SLUGS,
  lowestPrice,
  pickFeaturedSubjects,
  subjectPrices,
} from './landingData';

afterEach(cleanup);

const text = landingLaneText.pregrado;
const PRICE_PATTERN = /\$\s?\d|\d\s?(MXN|pesos)/i;

const TOOLS_TITLE = text.toolsTitle.join(' ');

/** Un curso próximo de prueba, con el descuento que fijaría el servidor */
const UPCOMING: UpcomingCourse = {
  slug: 'curso-proximo',
  title: 'Curso próximo de prueba',
  blurb: '',
  discountPct: 37,
  discountDays: 30,
  terms: '',
};

const renderLanding = (props: PregradoLandingProps = {}) =>
  render(
    <MemoryRouter>
      <PregradoLanding
        loadCatalog={() => Promise.resolve(TWO_SUBJECTS)}
        loadPlans={() => Promise.resolve([])}
        plansEnabled={() => false}
        referralEnabled={() => false}
        loadUpcoming={() => Promise.resolve([])}
        {...props}
      />
    </MemoryRouter>,
  );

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
    expect(text.title).toMatch(/repetición espaciada/i);
    expect(text.title).toMatch(/apuntes/i);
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
      'ReferralSection.tsx',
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
    expect(screen.getAllByText(t.billing.price(TEST_PRICES.subject)).length).toBeGreaterThan(0);
  });

  it('sin promesas de lo que no existe, como testimonios o recompensas, y sin planes no habla de asesorías', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/asesor|crédito|recompensa|testimoni/i);
  });

  it('invita y gana créditos solo sale con su bandera, con sus tres pasos, sus condiciones y el ejemplo marcado', () => {
    renderLanding();
    expect(screen.queryByRole('heading', { name: text.referral.title })).toBeNull();
    cleanup();
    renderLanding({ referralEnabled: () => true });
    const section = screen.getByRole('region', { name: text.referral.title });
    for (const [title] of text.referral.steps) {
      expect(within(section).getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
    expect(within(section).getByText(text.referral.rules)).toBeVisible();
    expect(within(section).getByText(text.referral.mock.note)).toBeVisible();
    expect(within(section).getByRole('link', { name: text.referral.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('en producción la sección de créditos está prendida desde que Ricardo abrió los créditos (17 dic 2026)', () => {
    const on = { stored: null, audience: 'pregrado' } as const;
    expect(isFeatureEnabled('referralRewards', { ...on, appEnv: 'production' })).toBe(true);
    expect(isFeatureEnabled('referralRewards', { ...on, appEnv: 'demo' })).toBe(true);
  });

  it('las preguntas frecuentes no prometen calificaciones', () => {
    renderLanding();
    const grade = text.faq.find(([question]) => question.includes('calificación'));
    expect(grade?.[1]).toMatch(/^No\./);
    expect(screen.getByText(grade?.[0] ?? '')).toBeVisible();
  });
});

describe('portada pública de pregrado, barra y héroe', () => {
  it('la barra lleva a Cursos, Nuestro método y Preguntas, y a la derecha Entrar y Crear cuenta', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(within(nav).getByRole('link', { name: text.nav.method })).toHaveAttribute(
      'href',
      '#metodo',
    );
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

  it('Blog sale en la barra solo con su bandera', () => {
    renderLanding({ blogEnabled: () => false });
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(within(nav).queryByRole('link', { name: text.nav.blog })).toBeNull();
    cleanup();
    renderLanding({ blogEnabled: () => true });
    expect(
      within(screen.getByRole('navigation', { name: text.nav.label })).getByRole('link', {
        name: text.nav.blog,
      }),
    ).toHaveAttribute('href', '/blog');
  });

  it('Quiénes somos ya no sale en la barra ni como sección (lámina 14 tachada)', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    expect(within(nav).queryByRole('link', { name: text.nav.about })).toBeNull();
    expect(document.getElementById('instructores')).toBeNull();
    expect(screen.queryByRole('heading', { name: text.instructors.title })).toBeNull();
  });

  it('la pantalla de la clase va después de las herramientas y antes de los cuatro pasos', () => {
    renderLanding();
    const view = screen.getByRole('region', { name: text.screens.title });
    const tools = document.getElementById('herramientas');
    const method = document.getElementById('metodo') as HTMLElement;
    expect(view.compareDocumentPosition(method) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (tools) {
      expect(tools.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('el héroe ya no lleva antetítulo y deja tres datos', () => {
    renderLanding();
    const hero = document.getElementById('inicio') as HTMLElement;
    expect(text.facts).toHaveLength(3);
    for (const fact of text.facts) expect(within(hero).getByText(fact)).toBeVisible();
    expect(hero.querySelector('.lm-hero__eyebrow')).toBeNull();
  });

  it('la franja de materias marca la que todavía no abre', () => {
    renderLanding();
    const band = screen.getByRole('region', { name: text.subjectsLabel });
    expect(within(band).getAllByRole('listitem')).toHaveLength(text.subjects.length);
    expect(within(band).getAllByText(text.subjectSoon)).toHaveLength(1);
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

  it('el pie lleva a la Ayuda, que se lee sin cuenta', () => {
    renderLanding();
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Ayuda' })).toHaveAttribute('href', '/ayuda');
  });
});

describe('portada pública de pregrado, catálogo con precios', () => {
  it('muestra tres tarjetas por materia, dos reales con su precio por clase y por curso completo y la próxima', async () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(section.querySelector('[data-catalog-slot]')).not.toBeNull();
    const list = await within(section).findByRole('list', { name: text.catalog.regionLabel });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(3);
    const first = cards[0] as HTMLElement;
    expect(within(first).getByRole('link', { name: 'Materia de prueba' })).toHaveAttribute(
      'href',
      '/cursos?materia=materia-de-prueba',
    );
    expect(within(first).getByText(text.catalog.fullCourse)).toBeVisible();
    expect(within(first).getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    expect(within(first).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    const last = cards[2] as HTMLElement;
    expect(within(last).getByText(text.catalog.soonSubject)).toBeVisible();
    expect(within(last).getByText(text.catalog.soon)).toBeVisible();
    expect(within(last).queryByRole('link')).toBeNull();
    expect(last.textContent).not.toMatch(/descuento/i);
    expect(within(section).getByRole('link', { name: text.catalog.all })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(within(section).getByRole('link', { name: text.catalog.more })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('el menor precio de una lista de ofertas avisa si no todas cuestan igual', () => {
    const offer = (priceMxn: number) => ({ productId: 'p', priceMxn, accessMonths: 12 });
    expect(lowestPrice([offer(1003), offer(1003), null])).toEqual({ priceMxn: 1003, from: false });
    expect(lowestPrice([offer(1500), offer(1003)])).toEqual({ priceMxn: 1003, from: true });
    expect(lowestPrice([null, null])).toBeNull();
  });

  it('una materia que solo vende bloques lo dice, y una que no vende nada también', async () => {
    const [subject] = CATALOG.subjects;
    if (!subject) throw new Error('fixture sin materias');
    const blocks = subject.blocks.map((block) => ({
      ...block,
      lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
    }));
    const onlyBlocks: StoreSubject = { ...subject, offer: null, blocks };
    expect(subjectPrices(onlyBlocks)).toMatchObject({ lesson: null, full: null, any: true });
    const nothing: StoreSubject = {
      ...onlyBlocks,
      id: `${subject.id.slice(0, -2)}99`,
      slug: 'sin-venta',
      title: 'Materia sin venta',
      blocks: blocks.map((block) => ({ ...block, offer: null })),
    };
    expect(subjectPrices(nothing).any).toBe(false);
    renderLanding({ loadCatalog: () => Promise.resolve({ subjects: [onlyBlocks, nothing] }) });
    const list = await screen.findByRole('list', { name: text.catalog.regionLabel });
    const [first, second] = within(list).getAllByRole('listitem');
    if (!first || !second) throw new Error('faltan tarjetas');
    expect(within(first).getByText(text.catalog.perBlockFrom)).toBeVisible();
    expect(within(first).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    expect(within(second).getByText(text.catalog.notForSale)).toBeVisible();
  });

  it('las materias pedidas van primero y en su orden, y después las que se venden', () => {
    const [template] = CATALOG.subjects;
    if (!template) throw new Error('fixture sin materias');
    const named = (slug: string, sold = true): StoreSubject => ({
      ...template,
      id: `id-${slug}`,
      slug,
      title: slug,
      ...(sold
        ? {}
        : {
            offer: null,
            blocks: template.blocks.map((block) => ({
              ...block,
              offer: null,
              lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
            })),
          }),
    });
    const [biology, biochemistry] = FEATURED_SUBJECT_SLUGS;
    if (!biology || !biochemistry) throw new Error('faltan las materias pedidas');
    const catalog: StoreCatalog = {
      subjects: [
        named('anatomia', false),
        named(biochemistry),
        named('fisiologia'),
        { ...named('vacia'), blocks: [] },
        named(biology, false),
      ],
    };
    const slugs = (max: number) => pickFeaturedSubjects(catalog, max).map((item) => item.slug);
    expect(slugs(2)).toEqual([biology, biochemistry]);
    expect(slugs(9)).toEqual([biology, biochemistry, 'fisiologia', 'anatomia']);
  });

  it('muestra como máximo tres tarjetas', async () => {
    const [subject] = CATALOG.subjects;
    if (!subject) throw new Error('fixture sin materias');
    const many: StoreSubject[] = Array.from({ length: 9 }, (_, n) => ({
      ...subject,
      id: `${subject.id.slice(0, -2)}${String(n).padStart(2, '0')}`,
      slug: `materia-${String(n)}`,
      title: `Materia ${String(n)}`,
    }));
    renderLanding({ loadCatalog: () => Promise.resolve({ subjects: many }) });
    const list = await screen.findByRole('list', { name: text.catalog.regionLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it('el curso próximo ocupa la última tarjeta, con el descuento que manda el servidor', async () => {
    renderLanding({ loadUpcoming: () => Promise.resolve([UPCOMING]) });
    const link = await screen.findByRole('link', { name: UPCOMING.title });
    expect(link).toHaveAttribute('href', `/proximamente/${UPCOMING.slug}`);
    const list = screen.getByRole('list', { name: text.catalog.regionLabel });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(3);
    const last = cards[2] as HTMLElement;
    expect(within(last).getByText(text.catalog.soon)).toBeVisible();
    expect(within(last).getByText(text.catalog.earlyDiscount(UPCOMING.discountPct))).toBeVisible();
  });

  it('un curso próximo sin descuento no promete ninguno', async () => {
    renderLanding({ loadUpcoming: () => Promise.resolve([{ ...UPCOMING, discountPct: 0 }]) });
    const link = await screen.findByRole('link', { name: UPCOMING.title });
    const card = link.closest('li') as HTMLElement;
    expect(card.textContent).not.toMatch(/descuento/i);
  });

  it('mientras carga muestra esqueletos y lo avisa', () => {
    renderLanding({ loadCatalog: () => new Promise(() => undefined) });
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(within(section).getByText(text.catalog.loading)).toBeInTheDocument();
    expect(section.querySelector('[data-subject-card]')).toBeNull();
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
  it('presenta las tres herramientas, cada una con su maqueta, y las marca como ilustración', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: TOOLS_TITLE });
    for (const tool of [text.tools.spaced, text.tools.notes, text.tools.simulators]) {
      const article = within(section).getByRole('article', { name: tool.title });
      expect(within(article).getByText(tool.lead)).toBeVisible();
      expect(within(article).getByRole('figure', { name: tool.mock.label })).toBeVisible();
    }
    expect(within(section).getByText(text.mocksNote)).toBeVisible();
    expect(within(section).getByText(text.toolsIntroStrong)).toBeVisible();
  });

  it('el nivel de dificultad con IA va marcado como próximamente y sin prometer calificaciones', () => {
    renderLanding();
    const article = screen.getByRole('article', { name: text.tools.simulators.title });
    expect(article.textContent).toContain(text.tools.simulators.mock.level);
    expect(article.textContent).toContain(text.soonBadge);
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
