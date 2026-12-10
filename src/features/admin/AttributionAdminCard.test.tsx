// @vitest-environment jsdom
// Tarjeta de atribución del admin (E1). Promotores con sus tasas, atribución con promotor raíz, alta y baja
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { AttributionAdminCard } from './AttributionAdminCard';

const USER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ME = 'a1111111-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const text = referralsLaneText.admin;

const rpc = vi.fn();
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve({ rpc }) };
});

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

const userRow = (patch: Record<string, unknown> = {}) => ({
  user_id: USER,
  alias: 'Lucía',
  email: 'lucia@ejemplo.mx',
  role: 'student',
  plan: 'free',
  created_at: '2026-11-01T00:00:00Z',
  total: 1,
  ...patch,
});

function answer(
  promoters: unknown[] = [promoterRow()],
  rows: unknown[] = [attributionRow],
  users: unknown[] = [userRow()],
) {
  rpc.mockImplementation((name: string) => {
    if (name === 'admin_list_users') return Promise.resolve({ data: users, error: null });
    if (name === 'admin_list_promoters') return Promise.resolve({ data: promoters, error: null });
    if (name === 'admin_list_attribution') return Promise.resolve({ data: rows, error: null });
    return Promise.resolve({ data: name === 'admin_revoke_promoter' ? true : null, error: null });
  });
}

beforeEach(() => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: ME, email: 'yo@ejemplo.mx', role: 'admin', alias: null },
    },
  });
});

afterEach(() => {
  cleanup();
  rpc.mockReset();
  useCloud.setState({ state: { status: 'off' } });
});

/** Busca por correo y elige la primera cuenta que salga */
async function findAndPick(email: string, name: string) {
  fireEvent.change(await screen.findByLabelText(text.form.emailLabel), {
    target: { value: email },
  });
  fireEvent.click(screen.getByText(text.form.search));
  fireEvent.click(await screen.findByLabelText(text.form.pickLabel(name)));
}

describe('AttributionAdminCard', () => {
  it('muestra las tasas de la fila y el promotor raíz de cada alumno', async () => {
    answer();
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.pct(20))).toBeInTheDocument();
    expect(screen.getByText(text.pct(10))).toBeInTheDocument();
    expect(await screen.findByText('Alumna')).toBeInTheDocument();
    expect(screen.getAllByText('Promotora').length).toBeGreaterThanOrEqual(3);
  });

  it('busca por correo, muestra alias y correo sin el identificador y da de alta sin mandar tasas', async () => {
    answer([], []);
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    await findAndPick('lucia@', 'Lucía');
    expect(rpc).toHaveBeenCalledWith('admin_list_users', {
      p_query: 'lucia@',
      p_role: null,
      p_limit: 25,
      p_offset: 0,
    });
    expect(screen.getByText('lucia@ejemplo.mx')).toBeInTheDocument();
    expect(screen.queryByText(USER)).toBeNull();
    expect(screen.getByText(text.form.picked('Lucía (lucia@ejemplo.mx)'))).toBeInTheDocument();
    fireEvent.click(screen.getByText(text.form.submit));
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

  it('sin cuentas con ese correo lo dice, y sin elegir cuenta no deja dar de alta', async () => {
    answer([], [], []);
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.form.submit)).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.form.emailLabel), {
      target: { value: 'nadie@ejemplo.mx' },
    });
    fireEvent.click(screen.getByText(text.form.search));
    expect(await screen.findByText(text.form.noResults)).toBeInTheDocument();
    expect(screen.getByText(text.form.submit)).toBeDisabled();
  });

  it('no busca con el correo vacío', async () => {
    answer([], []);
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText(text.form.search));
    expect(await screen.findByText(text.form.emptyEmail)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('admin_list_users', expect.anything());
  });

  it('avisa si la cuenta elegida es la del propio admin y no deja darla de alta', async () => {
    answer([], [], [userRow({ user_id: ME, alias: 'Yo', email: 'yo@ejemplo.mx' })]);
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    await findAndPick('yo@', 'Yo');
    expect(await screen.findByText(text.form.self)).toBeInTheDocument();
    expect(screen.getByText(text.form.submit)).toBeDisabled();
    expect(rpc).not.toHaveBeenCalledWith('admin_set_promoter', expect.anything());
  });

  it('valida las tasas como el servidor, junto al campo y con el botón apagado', async () => {
    answer([], []);
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    await findAndPick('lucia@', 'Lucía');
    const submit = screen.getByText(text.form.submit);
    expect(submit).toBeEnabled();
    const direct = screen.getByLabelText(text.form.directLabel);
    const second = screen.getByLabelText(text.form.secondLabel);
    fireEvent.change(direct, { target: { value: '31' } });
    expect(await screen.findByText(text.form.directRange)).toBeInTheDocument();
    expect(direct).toHaveAttribute('aria-invalid', 'true');
    expect(direct).toHaveAccessibleDescription(new RegExp(text.form.directRange));
    expect(submit).toBeDisabled();
    fireEvent.change(direct, { target: { value: '30' } });
    fireEvent.change(second, { target: { value: '21' } });
    expect(await screen.findByText(text.form.secondRange)).toBeInTheDocument();
    expect(second).toHaveAttribute('aria-invalid', 'true');
    expect(submit).toBeDisabled();
    fireEvent.change(direct, { target: { value: '10' } });
    fireEvent.change(second, { target: { value: '15' } });
    expect(await screen.findByText(text.form.secondAboveDirect)).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.change(direct, { target: { value: 'abc' } });
    expect(await screen.findByText(text.form.rateNumber)).toBeInTheDocument();
    fireEvent.change(direct, { target: { value: '25' } });
    fireEvent.change(second, { target: { value: '12,5' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_set_promoter', {
        p_user: USER,
        p_direct_pct: 25,
        p_second_pct: 12.5,
        p_note: null,
      });
    });
  });

  it('da de baja a un promotor vigente y no ofrece la baja a uno que ya lo está', async () => {
    answer(
      [
        promoterRow(),
        promoterRow({ user_id: 'otro', alias: 'Baja', revoked_at: '2026-12-03T00:00:00Z' }),
      ],
      [],
    );
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: text.revokeLabel('Promotora') }));
    // Pide confirmar y un motivo antes de llamar
    expect(rpc).not.toHaveBeenCalledWith('admin_revoke_promoter', expect.anything());
    expect(screen.getByRole('alertdialog')).toHaveTextContent(text.revokeBody('Promotora'));
    fireEvent.click(screen.getByRole('button', { name: text.revokeConfirm }));
    expect(await screen.findByText(text.revokeReasonNeeded)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.revokeReasonLabel), {
      target: { value: 'Ya no promueve' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.revokeConfirm }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('admin_revoke_promoter', {
        p_user: USER,
        p_note: 'Ya no promueve',
      });
    });
    expect(screen.queryByRole('button', { name: text.revokeLabel('Baja') })).toBeNull();
  });

  it('un error de permisos se dice y deja reintentar', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    render(
      <MemoryRouter>
        <AttributionAdminCard />
      </MemoryRouter>,
    );
    expect((await screen.findAllByText(text.failed.not_admin)).length).toBeGreaterThan(0);
  });
});
