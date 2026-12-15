// @vitest-environment jsdom
// Registro anticipado del admin. Conteos, tabla, baja con confirmación y descarga del CSV
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WaitlistAdminApi } from '@/data/waitlist/api';
import type { WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { WaitlistAdminScreen } from './WaitlistAdminScreen';

vi.mock('./downloadTextFile', () => ({ downloadTextFile: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const copy = waitlistLaneText.admin;
const entry = (n: number, patch: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  slug: 'investigacion',
  name: `Persona ${String(n)}`,
  email: `p${String(n)}@ejemplo.mx`,
  interest: 'thesis',
  interestOther: null,
  stage: 'clinical',
  semester: null,
  university: null,
  specialty: null,
  specialtyOther: null,
  referralCode: null,
  discountPct: 20,
  discountDays: 14,
  createdAt: '2027-01-10T12:00:00.000Z',
  ...patch,
});

function fakeApi(patch: Partial<WaitlistAdminApi> = {}): WaitlistAdminApi {
  return {
    list: () =>
      Promise.resolve({
        ok: true,
        value: [
          entry(1, { semester: 5, university: 'UADY', specialty: 'pediatrics' }),
          entry(2, { interest: 'other', interestOther: 'Congreso', stage: null }),
        ],
      }),
    counts: () =>
      Promise.resolve({
        ok: true,
        value: { total: 2, byInterest: { thesis: 1, other: 1 }, byStage: { clinical: 1, none: 1 } },
      }),
    remove: () => Promise.resolve({ ok: true, value: true }),
    listAll: () => Promise.resolve({ ok: true, value: [entry(1)] }),
    ...patch,
  };
}

describe('WaitlistAdminScreen', () => {
  it('muestra los conteos por interés y por etapa y la tabla', async () => {
    render(<WaitlistAdminScreen api={fakeApi()} />);
    expect(await screen.findByText(copy.total(2))).toBeVisible();
    const interest = screen.getByRole('region', { name: copy.byInterest });
    expect(
      within(interest).getByText(waitlistLaneText.interests.thesis).nextElementSibling,
    ).toHaveTextContent('1');
    // Lo que nadie contestó no se lista
    expect(within(interest).queryByText(waitlistLaneText.interests.residency_cv)).toBeNull();
    const stage = screen.getByRole('region', { name: copy.byStage });
    expect(within(stage).getByText(copy.noStage).nextElementSibling).toHaveTextContent('1');
    // Sin matchMedia (jsdom) la lista se pinta como en el teléfono, en tarjetas
    const list = await screen.findByRole('list', { name: copy.tableLabel });
    expect(within(list).getByText('p1@ejemplo.mx')).toBeVisible();
    expect(within(list).getByText('Congreso')).toBeVisible();
    expect(within(list).getByText('UADY')).toBeVisible();
    expect(within(list).getByText(waitlistLaneText.specialties.pediatrics)).toBeVisible();
  });

  it('sin registros lo dice', async () => {
    render(
      <WaitlistAdminScreen
        api={fakeApi({
          list: () => Promise.resolve({ ok: true, value: [] }),
          counts: () =>
            Promise.resolve({ ok: true, value: { total: 0, byInterest: {}, byStage: {} } }),
        })}
      />,
    );
    expect(await screen.findByText(copy.empty)).toBeVisible();
    expect(screen.queryByRole('group', { name: copy.countsLabel })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.csv })).toBeNull();
    expect(screen.queryByText(copy.description)).toBeNull();
  });

  it('un fallo se avisa con su reintento', async () => {
    render(
      <WaitlistAdminScreen
        api={fakeApi({ list: () => Promise.resolve({ ok: false, reason: 'not_admin' }) })}
      />,
    );
    expect(await screen.findByText(/no tiene permiso de administrador/i)).toBeVisible();
  });

  it('dar de baja pide confirmación, borra y recarga', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({ ok: true, value: true });
    render(<WaitlistAdminScreen api={fakeApi({ remove })} />);
    await user.click(await screen.findByRole('button', { name: `${copy.remove} p1@ejemplo.mx` }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.removeBody('p1@ejemplo.mx'));
    expect(dialog).toHaveTextContent('p1@ejemplo.mx');
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.removeConfirm }));
    await waitFor(() => {
      expect(remove).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
    });
    expect(await screen.findByText(copy.removed)).toBeVisible();
  });

  it('Descargar CSV arma el archivo con todos los registros y lo baja', async () => {
    const user = userEvent.setup();
    const { downloadTextFile } = await import('./downloadTextFile');
    render(<WaitlistAdminScreen api={fakeApi()} />);
    await user.click(await screen.findByRole('button', { name: copy.csv }));
    await waitFor(() => {
      expect(downloadTextFile).toHaveBeenCalledTimes(1);
    });
    const [name, content, type] = vi.mocked(downloadTextFile).mock.calls[0] ?? [];
    expect(name).toMatch(/^registro-anticipado-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(type).toBe('text/csv');
    expect(content).toContain('p1@ejemplo.mx');
    expect(await screen.findByText(copy.csvDone(1))).toBeVisible();
  });
});
