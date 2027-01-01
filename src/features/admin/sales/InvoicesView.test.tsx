// @vitest-environment jsdom
// Facturas, en Ventas. Marcar emitida y rechazar con nota, las dos con confirmación, y el filtro. Todos los datos son de
// prueba. Las páginas y la tarjeta de la otra edición están en InvoiceRequestsCard.test.tsx
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listInvoiceRequests,
  setInvoiceStatus,
  type AdminInvoiceRequest,
} from '@/data/cloud/adminBilling';
import { invoicesText } from '@/i18n/invoices';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { InvoicesView } from './InvoicesView';

vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve({ rpc: vi.fn() }) };
});
vi.mock('@/data/cloud/adminBilling', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, listInvoiceRequests: vi.fn(), setInvoiceStatus: vi.fn() };
});

const text = invoicesText.admin.invoices;
const confirm = panelsLaneText.courseAdmin.confirms.invoiceIssued;
const copy = panelsLaneText.courseAdmin.salesDesk.invoices;
const REQUEST: AdminInvoiceRequest = {
  id: 'f1',
  alias: 'Alumna de prueba',
  accountEmail: null,
  paymentId: null,
  amountMxn: null,
  paidAt: null,
  plan: null,
  method: null,
  rfc: 'XAXX010101000',
  legalName: 'Razón de prueba',
  taxRegime: '605',
  postalCode: '97000',
  cfdiUse: 'D10',
  email: 'prueba@ejemplo.mx',
  status: 'pending',
  adminNote: null,
  createdAt: '2027-01-12T12:00:00Z',
  issuedAt: null,
};

beforeEach(() => {
  stubViewport('wide');
  vi.mocked(listInvoiceRequests).mockResolvedValue({
    ok: true,
    value: { requests: [REQUEST], total: 1 },
  });
  vi.mocked(setInvoiceStatus).mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Facturas', () => {
  it('marca emitida después de confirmar y avisa al panel', async () => {
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<InvoicesView onChanged={onChanged} />);
    await user.click(await screen.findByRole('button', { name: text.markIssued }));
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: confirm.title });
    expect(dialog).toHaveTextContent(confirm.body('Alumna de prueba', 'XAXX010101000'));
    await user.click(within(dialog).getByRole('button', { name: confirm.confirm }));
    expect(await screen.findByText(text.markedIssued('Alumna de prueba'))).toBeInTheDocument();
    expect(setInvoiceStatus).toHaveBeenCalledWith(expect.anything(), {
      id: 'f1',
      status: 'issued',
      note: null,
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('rechazar pide una nota, la manda limpia y, si falla, lo dice sin cerrar', async () => {
    vi.mocked(setInvoiceStatus).mockClear();
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<InvoicesView onChanged={onChanged} />);
    await user.click(await screen.findByRole('button', { name: copy.moreFor('Alumna de prueba') }));
    await user.click(screen.getByRole('menuitem', { name: text.reject }));
    const dialog = screen.getByRole('alertdialog', { name: copy.rejectTitle });
    await user.click(within(dialog).getByRole('button', { name: text.rejectConfirm }));
    expect(within(dialog).getByText(text.noteNeeded)).toBeInTheDocument();
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    vi.mocked(setInvoiceStatus).mockResolvedValueOnce({ ok: false, reason: 'network' });
    await user.type(within(dialog).getByLabelText(text.rejectNote), ' El RFC no coincide ');
    await user.click(within(dialog).getByRole('button', { name: text.rejectConfirm }));
    expect(await within(dialog).findByText(text.changeFailed)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: text.rejectConfirm }));
    await waitFor(() => {
      expect(setInvoiceStatus).toHaveBeenLastCalledWith(expect.anything(), {
        id: 'f1',
        status: 'rejected',
        note: 'El RFC no coincide',
      });
    });
    expect(await screen.findByText(text.markedRejected('Alumna de prueba'))).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('el estado va en insignia y el correo de envío solo sale si es otro', async () => {
    vi.mocked(listInvoiceRequests).mockResolvedValue({
      ok: true,
      value: {
        requests: [
          {
            ...REQUEST,
            accountEmail: 'prueba@ejemplo.mx',
            status: 'rejected',
            adminNote: 'Sin RFC',
          },
          { ...REQUEST, id: 'f2', accountEmail: 'cuenta@ejemplo.mx' },
        ],
        total: 2,
      },
    });
    render(<InvoicesView />);
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[1] as HTMLElement).getByText(text.statuses.rejected)).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('Sin RFC');
    expect(rows[1]).not.toHaveTextContent(copy.sendTo('prueba@ejemplo.mx'));
    expect(rows[2]).toHaveTextContent(copy.sendTo('prueba@ejemplo.mx'));
    // Una rechazada ya no se vuelve a rechazar
    expect(screen.getAllByRole('button', { name: copy.moreFor('Alumna de prueba') })).toHaveLength(
      1,
    );
  });

  it('empieza con las pendientes, y otro filtro vuelve a leer', async () => {
    const user = userEvent.setup();
    render(<InvoicesView />);
    await screen.findByRole('table');
    expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'pending',
      page: 0,
    });
    await user.click(screen.getByRole('button', { name: text.filters.all }));
    await waitFor(() => {
      expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
        status: null,
        page: 0,
      });
    });
  });
});
