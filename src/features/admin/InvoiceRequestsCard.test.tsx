// @vitest-environment jsdom
// Solicitudes de factura, dentro del panel Ventas. Aquí se prueba el aviso al panel, la confirmación antes de marcar
// emitida, las páginas y la lista del teléfono. Todos los datos son de prueba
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
const confirm = panelsLaneText.courseAdmin.confirms.invoiceIssued;
const shared = panelsLaneText.courseAdmin;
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
    await user.click(screen.getByRole('button', { name: confirm.confirm }));
    expect(await screen.findByText(text.changeFailed)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.markIssued }));
    await user.click(screen.getByRole('button', { name: confirm.confirm }));
    expect(await screen.findByText(text.markedIssued('Alumna de prueba'))).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('una falla de lectura pide revisar la conexión, sin hablar de migraciones', async () => {
    vi.mocked(listInvoiceRequests).mockResolvedValue({ ok: false, reason: 'unknown' });
    render(<InvoiceRequestsCard />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Revisa tu conexión e intenta de nuevo.');
    expect(alert).not.toHaveTextContent(/migraciones|Supabase/);
  });

  it('marcar emitida pide confirmar, y cancelar no manda nada', async () => {
    const user = userEvent.setup();
    render(<InvoiceRequestsCard />);
    await user.click(await screen.findByRole('button', { name: text.markIssued }));
    // Un clic no basta. Sale la confirmación con de quién es la factura
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: confirm.title });
    expect(dialog).toHaveTextContent(confirm.body('Alumna de prueba', 'XAXX010101000'));
    expect(dialog).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: shared.cancel }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    // Con Escape también se cierra
    await user.click(screen.getByRole('button', { name: text.markIssued }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(setInvoiceStatus).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.markIssued }));
    await user.click(screen.getByRole('button', { name: confirm.confirm }));
    await waitFor(() => {
      expect(setInvoiceStatus).toHaveBeenCalledWith(expect.anything(), {
        id: 'f1',
        status: 'issued',
        note: null,
      });
    });
    expect(setInvoiceStatus).toHaveBeenCalledTimes(1);
  });

  it('con una confirmación abierta las demás solicitudes esperan', async () => {
    vi.mocked(listInvoiceRequests).mockResolvedValue({
      ok: true,
      value: { requests: [REQUEST, { ...REQUEST, id: 'f2', alias: 'Otro alumno' }], total: 2 },
    });
    const user = userEvent.setup();
    render(<InvoiceRequestsCard />);
    const [first] = await screen.findAllByRole('button', { name: text.markIssued });
    await user.click(first as HTMLElement);
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(screen.getByRole('button', { name: text.markIssued })).toBeDisabled();
    expect(screen.getByRole('button', { name: text.reject })).toBeDisabled();
  });

  it('con más de una página pide la siguiente y no pierde las que no caben en la primera', async () => {
    vi.mocked(listInvoiceRequests).mockImplementation((_cloud, input) =>
      Promise.resolve({
        ok: true,
        value: {
          requests: [
            input.page === 1 ? { ...REQUEST, id: 'f51', alias: 'La cincuenta y uno' } : REQUEST,
          ],
          total: 51,
        },
      }),
    );
    const user = userEvent.setup();
    render(<InvoiceRequestsCard />);
    expect(await screen.findByText('Alumna de prueba')).toBeInTheDocument();
    expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'pending',
      page: 0,
    });
    expect(screen.getByText(shared.pageOf(1, 2))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: shared.next }));
    expect(await screen.findByText('La cincuenta y uno')).toBeInTheDocument();
    expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'pending',
      page: 1,
    });
    // Cambiar de filtro vuelve a la primera página
    await user.click(screen.getByRole('button', { name: text.filters.all }));
    await waitFor(() => {
      expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
        status: null,
        page: 0,
      });
    });
  });

  it('con una sola página no hay botones de página, y una página que quedó vacía regresa a la primera', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<InvoiceRequestsCard />);
    await screen.findByText('Alumna de prueba');
    expect(screen.queryByRole('button', { name: shared.next })).not.toBeInTheDocument();
    unmount();
    // La segunda página se vacía al resolver su única solicitud
    let secondLeft = 1;
    vi.mocked(listInvoiceRequests).mockImplementation((_cloud, input) =>
      Promise.resolve({
        ok: true,
        value:
          input.page === 1
            ? secondLeft > 0
              ? { requests: [{ ...REQUEST, id: 'f51', alias: 'La cincuenta y uno' }], total: 51 }
              : { requests: [], total: 0 }
            : { requests: [REQUEST], total: secondLeft > 0 ? 51 : 50 },
      }),
    );
    vi.mocked(setInvoiceStatus).mockImplementation(() => {
      secondLeft = 0;
      return Promise.resolve({ ok: true });
    });
    render(<InvoiceRequestsCard />);
    await user.click(await screen.findByRole('button', { name: shared.next }));
    await screen.findByText('La cincuenta y uno');
    await user.click(screen.getByRole('button', { name: text.markIssued }));
    await user.click(screen.getByRole('button', { name: confirm.confirm }));
    expect(await screen.findByText('Alumna de prueba')).toBeInTheDocument();
    expect(listInvoiceRequests).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'pending',
      page: 0,
    });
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
