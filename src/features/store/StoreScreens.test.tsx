// @vitest-environment jsdom
// Tienda, ficha de materia y ficha de bloque, con cargadores inyectados y sin red
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { BlockScreen } from './BlockScreen';
import { StoreScreen } from './StoreScreen';
import { SubjectScreen } from './SubjectScreen';
import { accessEntry, CATALOG, IDS, NOW, TEST_PRICES } from './testFixtures';

afterEach(cleanup);

const ok =
  (catalog = CATALOG) =>
  () =>
    Promise.resolve({ ok: true as const, catalog });
const noAccess = (): Promise<MyAccessResult> => Promise.resolve({ ok: true, access: [] });
const withAccess =
  (...rows: ReturnType<typeof accessEntry>[]) =>
  () =>
    Promise.resolve({ ok: true as const, access: rows });
const now = () => NOW;
const wrap = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

describe('Tienda', () => {
  it('muestra el cargando, y luego la materia con sus conteos y su precio de la oferta', async () => {
    wrap(<StoreScreen loadCatalog={ok()} loadAccess={noAccess} now={now} />);
    expect(screen.getByRole('status')).toHaveTextContent(contentLaneText.store.loading);
    const card = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(within(card).getByText('2 unidades y 3 clases')).toBeVisible();
    expect(within(card).getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tienda');
    for (const link of within(card).getAllByRole('link')) {
      expect(link).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
    }
  });

  it('con acceso a la materia dice Ya es tuya y su vencimiento, sin precio', async () => {
    wrap(<StoreScreen loadCatalog={ok()} loadAccess={withAccess(accessEntry())} now={now} />);
    const card = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(within(card).getByText('Ya es tuya')).toBeVisible();
    expect(card).toHaveTextContent('Tu acceso vence el 9 de diciembre de 2027');
    expect(within(card).queryByText(t.billing.price(TEST_PRICES.subject))).toBeNull();
  });

  it('un acceso vencido ya no cuenta', async () => {
    wrap(
      <StoreScreen
        loadCatalog={ok()}
        loadAccess={withAccess(accessEntry({ endsAt: '2027-01-10T00:00:00Z' }))}
        now={now}
      />,
    );
    const card = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(within(card).queryByText('Ya es tuya')).toBeNull();
  });

  it('si falla el acceso, la vitrina se ve igual con sus precios', async () => {
    wrap(
      <StoreScreen
        loadCatalog={ok()}
        loadAccess={() => Promise.resolve({ ok: false, reason: 'unauthorized' })}
        now={now}
      />,
    );
    expect(await screen.findByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
  });

  it('vacío, avisa que pronto habrá cursos', async () => {
    wrap(<StoreScreen loadCatalog={ok({ subjects: [] })} loadAccess={noAccess} now={now} />);
    expect(await screen.findByText(contentLaneText.store.emptyTitle)).toBeVisible();
  });

  it('error, anuncia el fallo y reintenta', async () => {
    const loadCatalog = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, catalog: CATALOG });
    wrap(<StoreScreen loadCatalog={loadCatalog} loadAccess={noAccess} now={now} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(contentLaneText.store.errorTitle);
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
    expect(loadCatalog).toHaveBeenCalledTimes(2);
  });
});

describe('Ficha de materia', () => {
  const renderSubject = (slug: string, access = noAccess) =>
    wrap(<SubjectScreen subjectSlug={slug} loadCatalog={ok()} loadAccess={access} now={now} />);

  it('muestra los bloques en orden, las clases con duración y la clase de muestra, y el panel de compra', async () => {
    renderSubject('materia-de-prueba');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Materia de prueba' }),
    ).toBeVisible();
    const blocks = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(blocks).toEqual(['Bloque uno', 'Bloque dos']);
    expect(screen.getByText('10 min')).toBeVisible();
    expect(screen.getAllByText('Clase de muestra')).toHaveLength(1);
    // Panel de compra de la materia con el precio de la oferta
    const panel = screen.getByRole('region', { name: t.lanes.commerce.purchase.regionLabel });
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    // El bloque con oferta muestra su precio y enlaza a su ficha
    expect(screen.getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    const link = screen.getAllByRole('link', { name: contentLaneText.subject.seeBlock })[0];
    expect(link).toHaveAttribute('href', '/cursos/materia-de-prueba/bloque-uno');
  });

  it('con la materia cubierta no ofrece comprarla', async () => {
    renderSubject('materia-de-prueba', withAccess(accessEntry()));
    await screen.findByText('Ya es tuya');
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('un slug desconocido muestra no encontrado con el enlace a la tienda', async () => {
    renderSubject('no-existe');
    expect(await screen.findAllByText(contentLaneText.subject.notFoundTitle)).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: contentLaneText.subject.backToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('muestra el error de carga con reintento', async () => {
    wrap(
      <SubjectScreen
        subjectSlug="x"
        loadCatalog={() => Promise.resolve({ ok: false, reason: 'failed' })}
        loadAccess={noAccess}
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(contentLaneText.store.errorTitle);
    expect(screen.getByRole('button', { name: t.states.error.retry })).toBeVisible();
  });
});

describe('Ficha de bloque', () => {
  const renderBlock = (block: string, access = noAccess) =>
    wrap(
      <BlockScreen
        subjectSlug="materia-de-prueba"
        blockSlug={block}
        loadCatalog={ok()}
        loadAccess={access}
        now={now}
      />,
    );

  it('lista las clases con su enlace, el panel de compra del bloque y la nota de la materia completa', async () => {
    renderBlock('bloque-uno');
    await screen.findByRole('heading', { level: 1, name: 'Bloque uno' });
    expect(screen.getByRole('link', { name: 'Clase uno' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    const panel = screen.getByRole('region', { name: t.lanes.commerce.purchase.regionLabel });
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.block))).toBeVisible();
    expect(
      screen.getByRole('link', { name: contentLaneText.block.alsoSubject('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
    expect(screen.getByText(contentLaneText.block.alsoLesson)).toBeVisible();
  });

  it('con el bloque cubierto no ofrece comprarlo', async () => {
    renderBlock(
      'bloque-uno',
      withAccess(accessEntry({ scope: 'block', subjectId: null, blockId: IDS.block1 })),
    );
    await screen.findByText('Ya es tuya');
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('un bloque sin oferta no muestra el panel de compra', async () => {
    renderBlock('bloque-dos');
    await screen.findByRole('heading', { level: 1, name: 'Bloque dos' });
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('un bloque desconocido muestra no encontrado', async () => {
    renderBlock('no-existe');
    expect(await screen.findAllByText(contentLaneText.block.notFoundTitle)).not.toHaveLength(0);
  });
});
