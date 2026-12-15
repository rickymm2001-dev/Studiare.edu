// @vitest-environment jsdom
// Admin, devoluciones de cursos. Solicitudes con sus datos, aprobar y rechazar con motivo, devolver el dinero,
// transferencias pendientes, dinero fuera de lugar y excepciones
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyIncident, RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { CourseRefundsAdminScreen, type CourseRefundsApi } from './CourseRefundsAdminScreen';

afterEach(cleanup);
const show = (fake: CourseRefundsApi) =>
  render(
    <MemoryRouter>
      <CourseRefundsAdminScreen api={fake} />
    </MemoryRouter>,
  );
const text = commerceLaneText.refunds.admin;
const U = '11111111-1111-4111-8111-111111111111';

const request = (patch: Partial<RefundQueueRow> = {}): RefundQueueRow => ({
  requestId: U,
  orderId: U,
  status: 'requested',
  studentAlias: 'Ana',
  studentEmail: 'ana@x.mx',
  title: 'Mediastino',
  method: 'card',
  chargedMxn: 120,
  paidAt: '2027-01-12T12:00:00Z',
  requestedAt: '2027-01-13T12:00:00Z',
  requestReason: 'No la uso',
  isException: false,
  manualReview: false,
  reviewReasons: [],
  payout: null,
  resolutionNote: null,
  resolvedAt: null,
  stripeRefundId: null,
  transferReference: null,
  attempts: 0,
  orderStatus: 'paid',
  daysSincePaid: 1,
  watchedPercentAtRequest: 4,
  currentWatchedPercent: null,
  filesDownloaded: 0,
  currentEligible: true,
  currentReason: null,
  stale: false,
  refundingSince: null,
  ...patch,
});
const incident: MoneyIncident = {
  incidentId: 7,
  orderId: U,
  kind: 'paid_after_close',
  paymentIntent: 'pi_1',
  amountCents: 12000,
  studentAlias: 'Ana',
  createdAt: '2027-01-14T12:00:00Z',
};
const okAction = () => Promise.resolve({ ok: true as const, value: { ok: true } });

const api = (
  rows: RefundQueueRow[],
  incidents: MoneyIncident[] = [],
  patch: Partial<CourseRefundsApi> = {},
): CourseRefundsApi => ({
  loadQueue: () => Promise.resolve({ ok: true, value: rows }),
  loadIncidents: () => Promise.resolve({ ok: true, value: incidents }),
  resolve: vi.fn(okAction),
  send: vi.fn(() => Promise.resolve({ ok: true as const, status: 'submitted' as const })),
  completeTransfer: vi.fn(okAction),
  reopen: vi.fn(okAction),
  divert: vi.fn(okAction),
  dismiss: vi.fn(okAction),
  find: () => Promise.resolve({ ok: true, value: [] }),
  openException: vi.fn(okAction),
  ...patch,
});

describe('Admin, devoluciones de cursos', () => {
  it('muestra lo visto, las descargas y los días de cada solicitud', async () => {
    show(
      api([
        request({ manualReview: true, reviewReasons: ['files_downloaded'], filesDownloaded: 2 }),
      ]),
    );
    expect(await screen.findByText('Mediastino')).toBeInTheDocument();
    expect(screen.getByText(text.watched(4))).toBeInTheDocument();
    expect(screen.getByText(text.files(2))).toBeInTheDocument();
    expect(screen.getByText(text.days(1))).toBeInTheDocument();
    expect(screen.getByText(text.reviewReasons.files_downloaded)).toBeInTheDocument();
    expect(screen.getByText(text.badgeManual)).toBeInTheDocument();
  });

  it('una compra pagada con Mercado Pago dice Pagó con Mercado Pago', async () => {
    show(api([request({ method: 'mercadopago' })]));
    expect(await screen.findByText(text.method('Mercado Pago'))).toBeInTheDocument();
  });

  it('aprueba una solicitud normal sin pedir nota', async () => {
    const fake = api([request()]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: /^Aprobar/ }));
    await waitFor(() => {
      expect(fake.resolve).toHaveBeenCalledWith(U, 'approve', '');
    });
    // Dice qué pasó y qué sigue, no solo «Listo»
    expect(await screen.findByText(text.approveDone)).toBeInTheDocument();
  });

  it('los botones de cada solicitud dicen de quién y de qué curso son', async () => {
    const fake = api([request()]);
    show(fake);
    expect(
      await screen.findByRole('button', { name: 'Aprobar la solicitud de Ana por Mediastino' }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.noteLabel), { target: { value: 'No cumple' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Rechazar la solicitud de Ana por Mediastino' }),
    );
    expect(await screen.findByText(text.rejectDone)).toBeInTheDocument();
  });

  it('rechazar y aprobar una revisión manual piden motivo escrito', async () => {
    const fake = api([request({ manualReview: true })]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: /^Rechazar/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    expect(fake.resolve).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(text.noteRequired);
    fireEvent.change(screen.getByLabelText(text.noteLabel), { target: { value: 'Revisado' } });
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    await waitFor(() => {
      expect(fake.resolve).toHaveBeenCalledWith(U, 'approve', 'Revisado');
    });
  });

  it('una aprobada por Stripe ofrece devolver el dinero y muestra el resultado', async () => {
    const fake = api([request({ status: 'approved', payout: 'stripe' })]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: text.sendRefund }));
    expect(fake.send).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      /Se devolverán .* a .*No se puede deshacer\./,
    );
    fireEvent.click(screen.getByRole('button', { name: text.confirmRefundYes }));
    expect(await screen.findByText(text.sendDone.submitted)).toBeInTheDocument();
    expect(fake.send).toHaveBeenCalledWith({ requestId: U });
  });

  it('una por transferencia pide la referencia y registra la transferencia', async () => {
    const fake = api([request({ status: 'approved', payout: 'transfer', method: 'oxxo' })]);
    show(fake);
    const register = await screen.findByRole('button', { name: text.registerTransfer });
    expect(register).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.referenceLabel), { target: { value: 'SPEI-123' } });
    fireEvent.click(register);
    await waitFor(() => {
      expect(fake.completeTransfer).toHaveBeenCalledWith(U, 'SPEI-123');
    });
    expect(await screen.findByText(text.transferDone)).toBeInTheDocument();
  });

  it('resalta una solicitud atorada en refunding', async () => {
    show(
      api([
        request({ status: 'refunding', payout: 'stripe', stripeRefundId: 're_1', stale: true }),
      ]),
    );
    expect(await screen.findByText(text.badgeStale)).toBeInTheDocument();
  });

  it('pasa a transferencia a mano solo tras un intento fallido, sin reembolso vivo y con nota', async () => {
    const live = api([
      request({ status: 'approved', payout: 'stripe', attempts: 1, stripeRefundId: 're_1' }),
    ]);
    const { unmount } = show(live);
    await screen.findByRole('button', { name: text.sendRefund });
    expect(screen.queryByRole('button', { name: text.divert })).not.toBeInTheDocument();
    unmount();
    const fresh = api([request({ status: 'approved', payout: 'stripe', attempts: 0 })]);
    const second = show(fresh);
    await screen.findByRole('button', { name: text.sendRefund });
    expect(screen.queryByRole('button', { name: text.divert })).not.toBeInTheDocument();
    second.unmount();
    const fake = api([request({ status: 'approved', payout: 'stripe', attempts: 2 })]);
    show(fake);
    const divert = await screen.findByRole('button', { name: text.divert });
    expect(divert).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.divertNoteLabel), {
      target: { value: 'Stripe falla siempre' },
    });
    fireEvent.click(divert);
    await waitFor(() => {
      expect(fake.divert).toHaveBeenCalledWith(U, 'Stripe falla siempre');
    });
  });

  it('el admin reabre una rechazada con una nota', async () => {
    const fake = api([request({ status: 'rejected', resolutionNote: 'No procede' })]);
    show(fake);
    const reopen = await screen.findByRole('button', { name: text.reopen });
    expect(reopen).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.reopenNoteLabel), {
      target: { value: 'Mandó más datos' },
    });
    fireEvent.click(reopen);
    await waitFor(() => {
      expect(fake.reopen).toHaveBeenCalledWith(U, 'Mandó más datos');
    });
  });

  it('devuelve o descarta el dinero fuera de lugar, con motivo para descartar', async () => {
    const fake = api([], [incident]);
    show(fake);
    expect(await screen.findByText(text.incidentKinds.paid_after_close)).toBeInTheDocument();
    const dismiss = screen.getByRole('button', { name: text.dismiss });
    expect(dismiss).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: text.refundIncident }));
    expect(fake.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: text.confirmRefundYes }));
    await waitFor(() => {
      expect(fake.send).toHaveBeenCalledWith({ incidentId: 7 });
    });
    fireEvent.change(await screen.findByLabelText(text.dismissNote), {
      target: { value: 'Ya se devolvió en Stripe' },
    });
    fireEvent.click(await screen.findByRole('button', { name: text.dismiss }));
    await waitFor(() => {
      expect(fake.dismiss).toHaveBeenCalledWith(7, 'Ya se devolvió en Stripe');
    });
    expect(await screen.findByText(text.dismissDone)).toBeInTheDocument();
  });

  it('abre una excepción con motivo escrito', async () => {
    const fake = api([], [], {
      find: () =>
        Promise.resolve({
          ok: true as const,
          value: [
            {
              orderId: U,
              title: 'Mediastino',
              chargedMxn: 120,
              paidAt: '2027-01-01T12:00:00Z',
              orderStatus: 'paid',
              hasRequest: false,
            },
          ],
        }),
    });
    show(fake);
    fireEvent.change(await screen.findByLabelText(text.exceptionEmail), {
      target: { value: 'ana@x.mx' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.exceptionSearch }));
    const open = await screen.findByRole('button', { name: text.exceptionOpen });
    expect(open).toBeDisabled();
    fireEvent.change(screen.getByLabelText(text.exceptionNote), {
      target: { value: 'Cobro doble' },
    });
    fireEvent.click(open);
    await waitFor(() => {
      expect(fake.openException).toHaveBeenCalledWith(U, 'Cobro doble');
    });
    expect(await screen.findByText(text.exceptionDone)).toBeInTheDocument();
  });

  it('un fallo o un permiso negado se dice y deja reintentar', async () => {
    const denied = api([], [], {
      loadQueue: () => Promise.resolve({ ok: false, reason: 'forbidden' }),
    });
    show(denied);
    expect(await screen.findByText(text.forbidden)).toBeInTheDocument();
  });
});
