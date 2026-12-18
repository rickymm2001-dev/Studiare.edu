// @vitest-environment jsdom
// El catálogo de la portada. Con materias reales las muestra, y si no hay o falla conserva Próximamente
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { landingLaneText } from '@/i18n/lanes/landing';
import { blockPath, subjectPath } from '../store/paths';
import { CATALOG, TEST_PRICES } from '../store/testFixtures';
import { CatalogSlot } from './CatalogSlot';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Simula el ancho de la pantalla para la consulta que decide si los bloques nacen abiertos */
const stubWide = (wide: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide, media: query }));
const text = landingLaneText.pregrado;
const renderSlot = (load: () => Promise<typeof CATALOG.subjects>) =>
  render(
    <MemoryRouter>
      <CatalogSlot load={load} />
    </MemoryRouter>,
  );

describe('CatalogSlot', () => {
  it('con materias reales muestra su título, sus conteos, su precio y crear cuenta', async () => {
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    expect(await screen.findByText('Materia de prueba')).toBeVisible();
    expect(screen.getByText('2 unidades y 3 clases')).toBeVisible();
    expect(screen.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    expect(screen.queryByText(text.catalog.placeholderBadge)).toBeNull();
    expect(screen.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it.each([
    ['vacío', () => Promise.resolve([])],
    ['con un fallo', () => Promise.reject(new Error('sin servidor'))],
  ])('%s conserva el aviso de Próximamente', async (_name, load) => {
    renderSlot(load);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText(text.catalog.placeholderBadge)).toBeVisible();
    expect(screen.getByText(text.catalog.placeholderTitle)).toBeVisible();
  });
});

describe('CatalogSlot, precio con su etiqueta', () => {
  it('la etiqueta dice qué se compra y sin oferta lo dice', async () => {
    const [first] = CATALOG.subjects;
    if (!first) throw new Error('fixture sin materias');
    renderSlot(() =>
      Promise.resolve([first, { ...first, id: 'otra', title: 'Otra materia', offer: null }]),
    );
    expect(await screen.findByText('Otra materia')).toBeVisible();
    expect(screen.getByText(contentLaneText.store.wholeSubjectLabel)).toBeVisible();
    expect(screen.getByText(contentLaneText.store.notForSale)).toBeVisible();
  });
});

describe('CatalogSlot, bloques de cada materia', () => {
  it('lista los bloques con sus clases, su precio cuando hay oferta y el enlace a su ficha', async () => {
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    const blocks = await screen.findByRole('list', {
      name: text.catalog.blocksLabel('Materia de prueba'),
    });
    const [first, second] = within(blocks).getAllByRole('listitem');
    if (!first || !second) throw new Error('faltan bloques en la lista');
    expect(within(first).getByRole('link', { name: 'Bloque uno' })).toHaveAttribute(
      'href',
      blockPath('materia-de-prueba', 'bloque-uno'),
    );
    expect(within(first).getByText(text.catalog.blockLessons(3))).toBeVisible();
    expect(within(first).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    // Un bloque sin oferta no enseña ninguna cifra ni la inventa
    expect(within(second).getByRole('link', { name: 'Bloque dos' })).toBeVisible();
    expect(second.textContent).not.toMatch(/\$/);
    // La materia sí se vende, así que el renglón dice cómo se lleva ese bloque
    expect(within(second).getByText(text.catalog.blockWithSubject)).toBeVisible();
  });

  it('cada materia lleva a su ficha de la tienda, con su nombre en el enlace', async () => {
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    expect(
      await screen.findByRole('link', { name: text.catalog.seeSubjectFor('Materia de prueba') }),
    ).toHaveAttribute('href', subjectPath('materia-de-prueba'));
  });

  it('una materia sin bloques no deja una lista vacía', async () => {
    const [first] = CATALOG.subjects;
    if (!first) throw new Error('fixture sin materias');
    renderSlot(() => Promise.resolve([{ ...first, blocks: [] }]));
    expect(await screen.findByText('Materia de prueba')).toBeVisible();
    expect(screen.queryByRole('list', { name: text.catalog.blocksLabel(first.title) })).toBeNull();
  });
});

describe('CatalogSlot, bloques plegables', () => {
  it('en pantalla ancha la lista de bloques nace abierta', async () => {
    stubWide(true);
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    const summary = await screen.findByText('2 unidades y 3 clases');
    expect(summary.closest('details')).toHaveAttribute('open');
  });

  it('en el teléfono nace cerrada y el renglón de conteos la abre', async () => {
    stubWide(false);
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    const summary = await screen.findByText('2 unidades y 3 clases');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    // El precio de la materia completa y su enlace siguen a la vista aunque la lista esté cerrada
    expect(screen.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    await userEvent.click(summary);
    expect(details).toHaveAttribute('open');
  });
});

describe('CatalogSlot, lo que salió de la auditoría con usuarios simulados', () => {
  const [subject] = CATALOG.subjects;
  if (!subject) throw new Error('fixture sin materias');
  const unpriced = {
    ...subject,
    offer: null,
    blocks: subject.blocks.map((block) => ({
      ...block,
      offer: null,
      lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
    })),
  };

  it('sin un solo precio lo dice una vez arriba y no en cada tarjeta', async () => {
    renderSlot(() =>
      Promise.resolve([unpriced, { ...unpriced, id: 'otra', slug: 'otra', title: 'Otra materia' }]),
    );
    expect(await screen.findByText(text.catalog.notOnSaleYet)).toBeVisible();
    expect(screen.queryByText(contentLaneText.store.notForSale)).toBeNull();
    expect(screen.queryByText(text.catalog.blockWithSubject)).toBeNull();
    expect(document.body.textContent).not.toMatch(/\$/);
  });

  it('con algún precio en la vitrina no sale el aviso general', async () => {
    renderSlot(() =>
      Promise.resolve([subject, { ...unpriced, id: 'otra', title: 'Otra materia' }]),
    );
    expect(await screen.findByText('Otra materia')).toBeVisible();
    expect(screen.queryByText(text.catalog.notOnSaleYet)).toBeNull();
    expect(screen.getByText(contentLaneText.store.notForSale)).toBeVisible();
  });

  it('cerrada, la lista dice que adentro hay bloques y precios, o solo bloques si no hay precios', async () => {
    stubWide(false);
    renderSlot(() =>
      Promise.resolve([subject, { ...unpriced, id: 'otra', slug: 'otra', title: 'Otra materia' }]),
    );
    const hint = await screen.findByText(text.catalog.seeBlocksAndPrices);
    expect(screen.getByText(text.catalog.seeBlocks)).toBeVisible();
    await userEvent.click(hint);
    expect(screen.queryByText(text.catalog.seeBlocksAndPrices)).toBeNull();
  });

  it('avisa cuando la materia tiene una clase de muestra', async () => {
    renderSlot(() =>
      Promise.resolve([
        subject,
        {
          ...subject,
          id: 'otra',
          title: 'Otra materia',
          blocks: subject.blocks.map((block) => ({
            ...block,
            lessons: block.lessons.map((lesson) => ({ ...lesson, isFreeSample: false })),
          })),
        },
      ]),
    );
    expect(await screen.findByText('Otra materia')).toBeVisible();
    expect(screen.getAllByText(contentLaneText.subject.sampleAvailable)).toHaveLength(1);
  });
});
