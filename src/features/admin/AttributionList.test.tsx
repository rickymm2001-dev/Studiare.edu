// @vitest-environment jsdom
// De dónde llegó cada alumno. La lista llega de 50 en 50, Ver más suma la página que sigue, el filtro deja a los
// alumnos de un promotor y el total solo sale si el servidor lo manda
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { AttributionList, type AttributionPromoter } from './AttributionList';

const text = referralsLaneText.admin;
const P1 = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const P2 = 'a1111111-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const rpc = vi.fn();
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve({ rpc }) };
});

const row = (index: number, patch: Record<string, unknown> = {}) => ({
  user_id: `u${String(index)}`,
  alias: `Alumna ${String(index)}`,
  email: null,
  source: 'link',
  reason: null,
  inviter_id: P1,
  inviter_alias: 'Ana Promotora',
  root_promoter_id: P1,
  root_alias: 'Ana Promotora',
  created_at: '2026-12-02T00:00:00Z',
  ...patch,
});

const rows = (from: number, count: number, patch: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, index) => row(from + index, patch));

const promoters: AttributionPromoter[] = [
  { userId: P1, alias: 'Ana Promotora', email: null, revokedAt: null },
  { userId: P2, alias: null, email: 'beto@x.mx', revokedAt: '2026-12-05T00:00:00Z' },
];

/** Contesta cada página según el offset y el promotor que pide la pantalla */
function answer(pages: (args: { p_offset: number; p_root: string | null }) => unknown[]) {
  rpc.mockImplementation((_name: string, args: { p_offset: number; p_root: string | null }) =>
    Promise.resolve({ data: pages(args), error: null }),
  );
}

const table = () => screen.findByRole('table', { name: text.attributionTitle });
const shownRows = async () => within(await table()).getAllByRole('row').length - 1;

afterEach(() => {
  cleanup();
  rpc.mockReset();
});

describe('AttributionList', () => {
  it('con menos de una página no ofrece Ver más ni filtro si nadie le dio promotores', async () => {
    answer(() => rows(1, 3));
    render(<AttributionList />);
    expect(await shownRows()).toBe(3);
    expect(screen.queryByRole('button', { name: text.more })).toBeNull();
    expect(screen.queryByLabelText(text.filterLabel)).toBeNull();
    // El servidor de hoy no manda el total, así que no se inventa
    expect(screen.queryByRole('status')).toBeNull();
    expect(rpc).toHaveBeenCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 0,
      p_root: null,
    });
  });

  it('Ver más pide la página que sigue y la suma a lo que ya se ve', async () => {
    answer(({ p_offset }) => (p_offset === 0 ? rows(1, 50) : rows(51, 20)));
    const user = userEvent.setup();
    render(<AttributionList />);
    expect(await shownRows()).toBe(50);
    await user.click(screen.getByRole('button', { name: text.more }));
    await waitFor(async () => {
      expect(await shownRows()).toBe(70);
    });
    expect(rpc).toHaveBeenLastCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 50,
      p_root: null,
    });
    expect(within(await table()).getByText('Alumna 1')).toBeInTheDocument();
    expect(within(await table()).getByText('Alumna 70')).toBeInTheDocument();
    // La segunda página no vino llena, ya no hay más que pedir
    expect(screen.queryByRole('button', { name: text.more })).toBeNull();
  });

  it('un renglón que llega repetido en la página siguiente no se pinta dos veces', async () => {
    answer(({ p_offset }) => (p_offset === 0 ? rows(1, 50) : rows(50, 3)));
    const user = userEvent.setup();
    render(<AttributionList />);
    expect(await shownRows()).toBe(50);
    await user.click(screen.getByRole('button', { name: text.more }));
    await waitFor(async () => {
      expect(await shownRows()).toBe(52);
    });
    expect(within(await table()).getAllByText('Alumna 50')).toHaveLength(1);
  });

  it('si la página siguiente falla lo dice, conserva lo que ya se veía y deja intentar otra vez', async () => {
    let fail = true;
    rpc.mockImplementation((_name: string, args: { p_offset: number }) => {
      if (args.p_offset === 0) return Promise.resolve({ data: rows(1, 50), error: null });
      return Promise.resolve(
        fail ? { data: null, error: { code: '28000' } } : { data: rows(51, 2), error: null },
      );
    });
    const user = userEvent.setup();
    render(<AttributionList />);
    expect(await shownRows()).toBe(50);
    await user.click(screen.getByRole('button', { name: text.more }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed.no_session);
    expect(await shownRows()).toBe(50);
    fail = false;
    await user.click(screen.getByRole('button', { name: text.more }));
    await waitFor(async () => {
      expect(await shownRows()).toBe(52);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('el filtro pide solo a los alumnos de ese promotor, desde el principio', async () => {
    answer(({ p_root }) =>
      p_root === P2 ? rows(100, 2, { root_promoter_id: P2, root_alias: 'Beto' }) : rows(1, 50),
    );
    const user = userEvent.setup();
    render(<AttributionList promoters={promoters} />);
    expect(await shownRows()).toBe(50);
    const filter = screen.getByLabelText(text.filterLabel);
    expect(within(filter).getByRole('option', { name: text.filterAll })).toBeInTheDocument();
    // Un promotor sin alias sale con su correo, y uno de baja lo dice
    expect(
      within(filter).getByRole('option', { name: text.filterRevoked('beto@x.mx') }),
    ).toBeInTheDocument();
    await user.selectOptions(filter, P2);
    await waitFor(async () => {
      expect(await shownRows()).toBe(2);
    });
    expect(rpc).toHaveBeenLastCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 0,
      p_root: P2,
    });
    expect(screen.queryByRole('button', { name: text.more })).toBeNull();
    // De vuelta a todos
    await user.selectOptions(filter, '');
    await waitFor(async () => {
      expect(await shownRows()).toBe(50);
    });
    expect(rpc).toHaveBeenLastCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 0,
      p_root: null,
    });
  });

  it('un promotor sin alumnos lo dice con el filtro a la vista', async () => {
    answer(({ p_root }) => (p_root === null ? rows(1, 2) : []));
    const user = userEvent.setup();
    render(<AttributionList promoters={promoters} />);
    expect(await shownRows()).toBe(2);
    await user.selectOptions(screen.getByLabelText(text.filterLabel), P1);
    expect(await screen.findByText(text.attributionEmptyFor)).toBeVisible();
    expect(screen.getByLabelText(text.filterLabel)).toBeVisible();
  });

  it('con el total del servidor dice cuántos se muestran y deja de ofrecer más al llegar', async () => {
    answer(({ p_offset }) =>
      p_offset === 0 ? rows(1, 50, { total: 100 }) : rows(51, 50, { total: 100 }),
    );
    const user = userEvent.setup();
    render(<AttributionList />);
    expect(await screen.findByText(text.shown(50, 100))).toBeVisible();
    expect(text.shown(50, 100)).toBe('Se muestran 50 de 100.');
    await user.click(screen.getByRole('button', { name: text.more }));
    expect(await screen.findByText(text.shown(100, 100))).toBeVisible();
    // La página vino llena, pero el total dice que ya no hay más
    expect(screen.queryByRole('button', { name: text.more })).toBeNull();
  });

  it('al cambiar reloadKey vuelve a leer desde el principio', async () => {
    answer(() => rows(1, 2));
    const view = render(<AttributionList reloadKey="0" />);
    expect(await shownRows()).toBe(2);
    view.rerender(<AttributionList reloadKey="1" />);
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledTimes(2);
    });
    expect(rpc).toHaveBeenLastCalledWith('admin_list_attribution', {
      p_limit: 50,
      p_offset: 0,
      p_root: null,
    });
  });

  it('una falla al cargar se dice y se reintenta', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    rpc.mockResolvedValue({ data: rows(1, 1), error: null });
    const user = userEvent.setup();
    render(<AttributionList />);
    expect(await screen.findByText(text.failed.not_admin)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await shownRows()).toBe(1);
  });
});
