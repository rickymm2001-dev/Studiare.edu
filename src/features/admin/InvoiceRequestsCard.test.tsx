// @vitest-environment jsdom
// Solicitudes de factura, dentro del panel Ventas. Aquí se prueba el aviso al panel y la lista del teléfono. Marcar,
// rechazar con nota y filtrar se prueban en BillingAdminScreen.test.tsx. Todos los datos son de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listInvoiceRequests,
  setInvoiceStatus,
  type AdminInvoiceRequest,
} from '@/data/cloud/adminBilling';
import { invoicesText } from '@/i18n/invoices';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { InvoiceRequestsCard } from './InvoiceRequestsCard';

vi.mock('@/data/cloud/client', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, loadCloud: () => Promise.resolve({ rpc: vi.fn() }) };
});
vi.mock('@/data/cloud/adminBilling', async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, listInvoiceRequests: vi.fn(), setInvoiceStatus: vi.fn() };
});

const text = invoicesText.admin.invoices;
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

describe('InvoiceRequestsCard', () => {
  it('avisa al panel cuando una solicitud se marca emitida, y si falla lo dice y no avisa', async () => {
    const onChanged = vi.fn();
    vi.mocked(setInvoiceStatus).mockResolvedValueOnce({ ok: false, reason: 'network' });
    const user = userEvent.setup();
    render(<InvoiceRequestsCard onChanged={onChanged} />);
    await user.click(await screen.findByRole('button', { name: text.markIssued }));
    expect(await screen.findByText(text.changeFailed)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.markIssued }));
    expect(await screen.findByText(text.markedIssued('Alumna de prueba'))).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('rechazar con nota también avisa, y sin nota no manda nada', async () => {
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<InvoiceRequestsCard onChanged={onChanged} />);
    await user.click(await screen.findByRole('button', { name: text.reject }));
    await user.click(screen.getByRole('button', { name: text.rejectConfirm }));
    expect(await screen.findByText(text.noteNeeded)).toBeInTheDocument();
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(text.rejectNote), 'Falta un dato');
    await user.click(screen.getByRole('button', { name: text.rejectConfirm }));
    await waitFor(() => {
      expect(setInvoiceStatus).toHaveBeenCalledWith(expect.anything(), {
        id: 'f1',
        status: 'rejected',
        note: 'Falta un dato',
      });
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('en el teléfono es una lista con las mismas acciones', async () => {
    stubViewport('narrow');
    render(<InvoiceRequestsCard />);
    const list = await screen.findByRole('list', { name: text.title });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByText(text.rfc('XAXX010101000'))).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: text.markIssued })).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: text.reject })).toBeInTheDocument();
  });
});
