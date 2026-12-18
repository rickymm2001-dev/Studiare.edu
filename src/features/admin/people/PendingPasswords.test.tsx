// @vitest-environment jsdom
// Sin contraseña todavía, en Personas. El conteo a la vista, la lista por páginas con el correo que se copia, sin ningún
// botón que mande correos, y lo que se dice mientras el servidor no tiene la función. Los datos son de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingAccount } from '@/data/admin/openingTools';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { UNAVAILABLE, done, fakeOpeningApi } from './openingFakeApi';
import { PendingPasswords } from './PendingPasswords';

const text = openingToolsText;
const copy = text.pending;

const account = (n: number, patch: Partial<PendingAccount> = {}): PendingAccount => ({
  userId: `0e000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  alias: `Alumna ${String(n)}`,
  email: `alumna${String(n)}@ejemplo.mx`,
  createdAt: '2027-01-05T18:00:00+00:00',
  linkSentAt: null,
  lastSignInAt: null,
  ...patch,
});

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openList = async () => {
  const user = userEvent.setup();
  await user.click(await screen.findByText(copy.title));
  return user;
};

describe('PendingPasswords', () => {
  it('dice cuántas cuentas faltan sin abrir la lista', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () => Promise.resolve(done({ rows: [account(1)], total: 312 })),
    });
    const onLoaded = vi.fn();
    render(<PendingPasswords api={api} onLoaded={onLoaded} />);
    expect(await screen.findByText(copy.summary(312))).toBeInTheDocument();
    expect(api.withoutPassword).toHaveBeenCalledWith(0, 10);
    expect(onLoaded).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('la lista trae cuenta, correo, enlace y último ingreso, y no tiene botón que mande correos', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () =>
        Promise.resolve(
          done({
            rows: [
              account(1, { linkSentAt: '2027-01-11T15:00:00+00:00' }),
              account(2, { alias: null, lastSignInAt: '2027-01-12T15:00:00+00:00' }),
            ],
            total: 2,
          }),
        ),
    });
    render(<PendingPasswords api={api} />);
    await openList();
    const table = await screen.findByRole('table', { name: copy.caption });
    const first = within(screen.getByText('alumna1@ejemplo.mx').closest('tr') as HTMLElement);
    expect(first.getByText('Alumna 1')).toBeInTheDocument();
    expect(first.getByText(/^Generado el /)).toBeInTheDocument();
    expect(first.getByText(copy.neverIn)).toBeInTheDocument();
    const second = within(screen.getByText('alumna2@ejemplo.mx').closest('tr') as HTMLElement);
    expect(second.getByText(copy.noAlias)).toBeInTheDocument();
    expect(second.getByText(copy.linkNever)).toBeInTheDocument();
    // Solo se copia. Nada aquí manda, reenvía ni invita
    const buttons = within(table)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(buttons).toEqual([copy.copy, copy.steps, copy.copy, copy.steps]);
    expect(screen.queryByRole('button', { name: /enviar|mandar|reenviar|invitar/i })).toBeNull();
    expect(screen.getByText(copy.intro)).toBeInTheDocument();
  });

  it('copia el correo y lo dice', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () => Promise.resolve(done({ rows: [account(1)], total: 1 })),
    });
    render(<PendingPasswords api={api} />);
    const user = await openList();
    await user.click(await screen.findByRole('button', { name: copy.copyFor('Alumna 1') }));
    expect(await navigator.clipboard.readText()).toBe('alumna1@ejemplo.mx');
    expect(await screen.findByText(copy.copied('alumna1@ejemplo.mx'))).toBeInTheDocument();
  });

  it('copia las instrucciones con la página pública y su correo, sin ningún enlace personal', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () => Promise.resolve(done({ rows: [account(1)], total: 1 })),
    });
    render(<PendingPasswords api={api} />);
    const user = await openList();
    await user.click(await screen.findByRole('button', { name: copy.stepsFor('Alumna 1') }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain('alumna1@ejemplo.mx');
    expect(copied).toContain(`${window.location.origin}${migrationLaneText.paths.createPassword} `);
    expect(copied).not.toContain('token');
    expect(await screen.findByText(copy.stepsCopied)).toBeInTheDocument();
  });

  it('si el navegador no deja copiar, lo dice', async () => {
    const api = fakeOpeningApi({
      withoutPassword: () => Promise.resolve(done({ rows: [account(1)], total: 1 })),
    });
    render(<PendingPasswords api={api} />);
    const user = await openList();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('bloqueado'));
    await user.click(await screen.findByRole('button', { name: copy.copyFor('Alumna 1') }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.copyFailed);
  });

  it('pasa de página pidiendo la siguiente', async () => {
    const api = fakeOpeningApi({
      withoutPassword: (page) => Promise.resolve(done({ rows: [account(page + 1)], total: 25 })),
    });
    render(<PendingPasswords api={api} />);
    const user = await openList();
    await screen.findByText('alumna1@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: peopleLaneText.pages.go(2) }));
    expect(await screen.findByText('alumna2@ejemplo.mx')).toBeInTheDocument();
    expect(api.withoutPassword).toHaveBeenLastCalledWith(1, 10);
  });

  it('sin cuentas pendientes lo dice', async () => {
    render(<PendingPasswords api={fakeOpeningApi()} />);
    expect(await screen.findByText(copy.summary(0))).toBeInTheDocument();
    await openList();
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });

  it('sin la función en el servidor dice que llega con la próxima actualización, no que revises tu conexión', async () => {
    const onLoaded = vi.fn();
    const api = fakeOpeningApi({ withoutPassword: () => Promise.resolve(UNAVAILABLE) });
    render(<PendingPasswords api={api} onLoaded={onLoaded} />);
    expect(await screen.findByText(text.unavailableSummary)).toBeInTheDocument();
    expect(onLoaded).toHaveBeenCalledWith(false);
    await openList();
    expect(await screen.findByText(text.unavailable)).toBeInTheDocument();
    expect(screen.queryByText(/conexión/i)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('una falla deja reintentar', async () => {
    let fails = true;
    const api = fakeOpeningApi({
      withoutPassword: () =>
        Promise.resolve(
          fails
            ? { ok: false as const, reason: 'failed' as const }
            : done({ rows: [account(1)], total: 1 }),
        ),
    });
    render(<PendingPasswords api={api} />);
    await waitFor(() => {
      expect(api.withoutPassword).toHaveBeenCalled();
    });
    const user = await openList();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed);
    fails = false;
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('alumna1@ejemplo.mx')).toBeInTheDocument();
  });
});
