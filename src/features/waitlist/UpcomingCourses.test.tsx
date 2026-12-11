// @vitest-environment jsdom
// Las tarjetas de los cursos próximos. Salen solo si el servidor devuelve cursos, sin precio y con el porcentaje del servidor
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { CatalogSlot } from '../landing/CatalogSlot';
import { CATALOG } from '../store/testFixtures';
import { StoreScreen } from '../store/StoreScreen';
import { LandingUpcomingCourses, StoreUpcomingCourses } from './UpcomingCourses';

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
const later = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('tarjetas de cursos próximos', () => {
  it('sin cursos no pintan nada', () => {
    const { container } = wrap(
      <>
        <LandingUpcomingCourses courses={[]} />
        <StoreUpcomingCourses courses={[]} />
      </>,
    );
    expect(container.textContent).toBe('');
  });

  it.each([
    ['la portada', (courses: UpcomingCourse[]) => <LandingUpcomingCourses courses={courses} />],
    ['la tienda', (courses: UpcomingCourse[]) => <StoreUpcomingCourses courses={courses} />],
  ])(
    'en %s dicen Próximamente, el descuento del servidor y llevan al registro, sin precio ni compra',
    (_name, view) => {
      const { container } = wrap(view([COURSE]));
      expect(screen.getByText('Investigación')).toBeVisible();
      expect(screen.getByText(text.card.badge)).toBeVisible();
      expect(screen.getByText('40 % de descuento al abrir')).toBeVisible();
      expect(screen.getByRole('link', { name: text.card.cta })).toHaveAttribute(
        'href',
        '/proximamente/investigacion',
      );
      expect(container.textContent).not.toMatch(/\$\s?\d|MXN|pesos|comprar|agregar al carrito/i);
    },
  );

  it('con descuento en cero no pinta la línea del descuento', () => {
    wrap(<LandingUpcomingCourses courses={[{ ...COURSE, discountPct: 0 }]} />);
    expect(screen.queryByText(/de descuento/)).toBeNull();
    expect(screen.getByRole('link', { name: text.card.cta })).toBeVisible();
  });
});

describe('la portada y la tienda', () => {
  it('el catálogo de la portada suma la tarjeta solo si el servidor devuelve cursos', async () => {
    const withCourse = wrap(
      <CatalogSlot
        load={() => Promise.resolve(CATALOG.subjects)}
        loadUpcoming={() => Promise.resolve([COURSE])}
      />,
    );
    expect(await screen.findByText('Investigación')).toBeVisible();
    expect(screen.getByText('Materia de prueba')).toBeVisible();
    withCourse.unmount();
    wrap(
      <CatalogSlot
        load={() => Promise.resolve(CATALOG.subjects)}
        loadUpcoming={() => Promise.resolve([])}
      />,
    );
    await later();
    expect(screen.queryByText('Investigación')).toBeNull();
    expect(screen.queryByText(text.card.cta)).toBeNull();
  });

  it('sin materias, la portada conserva su aviso y suma la tarjeta', async () => {
    wrap(
      <CatalogSlot
        load={() => Promise.resolve([])}
        loadUpcoming={() => Promise.resolve([COURSE])}
      />,
    );
    expect(await screen.findByText('Investigación')).toBeVisible();
    expect(screen.getByText(landingLaneText.pregrado.catalog.placeholderTitle)).toBeVisible();
  });

  it('un fallo al leer los cursos próximos no se ve', async () => {
    wrap(
      <CatalogSlot
        load={() => Promise.resolve([])}
        loadUpcoming={() => Promise.reject(new Error('sin servidor'))}
      />,
    );
    await later();
    expect(screen.queryByText(text.card.cta)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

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
