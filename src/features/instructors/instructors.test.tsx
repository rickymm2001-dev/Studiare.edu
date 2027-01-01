// @vitest-environment jsdom
// Perfil público, sección de la portada y pestaña de la ficha. Con bandera apagada no piden nada
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { InstructorProfileScreen } from './InstructorProfileScreen';
import { InstructorsSection } from './InstructorsSection';
import { InstructorCard, InstructorTab } from './InstructorTab';

afterEach(cleanup);

const card = {
  slug: 'ana-perez',
  displayName: 'Ana Pérez',
  tagline: 'Fisiología sin miedo',
  photoPath: null,
  photoUrl: null,
};
const profile = {
  ...card,
  bio: 'Semblanza de prueba',
  discipline: 'Fisiología de prueba',
  license: '12345678',
  university: null,
  extras: {},
  courses: [
    { subjectSlug: 'fisio', subjectTitle: 'Fisiología', blockSlug: 'b1', blockTitle: 'Bloque 1' },
  ],
};

describe('perfil público', () => {
  const renderProfile = (props: Parameters<typeof InstructorProfileScreen>[0]) =>
    render(
      <MemoryRouter initialEntries={['/instructores/ana-perez']}>
        <Routes>
          <Route path="/instructores/:slug" element={<InstructorProfileScreen {...props} />} />
        </Routes>
      </MemoryRouter>,
    );

  it('muestra Conoce a, nombre, semblanza y cursos con enlace a la ficha', async () => {
    renderProfile({
      enabled: true,
      reviewsEnabled: false,
      courseCart: false,
      load: () => Promise.resolve({ ok: true, instructor: profile }),
    });
    expect(await screen.findByRole('heading', { name: 'Ana Pérez' })).toBeVisible();
    expect(screen.queryByText('Conoce a')).toBeNull();
    // La lámina 7 ya no lleva la línea bajo el nombre
    expect(screen.queryByText('Fisiología sin miedo')).toBeNull();
    expect(screen.getByText('Semblanza de prueba')).toBeVisible();
    // La palomita solo dice que el perfil está publicado, nunca que la cédula se comprobó
    expect(screen.getByRole('img', { name: instructorsLaneText.verified })).toBeVisible();
    expect(instructorsLaneText.verified).not.toMatch(/cédula/i);
    expect(screen.getByRole('link', { name: /Bloque 1/ })).toHaveAttribute(
      'href',
      '/cursos/fisio/b1',
    );
    // La formación que dio y se autorizó. Lo que no dio no sale
    expect(screen.getByText('Fisiología de prueba')).toBeVisible();
    expect(screen.getByText('12345678')).toBeVisible();
    expect(screen.queryByText(instructorsLaneText.page.university)).toBeNull();
  });

  it('muestra los datos del perfil que llenó, con el nombre de la lámina 7, y no los vacíos', async () => {
    renderProfile({
      enabled: true,
      reviewsEnabled: false,
      courseCart: false,
      load: () =>
        Promise.resolve({
          ok: true,
          instructor: {
            ...profile,
            extras: { education: 'Medicina, UNAM', availability: 'Contesto de lunes a viernes' },
          },
        }),
    });
    expect(await screen.findByText(instructorsLaneText.page.extras.education)).toBeVisible();
    expect(screen.getByText('Medicina, UNAM')).toBeVisible();
    expect(screen.getByText('Contesto de lunes a viernes')).toBeVisible();
    expect(screen.queryByText(instructorsLaneText.page.extras.motivation)).toBeNull();
  });

  it('con el carrito por curso lista las materias y suma las reseñas de sus cursos', async () => {
    const loadReviews = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        average: 4.6,
        count: 5,
        reviews: [
          {
            rating: 5,
            body: 'Muy clara',
            updatedAt: '2026-12-01T00:00:00Z',
            displayName: 'Alumna de prueba',
            courseTitle: 'Fisiología',
          },
        ],
      }),
    );
    renderProfile({
      enabled: true,
      reviewsEnabled: true,
      courseCart: true,
      loadReviews,
      load: () => Promise.resolve({ ok: true, instructor: profile }),
    });
    expect(await screen.findByRole('link', { name: /^Fisiología/ })).toHaveAttribute(
      'href',
      '/cursos/fisio',
    );
    expect(
      await screen.findByRole('img', { name: instructorsLaneText.page.ratingLabel(4.6, 5) }),
    ).toBeVisible();
    expect(screen.getByText('Muy clara')).toBeVisible();
    expect(loadReviews).toHaveBeenCalledWith(['fisio']);
  });

  it('un perfil que no existe dice que no lo encontró', async () => {
    renderProfile({ enabled: true, load: () => Promise.resolve({ ok: true, instructor: null }) });
    expect((await screen.findAllByText(instructorsLaneText.page.notFoundTitle))[0]).toBeVisible();
  });

  it('con la bandera apagada no pide nada y dice que no lo encontró', async () => {
    const load = vi.fn();
    renderProfile({ enabled: false, load });
    expect((await screen.findAllByText(instructorsLaneText.page.notFoundTitle))[0]).toBeVisible();
    expect(load).not.toHaveBeenCalled();
  });

  it('un fallo de lectura muestra el error', async () => {
    renderProfile({
      enabled: true,
      load: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect((await screen.findAllByText(instructorsLaneText.page.errorTitle))[0]).toBeVisible();
  });
});

describe('sección Instructores de la portada', () => {
  it('lista foto o iniciales, nombre y enlace al perfil', async () => {
    render(
      <MemoryRouter>
        <InstructorsSection load={() => Promise.resolve({ ok: true, instructors: [card] })} />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', {
      name: instructorsLaneText.landing.openProfile('Ana Pérez'),
    });
    expect(link).toHaveAttribute('href', '/instructores/ana-perez');
  });

  it('sin instructores publicados o con un fallo no pinta nada', async () => {
    const empty = render(
      <MemoryRouter>
        <InstructorsSection load={() => Promise.resolve({ ok: true, instructors: [] })} />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();
    const failed = render(
      <MemoryRouter>
        <InstructorsSection load={() => Promise.resolve({ ok: false, reason: 'failed' })} />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(failed.container).toBeEmptyDOMElement();
  });
});

describe('pestaña Instructor de la ficha', () => {
  it('enlaza al perfil del instructor de la materia', async () => {
    render(
      <MemoryRouter>
        <InstructorTab
          subjectId="s1"
          load={() => Promise.resolve({ ok: true, instructor: card })}
        />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', {
      name: instructorsLaneText.tab.seeProfileOf('Ana Pérez'),
    });
    expect(link).toHaveAttribute('href', '/instructores/ana-perez');
  });

  it('en chico, bajo el carrito, enlaza al mismo perfil, y sin perfil o con un fallo no pinta nada', () => {
    const shown = render(
      <MemoryRouter>
        <InstructorCard state={{ status: 'ready', value: { ok: true, instructor: card } }} />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('link', { name: instructorsLaneText.tab.seeProfileOf('Ana Pérez') }),
    ).toHaveAttribute('href', '/instructores/ana-perez');
    shown.unmount();
    for (const value of [
      { ok: true as const, instructor: null },
      { ok: false as const, reason: 'failed' as const },
    ]) {
      const empty = render(<InstructorCard state={{ status: 'ready', value }} />);
      expect(empty.container).toBeEmptyDOMElement();
      empty.unmount();
    }
  });

  it('en chico, mientras carga aparta su lugar sin decir nada', () => {
    const { container } = render(<InstructorCard state={{ status: 'loading' }} />);
    expect(container.querySelector('[data-instructor-loading]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('sin perfil publicado lo dice', async () => {
    render(
      <MemoryRouter>
        <InstructorTab
          subjectId="s1"
          load={() => Promise.resolve({ ok: true, instructor: null })}
        />
      </MemoryRouter>,
    );
    expect(await screen.findByText(instructorsLaneText.tab.empty)).toBeVisible();
  });
});
