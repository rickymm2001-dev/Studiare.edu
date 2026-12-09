// @vitest-environment jsdom
// Tarjeta de atribución del admin (E1). Promotores con sus tasas, atribución con promotor raíz, alta y baja
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { AttributionAdminCard } from './AttributionAdminCard';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const text = referralsLaneText.admin;

const rpc = vi.fn();
vi.mock('@/data/cloud/client', () => ({
  loadCloud: () => Promise.resolve({ rpc }),
}));

const promoterRow = (patch: Record<string, unknown> = {}) => ({
  user_id: USER,
  alias: 'Promotora',
  email: null,
  direct_pct: '20.00',
  second_pct: '10.00',
  since: '2026-12-01T00:00:00Z',
  revoked_at: null,
  students: 3,
  ...patch,
});
const attributionRow = {
  user_id: 'u1',
  alias: 'Alumna',
  email: null,
  source: 'link',
  reason: null,
  inviter_id: USER,
  inviter_alias: 'Promotora',
  root_promoter_id: USER,
  root_alias: 'Promotora',
  created_at: '2026-12-02T00:00:00Z',
};

function answer(promoters: unknown[] = [promoterRow()], rows: unknown[] = [attributionRow]) {
  rpc.mockImplementation((name: string) => {
    if (name === 'admin_list_promoters') return Promise.resolve({ data: promoters, error: null });
    if (name === 'admin_list_attribution') return Promise.resolve({ data: rows, error: null });
    return Promise.resolve({ data: name === 'admin_revoke_promoter' ? true : null, error: null });
  });
}

afterEach(() => {
  cleanup();
  rpc.mockReset();
});

describe('AttributionAdminCard', () => {
  it('muestra las tasas de la fila y el promotor raíz de cada alumno', async () => {
    answer();
    render(<AttributionAdminCard />);
    expect(await screen.findByText(text.pct(20))).toBeInTheDocument();
    expect(screen.getByText(text.pct(10))).toBeInTheDocument();
    expect(await screen.findByText('Alumna')).toBeInTheDocument();
    expect(screen.getAllByText('Promotora').length).toBeGreaterThanOrEqual(3);
  });

  it('da de alta sin mandar tasas si no se escribieron', async () => {
    answer([], []);
    render(<AttributionAdminCard />);
    fireEvent.change(await screen.findByLabelText(text.form.userLabel), {
      target: { value: USER },
    });
    fireEvent.click(screen.getByRole('button', { name: text.form.submit }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_set_promoter', {
        p_user: USER,
        p_direct_pct: null,
        p_second_pct: null,
        p_note: null,
      });
    });
    expect(await screen.findByText(text.form.saved)).toBeInTheDocument();
  });

  it('no manda un identificador mal escrito ni una tasa fuera de rango', async () => {
    answer([], []);
    render(<AttributionAdminCard />);
    const user = await screen.findByLabelText(text.form.userLabel);
    fireEvent.change(user, { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: text.form.submit }));
    expect(await screen.findByText(text.form.invalidUser)).toBeInTheDocument();
    fireEvent.change(user, { target: { value: USER } });
    fireEvent.change(screen.getByLabelText(text.form.directLabel), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: text.form.submit }));
    expect(await screen.findByText(text.form.failed)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('admin_set_promoter', expect.anything());
  });

  it('da de baja a un promotor vigente y no ofrece la baja a uno que ya lo está', async () => {
    answer(
      [
        promoterRow(),
        promoterRow({ user_id: 'otro', alias: 'Baja', revoked_at: '2026-12-03T00:00:00Z' }),
      ],
      [],
    );
    render(<AttributionAdminCard />);
    fireEvent.click(await screen.findByRole('button', { name: text.revokeLabel('Promotora') }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_revoke_promoter', { p_user: USER, p_note: null });
    });
    expect(screen.queryByRole('button', { name: text.revokeLabel('Baja') })).toBeNull();
  });

  it('un error de permisos se dice y deja reintentar', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    render(<AttributionAdminCard />);
    expect((await screen.findAllByText(text.failed.not_admin)).length).toBeGreaterThan(0);
  });
});
