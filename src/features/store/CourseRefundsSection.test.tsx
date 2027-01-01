// @vitest-environment jsdom
// Devoluciones en Mis cursos. El botón solo sale cuando el servidor dice que se puede, con confirmación y motivo
import {
  cleanup,
  fireEvent,
  render as renderBare,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyCourseRefund, MyCourseRefundsResult } from '@/data/catalog/courseRefunds';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { CourseRefundsSection } from './CourseRefundsSection';

afterEach(cleanup);
const render = (ui: ReactElement) => renderBare(<MemoryRouter>{ui}</MemoryRouter>);
const text = commerceLaneText.refunds;

const row = (patch: Partial<MyCourseRefund> = {}): MyCourseRefund => ({
  orderId: '11111111-1111-4111-8111-111111111111',
  title: 'Mediastino',
  chargedMxn: 120,
  paidAt: '2027-01-12T12:00:00Z',
  orderStatus: 'paid',
  requestId: null,
  requestStatus: null,
  resolutionNote: null,
  canRequest: true,
  reason: null,
  deadlineOn: '2027-01-19',
  ...patch,
});
const loaded =
  (refunds: MyCourseRefund[]): (() => Promise<MyCourseRefundsResult>) =>
  () =>
    Promise.resolve({ ok: true, refunds });

describe('Devoluciones en Mis cursos', () => {
  it('una compra cubierta con créditos avisa que regresan créditos y no dinero', async () => {
    render(<CourseRefundsSection loadRefunds={loaded([row({ chargedMxn: 0 })])} />);
    fireEvent.click(await screen.findByRole('button', { name: text.askFor('Mediastino') }));
    expect(screen.getByText(text.confirmBodyCredits)).toBeInTheDocument();
    expect(screen.queryByText(text.confirmBody)).toBeNull();
  });

  it('ofrece pedir la devolución solo cuando el servidor lo permite', async () => {
    render(
      <CourseRefundsSection
        loadRefunds={loaded([
          row(),
          row({
            orderId: '22222222-2222-4222-8222-222222222222',
            title: 'Faringe',
            canRequest: false,
            reason: 'outside_window',
          }),
        ])}
      />,
    );
    expect(
      await screen.findByRole('button', { name: text.askFor('Mediastino') }),
    ).toBeInTheDocument();
    // Una compra fuera de plazo no tiene botón ni aparece en la lista
    expect(screen.queryByText('Faringe')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('pide confirmación y motivo, y manda la solicitud', async () => {
    const request = vi.fn(() => Promise.resolve({ ok: true as const }));
    render(<CourseRefundsSection loadRefunds={loaded([row()])} requestRefund={request} />);
    fireEvent.click(await screen.findByRole('button', { name: text.askFor('Mediastino') }));
    expect(screen.getByText(text.confirmBody)).toBeInTheDocument();
    // Sin motivo no se manda
    fireEvent.click(screen.getByRole('button', { name: text.send }));
    expect(request).not.toHaveBeenCalled();
    expect(await screen.findByText(text.failures.invalid_reason)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.reasonLabel), {
      target: { value: 'Me equivoqué' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.send }));
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', 'Me equivoqué');
    });
    expect(await screen.findByText(text.sent)).toBeInTheDocument();
    // El botón que abrió el cajón ya no está. El foco va al aviso
    await waitFor(() => {
      expect(screen.getByText(text.sent)).toHaveFocus();
    });
  });

  it('muestra el error del servidor y deja volver a intentar', async () => {
    const request = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'outside_window' as const }),
    );
    render(<CourseRefundsSection loadRefunds={loaded([row()])} requestRefund={request} />);
    fireEvent.click(await screen.findByRole('button', { name: text.askFor('Mediastino') }));
    fireEvent.change(screen.getByLabelText(text.reasonLabel), { target: { value: 'Tarde' } });
    fireEvent.click(screen.getByRole('button', { name: text.send }));
    expect(await screen.findByText(text.blocked.outside_window)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.send })).toBeEnabled();
  });

  it('muestra el estado de la solicitud y el motivo si se rechazó', async () => {
    render(
      <CourseRefundsSection
        loadRefunds={loaded([
          row({
            canRequest: false,
            reason: 'already_requested',
            requestStatus: 'rejected',
            resolutionNote: 'Ya la viste completa',
          }),
          row({
            orderId: '33333333-3333-4333-8333-333333333333',
            title: 'Otra',
            canRequest: false,
            requestStatus: 'requested',
          }),
        ])}
      />,
    );
    expect(await screen.findByText(text.status.rejected)).toBeInTheDocument();
    expect(screen.getByText(text.rejectedWhy('Ya la viste completa'))).toBeInTheDocument();
    expect(screen.getByText(text.status.requested)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.ask })).toBeNull();
  });

  it('no muestra nada sin compras devolvibles, sin sesión o mientras carga', async () => {
    const { container, rerender } = render(<CourseRefundsSection loadRefunds={loaded([])} />);
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    rerender(
      <CourseRefundsSection
        loadRefunds={() => Promise.resolve({ ok: false, reason: 'unauthorized' })}
      />,
    );
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('un fallo de carga ofrece reintentar', async () => {
    render(
      <CourseRefundsSection loadRefunds={() => Promise.resolve({ ok: false, reason: 'failed' })} />,
    );
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
  });
});

describe('Devoluciones, con el formulario abierto', () => {
  it('sigue visible la fecha límite y el enlace a la política', async () => {
    render(<CourseRefundsSection loadRefunds={loaded([row()])} />);
    fireEvent.click(await screen.findByRole('button', { name: text.askFor('Mediastino') }));
    const drawer = screen.getByRole('dialog', { name: text.ask });
    expect(within(drawer).getByText(/Puedes pedir la devolución hasta el/)).toBeInTheDocument();
    expect(
      within(drawer).getByRole('link', { name: commerceLaneText.purchase.refundLink }),
    ).toHaveAttribute('href', '/devoluciones');
  });
});
