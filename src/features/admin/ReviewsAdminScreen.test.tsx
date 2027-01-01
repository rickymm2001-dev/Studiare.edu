// @vitest-environment jsdom
// Reseñas del admin (G3). Lista, esconder con motivo, mostrar y bandera apagada
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, ok } from './courseAdminFakeApi';
import { ReviewsAdminScreen } from './ReviewsAdminScreen';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const AT = '2027-03-10T12:00:00.000Z';
const REVIEW = (patch: object = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  subjectId: '22222222-2222-4222-8222-222222222222',
  subjectTitle: 'Materia de prueba',
  rating: 2,
  body: 'Comentario de prueba',
  authorAlias: 'Ana',
  createdAt: AT,
  updatedAt: AT,
  hiddenAt: null,
  hiddenReason: null,
  ...patch,
});

const renderScreen = (api: ReturnType<typeof fakeApi>, enabled = true) =>
  render(
    <MemoryRouter>
      <ReviewsAdminScreen api={api} enabled={enabled} />
    </MemoryRouter>,
  );

describe('ReviewsAdminScreen', () => {
  it('lista las reseñas con su autor y calificación, sin correos', async () => {
    const api = fakeApi({ listReviews: () => Promise.resolve(ok({ rows: [REVIEW()], total: 1 })) });
    renderScreen(api);
    expect(await screen.findByText('Comentario de prueba')).toBeInTheDocument();
    expect(screen.getByText('Materia de prueba')).toBeInTheDocument();
    expect(screen.getByText('2 de 5')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '2 estrellas' })).toBeInTheDocument();
    expect(screen.getByText(/Ana, /)).toBeInTheDocument();
    expect(api.listReviews).toHaveBeenCalledWith({ status: 'all', page: 0 });
  });

  it('esconde pidiendo un motivo de 3 a 300 letras', async () => {
    let hidden = false;
    const api = fakeApi({
      listReviews: () =>
        Promise.resolve(
          ok({
            rows: [REVIEW(hidden ? { hiddenAt: AT, hiddenReason: 'Lenguaje ofensivo' } : {})],
            total: 1,
          }),
        ),
      setReviewHidden: () => {
        hidden = true;
        return Promise.resolve(ok(true));
      },
    });
    const user = userEvent.setup();
    renderScreen(api);
    await user.click(
      await screen.findByRole('button', { name: 'Esconder la reseña de Ana en Materia de prueba' }),
    );
    // Sin motivo no se manda
    await user.click(screen.getByRole('button', { name: 'Sí, esconder' }));
    expect(await screen.findByText('Escribe el motivo, de 3 a 300 letras.')).toBeInTheDocument();
    expect(api.setReviewHidden).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Motivo'), 'Lenguaje ofensivo');
    await user.click(screen.getByRole('button', { name: 'Sí, esconder' }));
    await waitFor(() => {
      expect(api.setReviewHidden).toHaveBeenCalledWith(REVIEW().id, true, 'Lenguaje ofensivo');
    });
    expect(await screen.findByText('La reseña quedó escondida.')).toBeInTheDocument();
    expect(await screen.findByText(/Motivo, Lenguaje ofensivo/)).toBeInTheDocument();
  });

  it('muestra otra vez una escondida', async () => {
    const api = fakeApi({
      listReviews: () =>
        Promise.resolve(
          ok({ rows: [REVIEW({ hiddenAt: AT, hiddenReason: 'Lenguaje ofensivo' })], total: 1 }),
        ),
    });
    const user = userEvent.setup();
    renderScreen(api);
    await user.click(
      await screen.findByRole('button', {
        name: 'Mostrar otra vez la reseña de Ana en Materia de prueba',
      }),
    );
    await waitFor(() => {
      expect(api.setReviewHidden).toHaveBeenCalledWith(REVIEW().id, false, null);
    });
    expect(await screen.findByText('La reseña se muestra otra vez.')).toBeInTheDocument();
  });

  it('cambiar el filtro vuelve a pedir desde la primera página', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    renderScreen(api);
    await screen.findByText('No hay reseñas en esta lista.');
    await user.click(screen.getByRole('button', { name: 'Escondidas' }));
    await waitFor(() => {
      expect(api.listReviews).toHaveBeenLastCalledWith({ status: 'hidden', page: 0 });
    });
  });

  it('con la bandera apagada no pinta ni pide nada', () => {
    const api = fakeApi();
    const { container } = renderScreen(api, false);
    expect(container).toBeEmptyDOMElement();
    expect(api.listReviews).not.toHaveBeenCalled();
  });
});
