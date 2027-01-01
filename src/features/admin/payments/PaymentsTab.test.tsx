// @vitest-environment jsdom
// Pagos, la pestaña de Ventas. El cambio entre instructores y promotores, el lado en la dirección y lo que se ve mientras el
// servidor no tiene el reporte ni el libro. Sin nube
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { PaymentsTab } from './PaymentsTab';

vi.setConfig({ testTimeout: 30_000 });
const answers = vi.hoisted((): { report: unknown; ledger: unknown } => ({
  report: null,
  ledger: null,
}));
vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve(null) };
});
vi.mock('@/data/admin/royalty/royaltyReport', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, royaltyReportApi: { report: () => Promise.resolve(answers.report) } };
});
vi.mock('@/data/admin/royalty/payoutLedger', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, payoutLedgerApi: { balance: () => Promise.resolve(answers.ledger) } };
});

const missing = { ok: false, reason: 'unknown', message: 'server_update_needed' };
const text = panelsLaneText.courseAdmin.payments;
const promotersTitle = boardsText.admin.panels.commissions.title;

beforeEach(() => {
  answers.report = missing;
  answers.ledger = missing;
});
afterEach(cleanup);

function Where() {
  return <output>{useLocation().search}</output>;
}
const mount = (search = '?tab=pagos') =>
  render(
    <MemoryRouter initialEntries={[`/admin/ventas${search}`]}>
      <PaymentsTab />
      <Where />
      <Link to="/admin/ventas?tab=pagos">Pagos desde el buscador</Link>
      <Link to="/admin/ventas?tab=compras">Otra pestaña</Link>
    </MemoryRouter>,
  );

describe('PaymentsTab', () => {
  it('sin el reporte ni el libro en el servidor lo dice sin alarma, y la regalía sigue a la mano', async () => {
    mount();
    expect(await screen.findByText(royaltyTaxesText.report.unavailable)).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.getByRole('button', { name: royaltyTaxesText.platform.title })).toBeVisible();
    expect(screen.queryByRole('button', { name: royaltyTaxesText.report.csv })).toBeNull();
    expect(screen.queryByRole('button', { name: royaltyTaxesText.taxes.title })).toBeNull();
    expect(screen.queryByRole('button', { name: royaltyTaxesText.ledger.payoutsTitle })).toBeNull();
  });

  it('con el reporte y sin el libro, solo el libro dice que falta', async () => {
    answers.report = { ok: false, reason: 'network' };
    mount();
    expect(await screen.findByText(royaltyTaxesText.ledger.unavailable)).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.queryByText(royaltyTaxesText.report.unavailable)).toBeNull();
  });

  it('abre en los instructores y al pasar a los promotores lo deja en la dirección', async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.queryByRole('heading', { name: promotersTitle })).toBeNull();
    await user.click(screen.getByRole('button', { name: text.promoters }));
    expect(await screen.findByRole('heading', { name: promotersTitle })).toBeVisible();
    expect(screen.getByText('?tab=pagos&de=promotores')).toBeVisible();
    // Lo de los instructores queda puesto y escondido
    expect(screen.getByText(royaltyTaxesText.report.title)).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: text.instructors }));
    expect(screen.getByText('?tab=pagos')).toBeVisible();
    expect(screen.getByText(royaltyTaxesText.report.title)).toBeVisible();
  });

  it('un enlace sin lado regresa a los instructores, y otra pestaña no cambia el que se veía', async () => {
    const user = userEvent.setup();
    mount('?tab=pagos&de=promotores');
    const promoters = screen.getByRole('button', { name: text.promoters });
    await user.click(screen.getByRole('link', { name: 'Otra pestaña' }));
    expect(promoters).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('link', { name: 'Pagos desde el buscador' }));
    expect(screen.getByRole('button', { name: text.instructors })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await screen.findByText(royaltyTaxesText.report.title)).toBeVisible();
  });

  it('un enlace puede abrir directo el lado de los promotores', async () => {
    mount('?tab=pagos&de=promotores');
    expect(await screen.findByRole('heading', { name: promotersTitle })).toBeVisible();
    expect(screen.getByRole('button', { name: text.promoters })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
