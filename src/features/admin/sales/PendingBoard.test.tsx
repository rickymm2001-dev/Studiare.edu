// @vitest-environment jsdom
// Por resolver, en Ventas. Solicitudes con sus datos, aprobar y rechazar con motivo, devolver el dinero, transferencias
// pendientes y cobros por revisar. Las rechazadas y las excepciones están en RefundsSection.test.tsx
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/es-MX';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { PendingBoard } from './PendingBoard';
import { U, api, incident, mismatch, request } from './refundFakes';
import type { CourseRefundsApi } from './refundsApi';
import { useRefundQueue } from './useRefundQueue';
import { NO_RULE, type RefundRule } from './useRefundRule';

interface Extra {
  rule?: RefundRule;
  onSeeOrders?: () => void;
}
function Board({
  fake,
  onChanged,
  rule = NO_RULE,
  onSeeOrders = () => undefined,
}: Extra & { fake: CourseRefundsApi; onChanged?: (() => void) | undefined }) {
  const queue = useRefundQueue(fake, onChanged);
  return <PendingBoard queue={queue} rule={rule} onSeeOrders={onSeeOrders} />;
}

afterEach(cleanup);
const show = (fake: CourseRefundsApi, onChanged?: () => void, extra: Extra = {}) =>
  render(
    <MemoryRouter>
      <Board fake={fake} onChanged={onChanged} {...extra} />
    </MemoryRouter>,
  );
const text = commerceLaneText.refunds.admin;
const desk = panelsLaneText.courseAdmin.salesDesk;
const incidentText = panelsLaneText.courseAdmin.moneyIncidents;
const dismissConfirm = panelsLaneText.courseAdmin.confirms.dismissCharge;
const rejectConfirm = panelsLaneText.courseAdmin.confirms.rejectRefund;
const approveConfirm = panelsLaneText.courseAdmin.confirms.approveRefund;
/** Aprueba la solicitud que ya está a la vista, con su confirmación */
const confirmApproval = () => {
  fireEvent.click(screen.getByRole('button', { name: approveConfirm.confirm }));
};

describe('Por resolver', () => {
  it('solo pinta los grupos que tienen algo, con cuántos son', async () => {
    show(
      api(
        [
          request(),
          request({ requestId: 'r2', title: 'Tórax' }),
          request({ requestId: 'r3', status: 'approved', payout: 'transfer' }),
        ],
        [incident],
      ),
    );
    expect(
      await screen.findByRole('heading', { name: `${text.pendingTitle} (2)` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: `${text.transferTitle} (1)` })).toHaveTextContent(
      text.transferHint,
    );
    expect(screen.getByRole('heading', { name: `${text.incidentsTitle} (1)` })).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(`^${text.approvedTitle}`))).not.toBeInTheDocument();
    expect(screen.queryByText(text.nothingPending)).not.toBeInTheDocument();
  });

  it('sin nada por resolver lo dice y lleva a las compras', async () => {
    const onSeeOrders = vi.fn();
    show(api([request({ status: 'rejected' })]), undefined, { onSeeOrders });
    expect(await screen.findByText(text.nothingPending)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: desk.seeOrders }));
    expect(onSeeOrders).toHaveBeenCalledTimes(1);
  });

  it('al resolver algo avisa al panel para que cuente de nuevo, y si falla no', async () => {
    const onChanged = vi.fn();
    const failing = api([request()], [], {
      resolve: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: { ok: false, reason: 'not_pending' } }),
      ),
    });
    const first = show(failing, onChanged);
    fireEvent.click(await screen.findByRole('button', { name: /^Aprobar/ }));
    confirmApproval();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failures.not_pending);
    expect(onChanged).not.toHaveBeenCalled();
    first.unmount();
    show(api([request()]), onChanged);
    fireEvent.click(await screen.findByRole('button', { name: /^Aprobar/ }));
    confirmApproval();
    expect(await screen.findByText(text.approveDone)).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('una compra cubierta con créditos se resuelve al aprobar, sin dinero que devolver', async () => {
    show(api([request({ chargedMxn: 0 })]));
    expect(await screen.findByText(text.paidWithCredits)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    // Aquí el acceso se quita de una vez, y la confirmación lo dice
    expect(screen.getByRole('alertdialog', { name: approveConfirm.title })).toHaveTextContent(
      approveConfirm.creditsBody('Ana', 'Mediastino'),
    );
    confirmApproval();
    expect(await screen.findByText(text.approveCreditsDone)).toBeInTheDocument();
    expect(screen.queryByText(text.approveDone)).not.toBeInTheDocument();
  });

  it('muestra lo visto, las descargas y los días de cada solicitud', async () => {
    show(
      api([
        request({ manualReview: true, reviewReasons: ['files_downloaded'], filesDownloaded: 2 }),
      ]),
    );
    expect(await screen.findByText('Mediastino')).toBeInTheDocument();
    expect(screen.getByText(text.watched(4))).toBeInTheDocument();
    expect(screen.getByText(text.files(2))).toBeInTheDocument();
    expect(screen.getByText(desk.facts.asked(1))).toBeInTheDocument();
    expect(screen.getByText(text.reviewReasons.files_downloaded)).toBeInTheDocument();
    expect(screen.getByText(text.badgeManual)).toBeInTheDocument();
  });

  it('una compra pagada con Mercado Pago dice Pagó con Mercado Pago', async () => {
    show(api([request({ method: 'mercadopago' })]));
    expect(await screen.findByText(text.method('Mercado Pago'))).toBeInTheDocument();
  });

  it('aprobar pide confirmarlo con el alumno, la compra, el monto y qué pasa con su acceso', async () => {
    const fake = api([request()]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: /^Aprobar/ }));
    const dialog = screen.getByRole('alertdialog', { name: approveConfirm.title });
    for (const fact of ['Ana', 'Mediastino', '$120.00', 'Conserva su acceso hasta que'])
      expect(dialog).toHaveTextContent(fact);
    expect(fake.resolve).not.toHaveBeenCalled();
    // Cancelar no aprueba nada
    fireEvent.click(
      within(dialog).getByRole('button', { name: panelsLaneText.courseAdmin.cancel }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fake.resolve).not.toHaveBeenCalled();
  });

  it('aprueba una solicitud normal sin pedir nota', async () => {
    const fake = api([request()]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: /^Aprobar/ }));
    confirmApproval();
    await waitFor(() => {
      expect(fake.resolve).toHaveBeenCalledWith(U, 'approve', '');
    });
    // Dice qué pasó y qué sigue, no solo «Listo», con el nombre que llevan la pestaña y el filtro
    expect(await screen.findByText(text.approveDone)).toBeInTheDocument();
    expect(text.approveDone).toContain(desk.tabs.toSolve);
    expect(text.approveDone).toContain(desk.refunds.filters.owed);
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
    fireEvent.click(screen.getByRole('button', { name: rejectConfirm.confirm }));
    expect(await screen.findByText(text.rejectDone)).toBeInTheDocument();
  });

  it('rechazar pide confirmarlo con el alumno, el curso y la nota que se va a mandar', async () => {
    const fake = api([request()]);
    show(fake);
    fireEvent.change(await screen.findByLabelText(text.noteLabel), {
      target: { value: 'Ya vio casi todo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Rechazar/ }));
    const dialog = screen.getByRole('alertdialog', { name: rejectConfirm.title });
    expect(dialog).toHaveTextContent(
      rejectConfirm.body(text.student('Ana'), 'Mediastino', 'Ya vio casi todo'),
    );
    expect(fake.resolve).not.toHaveBeenCalled();
    // Mientras confirma, la nota no cambia y Aprobar no se puede pulsar por error
    expect(screen.getByLabelText(text.noteLabel)).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Aprobar/, hidden: true })).toBeDisabled();
    // Cancelar no manda nada
    fireEvent.click(
      within(dialog).getByRole('button', { name: panelsLaneText.courseAdmin.cancel }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fake.resolve).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Rechazar/ }));
    fireEvent.click(screen.getByRole('button', { name: rejectConfirm.confirm }));
    await waitFor(() => {
      expect(fake.resolve).toHaveBeenCalledWith(U, 'reject', 'Ya vio casi todo');
    });
    expect(await screen.findByText(text.rejectDone)).toBeInTheDocument();
  });

  it('rechazar y aprobar una revisión manual piden motivo escrito', async () => {
    const fake = api([request({ manualReview: true })]);
    show(fake);
    fireEvent.click(await screen.findByRole('button', { name: /^Rechazar/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    expect(fake.resolve).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(text.noteRequired);
    // El foco llega a la nota que falta, y el error se va en cuanto se escribe
    expect(screen.getByLabelText(text.noteLabel)).toHaveFocus();
    fireEvent.change(screen.getByLabelText(text.noteLabel), { target: { value: 'Revisado' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    confirmApproval();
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
    // Descartar no se deshace, así que un clic no basta
    expect(fake.dismiss).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: dismissConfirm.confirm }));
    await waitFor(() => {
      expect(fake.dismiss).toHaveBeenCalledWith(7, 'Ya se devolvió en Stripe');
    });
    expect(await screen.findByText(text.dismissDone)).toBeInTheDocument();
  });

  it('descartar un cobro pide confirmar con el motivo a la vista, y cancelar no descarta', async () => {
    const fake = api([], [incident]);
    show(fake);
    fireEvent.change(await screen.findByLabelText(text.dismissNote), {
      target: { value: '  Era una prueba  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.dismiss }));
    const dialog = screen.getByRole('alertdialog', { name: dismissConfirm.title });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(dialog).toHaveTextContent('«Era una prueba»');
    expect(dialog).toHaveTextContent('No se puede deshacer');
    // Con la confirmación abierta no se cambia el motivo ni se pide otra cosa
    expect(screen.getByLabelText(text.dismissNote)).toBeDisabled();
    expect(screen.getByRole('button', { name: text.refundIncident, hidden: true })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fake.dismiss).not.toHaveBeenCalled();
    expect(screen.getByLabelText(text.dismissNote)).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: text.dismiss }));
    fireEvent.click(screen.getByRole('button', { name: dismissConfirm.confirm }));
    await waitFor(() => {
      expect(fake.dismiss).toHaveBeenCalledWith(7, 'Era una prueba');
    });
    expect(fake.dismiss).toHaveBeenCalledTimes(1);
  });

  it('con el servidor de antes un cobro solo ofrece devolver y descartar, sin enlaces a la persona', async () => {
    show(api([], [incident]));
    expect(await screen.findByText(text.incidentKinds.paid_after_close)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: incidentText.grant.button }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: incidentText.transfer.button }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Personas/ })).not.toBeInTheDocument();
    // La compra sí se puede abrir, porque su id ya venía
    expect(screen.getByRole('link', { name: incidentText.seeOrderFor('Ana') })).toBeInTheDocument();
  });

  it('un pago con otro monto dice qué se compró, cuánto entró y cuánto se esperaba, y lleva a la compra y a la persona', async () => {
    show(api([], [mismatch()]));
    expect(await screen.findByText(incidentText.kinds.amount_mismatch ?? '')).toBeInTheDocument();
    const row = screen.getByRole('region', { name: `${text.incidentsTitle} (1)` });
    expect(row).toHaveTextContent(incidentText.noAccessBadge);
    expect(row).toHaveTextContent('Mediastino');
    expect(row).toHaveTextContent('ana@x.mx');
    expect(row).toHaveTextContent(incidentText.paidWith('Stripe'));
    expect(row).toHaveTextContent(incidentText.charge('pi_9'));
    expect(row).toHaveTextContent(incidentText.order(U));
    expect(row).toHaveTextContent(incidentText.noAccessHint);
    // Los montos salen del cobro, no del código. Se revisa que estén los dos textos, cada uno con su cifra
    expect(within(row).getByText(/^Entraron /)).toHaveTextContent('99');
    expect(within(row).getByText(/^La compra esperaba /)).toHaveTextContent('120');
    expect(screen.getByRole('link', { name: incidentText.seeOrderFor('Ana') })).toHaveAttribute(
      'href',
      panelsNav.paths.adminSales,
    );
    expect(screen.getByRole('link', { name: incidentText.seePersonFor('Ana') })).toHaveAttribute(
      'href',
      panelsNav.paths.adminPeople,
    );
    // Stripe no sabe devolver solo un pago que nunca se ligó a la compra, así que Devolver no se ofrece
    expect(screen.queryByRole('button', { name: text.refundIncident })).not.toBeInTheDocument();
  });

  it('dar el acceso pide nota y confirmación, y dice que la compra no se marca pagada', async () => {
    const fake = api([], [mismatch({ items: 3 })]);
    const onChanged = vi.fn();
    show(fake, onChanged);
    const grant = await screen.findByRole('button', { name: incidentText.grant.button });
    expect(grant).toBeDisabled();
    fireEvent.change(screen.getByLabelText(incidentText.noteLabel), {
      target: { value: '  Pagó de menos por un cupón viejo  ' },
    });
    fireEvent.click(grant);
    expect(fake.grantAccess).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: incidentText.grant.title });
    expect(dialog).toHaveTextContent('Mediastino y 2 productos más');
    expect(dialog).toHaveTextContent('La compra no se marca como pagada');
    expect(dialog).toHaveTextContent('«Pagó de menos por un cupón viejo»');
    fireEvent.click(within(dialog).getByRole('button', { name: incidentText.grant.confirm }));
    await waitFor(() => {
      expect(fake.grantAccess).toHaveBeenCalledWith(9, 'Pagó de menos por un cupón viejo');
    });
    expect(await screen.findByText(incidentText.grant.done)).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('si el servidor no puede dar el acceso dice por qué y el cobro sigue en la lista', async () => {
    const onChanged = vi.fn();
    const fake = api([], [mismatch()], {
      grantAccess: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: { ok: false, reason: 'not_published' } }),
      ),
    });
    show(fake, onChanged);
    fireEvent.change(await screen.findByLabelText(incidentText.noteLabel), {
      target: { value: 'Revisado' },
    });
    fireEvent.click(screen.getByRole('button', { name: incidentText.grant.button }));
    fireEvent.click(screen.getByRole('button', { name: incidentText.grant.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      incidentText.failures.not_published ?? 'sin texto',
    );
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('un cobro de Mercado Pago no ofrece Devolver, ofrece cerrarlo como devuelto por transferencia', async () => {
    const fake = api(
      [],
      [mismatch({ kind: 'paid_after_close', provider: 'mercadopago', expectedCents: null })],
    );
    show(fake);
    expect(await screen.findByText(text.incidentKinds.paid_after_close)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.refundIncident })).not.toBeInTheDocument();
    const row = screen.getByRole('region', { name: `${text.incidentsTitle} (1)` });
    expect(row).toHaveTextContent(incidentText.mercadoPagoHint);
    expect(row).toHaveTextContent(incidentText.paidWith('Mercado Pago'));
    const close = screen.getByRole('button', { name: incidentText.transfer.button });
    expect(close).toBeDisabled();
    fireEvent.change(screen.getByLabelText(incidentText.noteLabel), {
      target: { value: 'Devuelto en Mercado Pago, folio 88' },
    });
    fireEvent.click(close);
    expect(fake.closeByTransfer).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: incidentText.transfer.title });
    expect(dialog).toHaveTextContent('Aquí no se mueve dinero');
    fireEvent.click(within(dialog).getByRole('button', { name: incidentText.transfer.confirm }));
    await waitFor(() => {
      expect(fake.closeByTransfer).toHaveBeenCalledWith(9, 'Devuelto en Mercado Pago, folio 88');
    });
    expect(await screen.findByText(incidentText.transfer.done)).toBeInTheDocument();
    expect(fake.send).not.toHaveBeenCalled();
  });

  it('un cobro repetido de Stripe sigue ofreciendo Devolver y no ofrece dar otro acceso', async () => {
    show(api([], [mismatch({ kind: 'duplicate_payment', expectedCents: null })]));
    expect(await screen.findByRole('button', { name: text.refundIncident })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: incidentText.grant.button }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: incidentText.transfer.button }),
    ).not.toBeInTheDocument();
  });

  it('un fallo o un permiso negado se dice y deja reintentar', async () => {
    const denied = api([], [], {
      loadQueue: () => Promise.resolve({ ok: false, reason: 'forbidden' }),
    });
    const first = show(denied);
    expect(await screen.findByText(text.forbidden)).toBeInTheDocument();
    first.unmount();
    let calls = 0;
    show(
      api([], [], {
        loadIncidents: () => {
          calls += 1;
          return Promise.resolve(
            calls === 1 ? { ok: false, reason: 'failed' } : { ok: true, value: [] },
          );
        },
      }),
    );
    expect(await screen.findByText(text.errorBody)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.states.error.retry }));
    expect(await screen.findByText(text.nothingPending)).toBeInTheDocument();
  });

  it('rechazar una normal sin nota dice que hace falta y lleva el foco a la nota, sin abrir la confirmación', async () => {
    const fake = api([request()]);
    show(fake);
    const reject = await screen.findByRole('button', { name: /^Rechazar/ });
    reject.focus();
    fireEvent.click(reject);
    expect(screen.getByRole('alert')).toHaveTextContent(desk.rejectNeedsNote);
    expect(screen.getByLabelText(text.noteLabel)).toHaveFocus();
    expect(screen.getByLabelText(text.noteLabel)).toHaveAccessibleDescription(desk.rejectNeedsNote);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fake.resolve).not.toHaveBeenCalled();
  });

  it('compara con la regla de Configuración, no con una cifra del código', async () => {
    show(api([request({ daysSincePaid: 9, watchedPercentAtRequest: 12 })]), undefined, {
      rule: { ...NO_RULE, windowDays: 15, maxWatchedPercent: 30 },
    });
    expect(await screen.findByText(desk.facts.daysLimit(15))).toBeInTheDocument();
    expect(screen.getByText(desk.facts.watchedLimit(30))).toBeInTheDocument();
  });

  it('con el plazo vencido, avisa si además hoy ya vio de más y pide la nota antes de aprobar', async () => {
    const rule = { ...NO_RULE, windowDays: 15, maxWatchedPercent: 30 };
    const past = { currentEligible: false, currentReason: 'outside_window' } as const;
    const fake = api([request({ ...past, currentWatchedPercent: 80 })]);
    show(fake, undefined, { rule });
    expect(await screen.findByText(text.badgeNoLongerEligible)).toBeInTheDocument();
    expect(screen.getByText(desk.facts.watchedToday(80))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    expect(screen.getByRole('alert')).toHaveTextContent(text.noteRequired);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.noteLabel), { target: { value: 'Lo revisé' } });
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    confirmApproval();
    await waitFor(() => {
      expect(fake.resolve).toHaveBeenCalledWith(U, 'approve', 'Lo revisé');
    });
  });

  it('pedida a tiempo y con el plazo vencido hoy, no lleva la marca si no vio de más', async () => {
    const rule = { ...NO_RULE, windowDays: 15, maxWatchedPercent: 30 };
    const past = { currentEligible: false, currentReason: 'outside_window' } as const;
    show(api([request({ ...past, currentWatchedPercent: 12 })]), undefined, { rule });
    expect(await screen.findByText(desk.facts.watchedToday(12))).toBeInTheDocument();
    expect(screen.queryByText(text.badgeNoLongerEligible)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar/ }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('mientras lee otra vez después de resolver no deja oprimir nada más', async () => {
    let reads = 0;
    const fake = api([], [], {
      loadQueue: () => {
        reads += 1;
        return reads === 1
          ? Promise.resolve({
              ok: true,
              value: [request(), request({ requestId: 'r2', title: 'Tórax' })],
            })
          : new Promise(() => undefined);
      },
    });
    show(fake);
    fireEvent.click(
      await screen.findByRole('button', {
        name: text.approveFor('Mediastino', text.student('Ana')),
      }),
    );
    confirmApproval();
    expect(await screen.findByText(text.approveDone)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: text.approveFor('Tórax', text.student('Ana')) }),
    ).toBeDisabled();
  });
});
