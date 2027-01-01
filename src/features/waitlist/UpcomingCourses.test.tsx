// @vitest-environment jsdom
// Las tarjetas de los cursos próximos de la tienda. Las de la portada se prueban en PregradoLanding.test.tsx. Salen solo si el servidor devuelve cursos, sin precio y con el porcentaje del servidor
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { t } from '@/i18n/es-MX';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { CATALOG } from '../store/testFixtures';
import { StoreScreen } from '../store/StoreScreen';
import { StoreUpcomingCourses } from './UpcomingCourses';

afterEach(cleanup);

const text = waitlistLaneText;
const COURSE: UpcomingCourse = {
  slug: 'investigacion',
  title: 'Investigación',
  blurb: 'Metodología de prueba.',
  discountPct: 40,
  discountDays: 14,
  terms: 'Condiciones de prueba.',
};
const wrap = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

describe('tarjetas de cursos próximos', () => {
  it('sin cursos no pintan nada', () => {
    const { container } = wrap(<StoreUpcomingCourses courses={[]} />);
    expect(container.textContent).toBe('');
  });

  it('dicen Próximamente, el descuento del servidor y llevan al registro, sin precio ni compra', () => {
    const { container } = wrap(<StoreUpcomingCourses courses={[COURSE]} />);
    expect(screen.getByText('Investigación')).toBeVisible();
    expect(screen.getByText(text.card.badge)).toBeVisible();
    expect(screen.getByText('40 % de descuento al abrir')).toBeVisible();
    expect(screen.getByRole('link', { name: text.card.cta })).toHaveAttribute(
      'href',
      '/proximamente/investigacion',
    );
    expect(container.textContent).not.toMatch(/\$\s?\d|MXN|pesos|comprar|agregar al carrito/i);
  });

  it('con descuento en cero no pinta la línea del descuento', () => {
    wrap(<StoreUpcomingCourses courses={[{ ...COURSE, discountPct: 0 }]} />);
    expect(screen.queryByText(/de descuento/)).toBeNull();
    expect(screen.getByRole('link', { name: text.card.cta })).toBeVisible();
  });
});

describe('la tienda', () => {
  it('la tienda suma la tarjeta con su registro y no toca el catálogo', async () => {
    wrap(
      <StoreScreen
        loadCatalog={() => Promise.resolve({ ok: true as const, catalog: CATALOG })}
        loadAccess={() => Promise.resolve({ ok: true as const, access: [] })}
        loadUpcoming={() => Promise.resolve([COURSE])}
      />,
    );
    const region = await screen.findByRole('region', { name: text.card.sectionLabel });
    expect(within(region).getByText('Investigación')).toBeVisible();
    expect(within(region).getByText('40 % de descuento al abrir')).toBeVisible();
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
    expect(within(region).queryByText(t.billing.price(1))).toBeNull();
  });

  it('la tienda sin cursos próximos no tiene esa sección', async () => {
    wrap(
      <StoreScreen
        loadCatalog={() => Promise.resolve({ ok: true as const, catalog: CATALOG })}
        loadAccess={() => Promise.resolve({ ok: true as const, access: [] })}
        loadUpcoming={() => Promise.resolve([])}
      />,
    );
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByRole('region', { name: text.card.sectionLabel })).toBeNull();
  });
});
