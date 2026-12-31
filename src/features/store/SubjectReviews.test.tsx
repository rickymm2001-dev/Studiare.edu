// @vitest-environment jsdom
// Reseñas en la ficha de la materia (G3). Lista con promedio y conteo, sección oculta sin reseñas, formulario solo con
// acceso, guardado y bandera apagada
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicReviewsResult, MyReviewResult } from '@/data/catalog/reviews';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { SubjectReviews } from './SubjectReviews';
import { SubjectScreen } from './SubjectScreen';
import { CATALOG, IDS, NOW } from './testFixtures';

afterEach(cleanup);

const text = contentLaneText.reviews;
const drawer = courseDetailLaneText.reviewDrawer;

const two: PublicReviewsResult = {
  ok: true,
  reviews: {
    average: 4.5,
    count: 2,
    reviews: [
      {
        rating: 5,
        body: 'Muy clara',
        updatedAt: '2027-01-10T12:00:00.000Z',
        displayName: 'Ana de prueba',
      },
      { rating: 4, body: '', updatedAt: '2027-01-09T12:00:00.000Z', displayName: 'Alumno' },
    ],
  },
};
const none: PublicReviewsResult = { ok: true, reviews: null };
const mine = (
  patch: Partial<Extract<MyReviewResult, { ok: true }>['review']> = {},
): MyReviewResult => ({
  ok: true,
  review: { canReview: false, rating: null, body: '', ...patch },
});

const renderReviews = (props: Partial<Parameters<typeof SubjectReviews>[0]> = {}) =>
  render(
    <SubjectReviews
      subjectId={IDS.subject}
      loadReviews={() => Promise.resolve(two)}
      loadMine={() => Promise.resolve(mine())}
      save={() => Promise.resolve({ ok: true })}
      {...props}
    />,
  );

/** Abre el cajón de la reseña y devuelve su formulario */
const openForm = async (user: ReturnType<typeof userEvent.setup>, edit = false) => {
  await user.click(
    await screen.findByRole('button', { name: edit ? drawer.openEdit : drawer.open }),
  );
  return within(await screen.findByRole('dialog')).getByRole('form', {
    name: edit ? text.formTitleEdit : text.formTitle,
  });
};

describe('SubjectReviews', () => {
  it('muestra el promedio, el conteo y la lista con nombre, calificación y fecha', async () => {
    renderReviews();
    const section = await screen.findByRole('region', { name: text.title });
    expect(section).toHaveTextContent('4,5 de 5, 2 reseñas');
    const list = within(section).getByRole('list', { name: text.listLabel });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Ana de prueba');
    expect(items[0]).toHaveTextContent('Muy clara');
    expect(within(items[0] as HTMLElement).getByRole('img', { name: '5 de 5' })).toBeVisible();
    expect(items[0]).toHaveTextContent('10 de enero de 2027');
    // Sin permiso de reseñar no hay botón para escribir
    expect(within(section).queryByRole('button')).toBeNull();
  });

  it('sin reseñas y sin acceso, la sección no se pinta', async () => {
    const mineSpy = vi.fn(() => Promise.resolve(mine()));
    renderReviews({ loadReviews: () => Promise.resolve(none), loadMine: mineSpy });
    await waitFor(() => {
      expect(mineSpy).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: text.title })).toBeNull();
    });
    expect(screen.queryByText(text.title)).toBeNull();
  });

  it('sin reseñas pero con acceso, sale el botón, y el formulario vive en un cajón', async () => {
    renderReviews({
      loadReviews: () => Promise.resolve(none),
      loadMine: () => Promise.resolve(mine({ canReview: true })),
    });
    const section = await screen.findByRole('region', { name: text.title });
    expect(within(section).queryByRole('list')).toBeNull();
    const button = within(section).getByRole('button', { name: drawer.open });
    expect(screen.queryByRole('form')).toBeNull();
    const user = userEvent.setup();
    expect(await openForm(user)).toBeVisible();
    // Al cerrarlo sin guardar el foco vuelve al botón
    await user.click(screen.getByRole('button', { name: drawer.close }));
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('con una falla al leer las reseñas y sin acceso no pinta nada', async () => {
    renderReviews({
      loadReviews: () => Promise.resolve({ ok: false, reason: 'failed' }),
      loadMine: () => Promise.resolve({ ok: false, reason: 'unauthorized' }),
    });
    await waitFor(() => {
      expect(screen.queryByRole('region')).toBeNull();
    });
  });

  it('quien tiene acceso deja su reseña, con la calificación y el texto', async () => {
    const save = vi.fn(() => Promise.resolve({ ok: true as const }));
    const user = userEvent.setup();
    renderReviews({ loadMine: () => Promise.resolve(mine({ canReview: true })), save });
    const form = await openForm(user);
    // Sin calificación no se manda
    await user.click(within(form).getByRole('button', { name: text.submit }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(text.pickRating);
    expect(save).not.toHaveBeenCalled();
    await user.click(within(form).getByRole('radio', { name: '4' }));
    await user.type(
      within(form).getByRole('textbox', { name: text.bodyLabel }),
      '  Me sirvió mucho ',
    );
    await user.click(within(form).getByRole('button', { name: text.submit }));
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith(IDS.subject, 4, 'Me sirvió mucho');
    });
    expect((await screen.findAllByRole('status')).some((el) => el.textContent === text.saved)).toBe(
      true,
    );
  });

  it('al guardar no se desmonta la sección, el aviso queda en su lugar y el foco pasa a él', async () => {
    let release: (value: PublicReviewsResult) => void = () => undefined;
    const loadReviews = vi
      .fn<() => Promise<PublicReviewsResult>>()
      .mockResolvedValueOnce(two)
      .mockImplementationOnce(
        () =>
          new Promise<PublicReviewsResult>((resolve) => {
            release = resolve;
          }),
      );
    const user = userEvent.setup();
    renderReviews({
      loadReviews,
      loadMine: () => Promise.resolve(mine({ canReview: true })),
    });
    const section = await screen.findByRole('region', { name: text.title });
    const status = screen.getAllByRole('status')[0] as HTMLElement;
    const form = await openForm(user);
    await user.click(within(form).getByRole('radio', { name: '4' }));
    await user.click(within(form).getByRole('button', { name: text.submit }));
    // La lectura nueva sigue pendiente. El cajón se cerró, la sección no se desmontó y el mismo aviso tiene el foco y el texto
    await waitFor(() => {
      expect(status).toHaveTextContent(text.saved);
    });
    expect(section.isConnected).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getAllByRole('status')[0]).toBe(status);
    expect(document.activeElement).toBe(status);
    release(two);
    await waitFor(() => {
      expect(loadReviews).toHaveBeenCalledTimes(2);
    });
    expect(document.activeElement).toBe(status);
    expect(status).toHaveTextContent(text.saved);
  });

  it('quien ya reseñó edita la suya con lo que había', async () => {
    const save = vi.fn(() => Promise.resolve({ ok: true as const }));
    const user = userEvent.setup();
    renderReviews({
      loadMine: () => Promise.resolve(mine({ canReview: true, rating: 3, body: 'Regular' })),
      save,
    });
    const form = await openForm(user, true);
    expect(within(form).getByRole('radio', { name: /3/ })).toBeChecked();
    expect(within(form).getByRole('textbox', { name: text.bodyLabel })).toHaveValue('Regular');
    await user.click(within(form).getByRole('radio', { name: '5' }));
    await user.click(within(form).getByRole('button', { name: text.submitEdit }));
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith(IDS.subject, 5, 'Regular');
    });
  });

  it('un fallo al guardar se dice en español', async () => {
    const user = userEvent.setup();
    renderReviews({
      loadMine: () => Promise.resolve(mine({ canReview: true })),
      save: () => Promise.resolve({ ok: false, reason: 'no_access' }),
    });
    const form = await openForm(user);
    await user.click(within(form).getByRole('radio', { name: '2' }));
    await user.click(within(form).getByRole('button', { name: text.submit }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(text.failures.no_access);
  });

  it('avisa cuando solo se muestran las más recientes', async () => {
    renderReviews({
      loadReviews: () =>
        Promise.resolve({
          ok: true,
          reviews: {
            average: 4,
            count: 30,
            reviews: [
              { rating: 4, body: '', updatedAt: '2027-01-10T12:00:00.000Z', displayName: 'Alumno' },
            ],
          },
        }),
    });
    expect(await screen.findByText(text.onlyLatest(1, 30))).toBeVisible();
  });
});

describe('Ficha de la materia con la bandera', () => {
  const renderSubject = (
    reviewsEnabled: boolean,
    loadReviews = vi.fn(() => Promise.resolve(two)),
  ) => {
    render(
      <MemoryRouter>
        <SubjectScreen
          subjectSlug="materia-de-prueba"
          loadCatalog={() => Promise.resolve({ ok: true, catalog: CATALOG })}
          loadAccess={() => Promise.resolve({ ok: true, access: [] })}
          now={() => NOW}
          reviewsEnabled={reviewsEnabled}
          reviewLoaders={{ loadReviews, loadMine: () => Promise.resolve(mine()) }}
        />
      </MemoryRouter>,
    );
    return loadReviews;
  };

  it('prendida, pide las reseñas de la materia y las pinta', async () => {
    const load = renderSubject(true);
    expect(await screen.findByRole('region', { name: text.title })).toBeVisible();
    expect(load).toHaveBeenCalledWith(IDS.subject);
  });

  it('apagada, no pide nada ni pinta la sección', async () => {
    const load = renderSubject(false);
    await screen.findByRole('heading', { name: 'Unidades del curso' });
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText(text.title)).toBeNull();
  });
});
