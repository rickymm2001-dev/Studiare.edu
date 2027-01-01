// @vitest-environment jsdom
// La regalía de la plataforma en su cajón de Pagos. Lee la vigente, pide confirmar, guarda con su propio botón y no pierde
// lo tecleado si falla o se cierra. Nombres y porcentajes de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { fail, ok } from '../courseAdminFakeApi';
import { RoyaltyDrawer } from './RoyaltyDrawer';

vi.setConfig({ testTimeout: 30_000 });
const asked = vi.hoisted(() => ({ secondFactor: vi.fn() }));
vi.mock('@/features/physician/secondFactor', () => ({ askSecondFactor: asked.secondFactor }));

const text = royaltyTaxesText.platform;
const fields = adminBoardText.royalty;
const closeLabel = panelsLaneText.courseAdmin.payments.close;
const SHARES = [
  { label: 'Parte A', pct: 6 },
  { label: 'Parte B', pct: 4 },
];

const fakeApi = (shares = SHARES) => ({
  royalty: vi.fn<SalesInsightsApi['royalty']>(() => Promise.resolve(ok(shares))),
  saveRoyalty: vi.fn<SalesInsightsApi['saveRoyalty']>(() => Promise.resolve(ok(true))),
});

beforeEach(() => {
  asked.secondFactor.mockReset();
});
afterEach(cleanup);

const row = () => screen.findByRole('button', { name: text.title });
const pct = (n: number) => screen.getByRole('textbox', { name: fields.pctOf(n) });

async function changeFirst(user: ReturnType<typeof userEvent.setup>, value: string) {
  await user.click(await row());
  await user.clear(pct(1));
  await user.type(pct(1), value);
  await user.click(screen.getByRole('button', { name: text.save }));
}

describe('RoyaltyDrawer', () => {
  it('dice cuánto se retiene y guarda solo después de confirmar', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    const onSaved = vi.fn();
    render(<RoyaltyDrawer api={api} onSaved={onSaved} />);
    expect(await screen.findByText(fields.total(10))).toBeVisible();
    await user.click(await row());
    expect(screen.getByRole('button', { name: text.save })).toBeDisabled();
    await user.clear(pct(1));
    await user.type(pct(1), '7,5');
    expect(screen.getByText(text.unsaved)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.save }));
    const dialog = screen.getByRole('alertdialog', { name: text.confirmTitle });
    expect(dialog).toHaveTextContent(`${text.confirmTotal(11.5)} ${text.confirmBody}`);
    expect(api.saveRoyalty).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: text.confirm }));
    expect(api.saveRoyalty).toHaveBeenCalledWith([
      { label: 'Parte A', pct: 7.5 },
      { label: 'Parte B', pct: 4 },
    ]);
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(text.saved);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.royalty).toHaveBeenCalledTimes(2);
  });

  it('si la lectura de después de guardar falla, se ve y se edita lo que aceptó el servidor', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.royalty.mockResolvedValueOnce(ok(SHARES)).mockResolvedValue(fail('network'));
    render(<RoyaltyDrawer api={api} onSaved={vi.fn()} />);
    await changeFirst(user, '8');
    await user.click(screen.getByRole('button', { name: text.confirm }));
    expect(await screen.findByText(fields.total(12))).toBeVisible();
    await waitFor(() => {
      expect(api.royalty).toHaveBeenCalledTimes(2);
    });
    await user.click(await row());
    expect(pct(1)).toHaveValue('8');
    expect(screen.getByRole('button', { name: text.save })).toBeDisabled();
  });

  it('con algo mal escrito dice qué y no pide confirmar', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    render(<RoyaltyDrawer api={api} onSaved={vi.fn()} />);
    await changeFirst(user, '97');
    expect(screen.getByRole('alert')).toHaveTextContent(fields.errors.total);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.saveRoyalty).not.toHaveBeenCalled();
  });

  it('sin segundo factor lo pide, deja la falla a la vista y conserva lo tecleado al cerrar', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.saveRoyalty.mockResolvedValue(fail('not_admin'));
    const onSaved = vi.fn();
    render(<RoyaltyDrawer api={api} onSaved={onSaved} />);
    await changeFirst(user, '8');
    await user.click(screen.getByRole('button', { name: text.confirm }));
    expect(await screen.findByText(panelsLaneText.courseAdmin.failed.not_admin)).toBeVisible();
    expect(asked.secondFactor).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    // El primer cierre quita la confirmación, el segundo el cajón
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: closeLabel }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(await row());
    expect(pct(1)).toHaveValue('8');
  });

  it('la primera vez avisa que cuenta también para las ventas anteriores', async () => {
    const user = userEvent.setup();
    render(<RoyaltyDrawer api={fakeApi([])} onSaved={vi.fn()} />);
    expect(await screen.findByText(fields.none)).toBeVisible();
    await user.click(await row());
    await user.click(screen.getByRole('button', { name: fields.add }));
    await user.type(screen.getByRole('textbox', { name: fields.nameOf(1) }), 'Parte A');
    await user.type(pct(1), '5');
    await user.click(screen.getByRole('button', { name: text.save }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(text.confirmFirst);
  });

  it('si no se pudo leer lo dice y deja reintentar, sin campos que guardar', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.royalty.mockResolvedValueOnce(fail('network'));
    render(<RoyaltyDrawer api={api} onSaved={vi.fn()} />);
    expect(await screen.findByText(text.unread)).toBeVisible();
    await user.click(await row());
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
    await user.click(screen.getByRole('button', { name: panelsLaneText.courseAdmin.retry }));
    expect(await screen.findByRole('textbox', { name: fields.pctOf(1) })).toHaveValue('6');
  });
});
