// @vitest-environment jsdom
// Perfil público, sección de la portada y pestaña de la ficha. Con bandera apagada no piden nada
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { InstructorProfileScreen } from './InstructorProfileScreen';
import { InstructorsSection } from './InstructorsSection';
import { InstructorTab } from './InstructorTab';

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

  it('muestra nombre, línea, semblanza y cursos con enlace a la ficha', async () => {
    renderProfile({
      enabled: true,
      load: () => Promise.resolve({ ok: true, instructor: profile }),
    });
    expect(await screen.findByRole('heading', { name: 'Ana Pérez' })).toBeVisible();
    expect(screen.getByText('Fisiología sin miedo')).toBeVisible();
    expect(screen.getByText('Semblanza de prueba')).toBeVisible();
    expect(screen.getByRole('link', { name: /Bloque 1/ })).toHaveAttribute(
      'href',
      '/cursos/fisio/b1',
    );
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

describe('sección «Quiénes somos» de la portada', () => {
  it('se llama Quiénes somos y lista nombre, línea y enlace al perfil', async () => {
    const onShown = vi.fn();
    render(
      <MemoryRouter>
        <InstructorsSection
          onShown={onShown}
          load={() => Promise.resolve({ ok: true, instructors: [card] })}
        />
      </MemoryRouter>,
    );
    const section = await screen.findByRole('region', { name: 'Quiénes somos' });
    expect(section).toHaveAttribute('id', 'quienes-somos');
    const link = within(section).getByRole('link', {
      name: instructorsLaneText.landing.openProfile('Ana Pérez'),
    });
    expect(link).toHaveAttribute('href', '/instructores/ana-perez');
    expect(within(link).getByText('Fisiología sin miedo')).toBeVisible();
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it('con foto la pinta grande y sin foto pinta las iniciales', async () => {
    const withPhoto = {
      ...card,
      slug: 'luis-gomez',
      displayName: 'Luis Gómez',
      photoPath: 'u/foto.jpg',
      photoUrl: 'https://fotos.invalid/u/foto.jpg',
    };
    const { container } = render(
      <MemoryRouter>
        <InstructorsSection
          load={() => Promise.resolve({ ok: true, instructors: [card, withPhoto] })}
        />
      </MemoryRouter>,
    );
    await screen.findByRole('region', { name: 'Quiénes somos' });
    const photos = container.querySelectorAll('img[data-team-photo]');
    expect(photos).toHaveLength(1);
    expect(photos[0]).toHaveAttribute('src', 'https://fotos.invalid/u/foto.jpg');
    // La foto es decorativa, el nombre ya va en el texto del enlace
    expect(photos[0]).toHaveAttribute('alt', '');
    const initials = container.querySelectorAll('[data-team-initials]');
    expect(initials).toHaveLength(1);
    expect(initials[0]).toHaveTextContent('AP');
  });

  it('sin instructores publicados o con un fallo no pinta nada ni avisa a la portada', async () => {
    const onShown = vi.fn();
    const empty = render(
      <MemoryRouter>
        <InstructorsSection
          onShown={onShown}
          load={() => Promise.resolve({ ok: true, instructors: [] })}
        />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();
    const failed = render(
      <MemoryRouter>
        <InstructorsSection
          onShown={onShown}
          load={() => Promise.resolve({ ok: false, reason: 'failed' })}
        />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(failed.container).toBeEmptyDOMElement();
    expect(onShown).not.toHaveBeenCalled();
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
