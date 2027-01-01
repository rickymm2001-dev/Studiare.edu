// @vitest-environment jsdom
// Portada pública de pregrado, la de la maqueta aprobada el 1 de enero de 2027. El armado completo, el orden de las secciones,
// lo que no puede decir (ENARM, precios escritos, promesas), las materias del catálogo en sus cuatro estados, las banderas y
// los botones. El detalle de cada sección se prueba junto a su componente, en ./portada. Los precios que aparecen son
// valores de prueba que entran por los datos
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { TWO_SUBJECTS } from '../catalog/testCatalog';
import { LandingScreen } from './LandingScreen';
import { PregradoLanding, type PregradoLandingProps } from './PregradoLanding';
import { SECTION_IDS } from './portada/sections';
import { STUDENTS_BASE, teachingYears } from './portada/figures';

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const text = landingLaneText.pregrado;
const PRICE_PATTERN = /\$\s?\d|\d\s?(MXN|pesos)/i;
const TITLE = text.hero.titleLines.join(' ');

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

const subjectsList = () => screen.findByRole('list', { name: text.subjects.listLabel });

describe('portada pública de pregrado, texto y reglas', () => {
  it('con la audiencia de hoy pinta la portada de pregrado, con un solo h1', () => {
    render(
      <MemoryRouter>
        <LandingScreen />
      </MemoryRouter>,
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(TITLE);
  });

  it('las secciones van en el orden de la maqueta aprobada', () => {
    const { container } = renderLanding({
      referralEnabled: () => true,
      plansEnabled: () => true,
    });
    const ids = Object.values(SECTION_IDS);
    const found = [...container.querySelectorAll('section[id]')].map((section) => section.id);
    expect(found).toEqual([
      SECTION_IDS.hero,
      SECTION_IDS.tour,
      SECTION_IDS.subjects,
      SECTION_IDS.tools,
      SECTION_IDS.anywhere,
      SECTION_IDS.stats,
      SECTION_IDS.invite,
      SECTION_IDS.plans,
      SECTION_IDS.faq,
      SECTION_IDS.final,
    ]);
    expect(found).toHaveLength(ids.length);
  });

  it('no dice cuándo abre ni trae cifras o capturas marcadas como provisionales', async () => {
    const { container } = renderLanding({ referralEnabled: () => true });
    await subjectsList();
    expect(container.textContent).not.toMatch(/4 de enero|abrimos|provisional|cifra de ejemplo/i);
  });

  it('no nombra el simulador de parcial, que sigue apagado en los tres entornos', async () => {
    for (const appEnv of ['development', 'demo', 'production'] as const) {
      expect(isFeatureEnabled('partialExam', { appEnv, stored: null, audience: 'pregrado' })).toBe(
        false,
      );
    }
    const { container } = renderLanding();
    await subjectsList();
    expect(container.textContent).not.toMatch(/simulad/i);
  });

  it('no habla del ENARM, de residencia ni de especialidad, con catálogo y con planes', async () => {
    const { container } = renderLanding({ plansEnabled: () => true });
    await subjectsList();
    expect(container.textContent).not.toMatch(/enarm|residen|especialidad/i);
  });

  it('el código de la portada y sus textos no traen ningún precio ni ninguna materia escrita', () => {
    const portada = readdirSync(resolve(__dirname, 'portada'))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => `portada/${file}`);
    expect(portada.length).toBeGreaterThan(10);
    const files = [
      ...portada,
      'PregradoLanding.tsx',
      'LandingPlans.tsx',
      'landingData.ts',
      '../../i18n/lanes/landing.ts',
    ];
    for (const file of files) {
      const source = readFileSync(resolve(__dirname, file), 'utf8');
      expect(PRICE_PATTERN.test(source), file).toBe(false);
      expect(source, file).not.toMatch(/bioqu[ií]mica|anatom[ií]a|fisiolog[ií]a/i);
    }
  });

  it('la portada no enseña precios, los dice la tienda', async () => {
    const { container } = renderLanding();
    await subjectsList();
    expect(container.textContent).not.toMatch(PRICE_PATTERN);
  });

  it('sin promesas de lo que no existe, como testimonios, y sin planes no habla de asesorías', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(
      /asesor|crédito|recompensa|testimoni|inteligencia artificial/i,
    );
  });

  it('no promete acceso inmediato, porque con OXXO o SPEI el acceso espera a que se confirme el pago', () => {
    const { container } = renderLanding();
    expect(screen.getByText(text.benefits.payment.text)).toBeVisible();
    expect(container.textContent).not.toMatch(/inmediato/i);
  });

  it('invita y gana créditos solo sale con su bandera, con sus tres pasos, sus condiciones y el ejemplo marcado', () => {
    renderLanding();
    expect(screen.queryByRole('heading', { name: text.referral.title })).toBeNull();
    expect(screen.queryByRole('link', { name: text.nav.invite })).toBeNull();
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
    // El pie también lleva a la sección
    expect(
      within(screen.getByRole('contentinfo')).getByRole('link', { name: text.nav.invite }),
    ).toHaveAttribute('href', `#${SECTION_IDS.invite}`);
  });

  it('en producción la sección de créditos está prendida desde que Ricardo abrió los créditos (17 dic 2026)', () => {
    const on = { stored: null, audience: 'pregrado' } as const;
    expect(isFeatureEnabled('referralRewards', { ...on, appEnv: 'production' })).toBe(true);
    expect(isFeatureEnabled('referralRewards', { ...on, appEnv: 'demo' })).toBe(true);
  });

  it('las preguntas frecuentes están las seis, no prometen calificaciones ni repiten cuántos meses dura el acceso', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.faq.title });
    expect(text.faq.items).toHaveLength(6);
    for (const [question, answer] of text.faq.items) {
      expect(within(section).getByText(question)).toBeVisible();
      expect(within(section).getByText(answer)).toBeInTheDocument();
    }
    const grade = text.faq.items.find(([question]) => question.includes('calificación'));
    expect(grade?.[1]).toMatch(/^No\./);
    // Cuánto dura el acceso lo dice cada curso con el dato de la base
    expect(text.faq.items[0][1]).not.toMatch(/\d|doce/i);
  });
});

describe('portada pública de pregrado, barra, botones y pie', () => {
  it('la barra baja a cada sección y a la derecha lleva Entrar y Crear cuenta gratis', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    for (const [label, id] of [
      [text.nav.tour, 'producto'],
      [text.nav.subjects, 'materias'],
      [text.nav.tools, 'funciones'],
      [text.nav.faq, 'preguntas'],
    ] as const) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', `#${id}`);
      expect(document.getElementById(id), id).not.toBeNull();
    }
    const bar = screen.getByRole('banner');
    expect(within(bar).getAllByRole('link', { name: text.nav.login })[0]).toHaveAttribute(
      'href',
      accessLaneText.paths.signIn,
    );
    expect(within(bar).getAllByRole('link', { name: text.cta })[0]).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('la barra cambia entre claro y oscuro, y las estrellas solo salen en oscuro', () => {
    const { container } = renderLanding();
    // Claro por omisión
    expect(container.querySelector('[data-night-sky]')).toBeNull();
    const bar = within(screen.getByRole('banner'));
    fireEvent.click(bar.getByRole('button', { name: t.theme.toDark }));
    expect(container.querySelector('[data-night-sky]')).not.toBeNull();
    fireEvent.click(bar.getByRole('button', { name: t.theme.toLight }));
    expect(container.querySelector('[data-night-sky]')).toBeNull();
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

  it('Quiénes somos sigue fuera de la portada (lámina 14 tachada)', () => {
    renderLanding();
    expect(document.getElementById('instructores')).toBeNull();
    expect(screen.queryByRole('heading', { name: text.instructors.title })).toBeNull();
  });

  it('todos los botones dicen y hacen lo mismo en toda la página', () => {
    renderLanding();
    const store = screen.getAllByRole('link', { name: text.catalogCta });
    expect(store.length).toBeGreaterThan(1);
    for (const link of store) expect(link).toHaveAttribute('href', '/cursos');
    const signUp = screen.getAllByRole('link', { name: text.cta });
    expect(signUp.length).toBeGreaterThan(1);
    for (const link of signUp) expect(link).toHaveAttribute('href', accessLaneText.paths.signUp);
  });

  it('enlaza la política de devoluciones y la Ayuda, que se leen sin cuenta', () => {
    renderLanding();
    for (const link of screen.getAllByRole('link', { name: text.faq.refundsLink })) {
      expect(link).toHaveAttribute('href', '/devoluciones');
    }
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Ayuda' })).toHaveAttribute('href', '/ayuda');
    expect(footer.getByText(text.footer.slogan)).toBeVisible();
  });
});

describe('portada pública de pregrado, capturas', () => {
  it('solo la del inicio va con prioridad, las demás son perezosas y todas reservan su lugar', () => {
    const { container } = renderLanding();
    const shots = [...container.querySelectorAll<HTMLImageElement>('img[data-shot]')];
    expect(shots.length).toBeGreaterThan(8);
    const eager = shots.filter((image) => image.getAttribute('loading') !== 'lazy');
    expect(eager).toHaveLength(1);
    expect(eager[0]?.closest('section')?.id).toBe(SECTION_IDS.hero);
    for (const image of shots) {
      expect(Number(image.getAttribute('width')), image.dataset.shot).toBeGreaterThan(0);
      expect(Number(image.getAttribute('height')), image.dataset.shot).toBeGreaterThan(0);
      expect(image.hasAttribute('alt'), image.dataset.shot).toBe(true);
    }
  });

  it('cada sección con capturas avisa una sola vez que los datos son de ejemplo', () => {
    const { container } = renderLanding();
    for (const section of container.querySelectorAll('section[id]')) {
      if (!section.querySelector('img[data-shot]')) continue;
      expect(section.textContent.match(/datos de ejemplo/gi), section.id).toHaveLength(1);
    }
  });
});

describe('portada pública de pregrado, materias', () => {
  it('salen del catálogo real, cada una con lo que trae y con su enlace al curso', async () => {
    renderLanding();
    const links = within(await subjectsList()).getAllByRole('link');
    expect(links).toHaveLength(2);
    TWO_SUBJECTS.subjects.forEach((subject, index) => {
      const link = links[index] as HTMLElement;
      const lessons = subject.blocks.flatMap((block) => block.lessons).length;
      expect(link).toHaveTextContent(subject.title);
      expect(link).toHaveTextContent(text.subjects.count(lessons, subject.blocks.length));
      expect(link).toHaveAttribute('href', `/cursos/${subject.slug}`);
      expect(link).not.toHaveTextContent(text.subjects.soon);
    });
  });

  it('suma los cursos que el servidor anuncia como próximos, marcados y con su registro anticipado', async () => {
    renderLanding({ loadUpcoming: () => Promise.resolve([UPCOMING]) });
    const list = within(await subjectsList());
    const soon = await list.findByRole('link', { name: new RegExp(UPCOMING.title) });
    expect(soon).toHaveAttribute('href', `/proximamente/${UPCOMING.slug}`);
    expect(soon).toHaveTextContent(text.subjects.soon);
    expect(list.getAllByRole('listitem')).toHaveLength(3);
    // La tira de compra y acceso también lo nombra, y solo si el servidor lo anuncia
    expect(
      screen.getByRole('heading', { name: text.benefits.soon.title(UPCOMING.title) }),
    ).toBeVisible();
  });

  it('un fallo al leer los cursos próximos no se ve', async () => {
    renderLanding({ loadUpcoming: () => Promise.reject(new Error('sin servidor')) });
    await subjectsList();
    expect(screen.queryByText(text.subjects.soon)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('mientras el catálogo carga lo dice y no nombra materias', () => {
    renderLanding({ loadCatalog: () => new Promise(() => undefined) });
    const section = screen.getByRole('region', { name: text.subjects.title });
    expect(section).toHaveAttribute('aria-busy', 'true');
    expect(within(section).getByText(text.subjects.loading)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: text.subjects.listLabel })).toBeNull();
  });

  it('sin cursos publicados lo dice y ofrece crear la cuenta', async () => {
    renderLanding({ loadCatalog: () => Promise.resolve({ subjects: [] }) });
    const section = within(screen.getByRole('region', { name: text.subjects.title }));
    expect(await section.findByText(text.subjects.emptyTitle)).toBeVisible();
    expect(section.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('con un fallo explica qué pasó, no rompe el resto de la página y deja volver a intentar', async () => {
    const load = vi
      .fn<() => Promise<StoreCatalog>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue(TWO_SUBJECTS);
    renderLanding({ loadCatalog: load });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.subjects.errorTitle);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(TITLE);
    // Las cifras del equipo no dependen del catálogo
    expect(document.querySelectorAll('[data-stat]')).toHaveLength(2);
    fireEvent.click(within(alert).getByRole('button', { name: text.subjects.retry }));
    expect(await subjectsList()).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('el catálogo se pide una sola vez para las materias, los meses de acceso y las cifras', async () => {
    const load = vi.fn<() => Promise<StoreCatalog>>().mockResolvedValue(TWO_SUBJECTS);
    renderLanding({ loadCatalog: load });
    await subjectsList();
    expect(screen.getByRole('heading', { name: text.benefits.access.title(12) })).toBeVisible();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('las cifras dicen los años, los alumnos y lo que trae el catálogo', async () => {
    renderLanding();
    await subjectsList();
    const lessons = TWO_SUBJECTS.subjects
      .flatMap((subject) => subject.blocks)
      .flatMap((block) => block.lessons).length;
    const stat = (name: string) => document.querySelector(`[data-stat="${name}"]`);
    expect(stat('years')).toHaveTextContent(String(teachingYears()));
    expect(stat('students')).toHaveTextContent(String(STUDENTS_BASE));
    expect(stat('lessons')).toHaveTextContent(String(lessons));
    expect(stat('units')).toHaveTextContent('2 materias');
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
