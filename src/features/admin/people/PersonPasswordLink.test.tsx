// @vitest-environment jsdom
// Reenviar el enlace para crear la contraseña desde la ficha de una persona en Personas. Solo lo ve un administrador,
// pide confirmar, dice que está mandando, dice si se mandó o por qué no y espera un minuto antes de dejar mandarlo
// otra vez. Todos los datos son de prueba y nada toca la nube
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppRole } from '@/engines/roles';
import { passwordLinkText } from '@/i18n/lanes/passwordLink';
import { done, fakeOpeningApi } from './openingFakeApi';
import { ANA, NAME, fakeWorld, person } from './peopleFakeWorld';
import {
  clearPasswordLinkCooldowns,
  markPasswordLinkSent,
  type PasswordLinkResult,
  type PasswordLinkSender,
} from './passwordLink';
import { PersonCard } from './PersonCard';
import { PersonPasswordLink } from './PersonPasswordLink';

vi.setConfig({ testTimeout: 30_000 });

const copy = passwordLinkText;
const EMAIL = 'alumna@ejemplo.mx';

afterEach(() => {
  cleanup();
  clearPasswordLinkCooldowns();
});

const sender = (result: PasswordLinkResult = { ok: true }) =>
  vi.fn<PasswordLinkSender>(() => Promise.resolve(result));

function show(
  options: {
    role?: AppRole;
    hasPassword?: boolean | null;
    send?: PasswordLinkSender;
    email?: string | null;
  } = {},
) {
  const send = options.send ?? sender();
  const view = render(
    <PersonPasswordLink
      person={person({ email: options.email === undefined ? EMAIL : options.email })}
      callerRole={options.role ?? 'admin'}
      hasPassword={options.hasPassword === undefined ? false : options.hasPassword}
      send={send}
    />,
  );
  return { send, view };
}

const createButton = () => screen.getByRole('button', { name: copy.createFor(NAME) });

async function askAndConfirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(createButton());
  const dialog = screen.getByRole('alertdialog', { name: copy.confirmTitle(EMAIL) });
  await user.click(within(dialog).getByRole('button', { name: copy.confirm }));
}

describe('PersonPasswordLink. Quién lo ve', () => {
  it.each<AppRole>(['student', 'instructor', 'physician'])(
    'no sale para quien entra como %s',
    (role) => {
      const { view } = show({ role });
      expect(view.container).toBeEmptyDOMElement();
      expect(screen.queryByRole('button')).toBeNull();
    },
  );

  it.each<AppRole>(['admin', 'owner'])('sale para quien entra como %s', (role) => {
    show({ role });
    expect(createButton()).toHaveTextContent(copy.create);
    expect(createButton()).toBeEnabled();
    expect(screen.getByText(copy.hint)).toBeVisible();
  });

  it('a quien ya tiene contraseña se le ofrece cambiarla, y sin saberlo se ofrece crearla', () => {
    show({ hasPassword: true });
    expect(screen.getByRole('button', { name: copy.resetFor(NAME) })).toHaveTextContent(copy.reset);
    cleanup();
    show({ hasPassword: null });
    expect(createButton()).toHaveTextContent(copy.create);
  });

  it('una cuenta sin correo no ofrece el botón y dice por qué', () => {
    show({ email: null });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(copy.noEmail)).toBeVisible();
  });
});

describe('PersonPasswordLink. Mandar', () => {
  it('pide confirmar antes de mandar, y cancelar no manda nada', async () => {
    const user = userEvent.setup();
    const { send } = show();
    await user.click(createButton());
    const dialog = screen.getByRole('alertdialog', { name: copy.confirmTitle(EMAIL) });
    expect(within(dialog).getByText(copy.confirmBody)).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(send).not.toHaveBeenCalled();
    expect(createButton()).toBeEnabled();
  });

  it('dice que está mandando, avisa cuando se mandó y espera antes de dejar mandarlo otra vez', async () => {
    const user = userEvent.setup();
    let finish: (result: PasswordLinkResult) => void = () => undefined;
    const send = vi.fn<PasswordLinkSender>(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    show({ send });
    await askAndConfirm(user);
    expect(screen.getByText(copy.sending)).toBeVisible();
    expect(screen.getByText(copy.sending)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: copy.confirm })).toBeDisabled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(EMAIL);

    finish({ ok: true });
    expect(await screen.findByText(copy.sent(EMAIL))).toBeVisible();
    expect(screen.queryByText(copy.sending)).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // Un minuto de espera, con el botón apagado y los segundos a la vista
    expect(createButton()).toBeDisabled();
    expect(screen.getByText(copy.wait(60))).toBeVisible();
  });

  it('dos clics seguidos en confirmar mandan un solo correo', async () => {
    const user = userEvent.setup();
    const send = vi.fn<PasswordLinkSender>(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({ ok: true });
          }, 50);
        }),
    );
    show({ send });
    await user.click(createButton());
    const confirm = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: copy.confirm,
    });
    await user.dblClick(confirm);
    expect(await screen.findByText(copy.sent(EMAIL))).toBeVisible();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('la espera sigue al cerrar y volver a abrir la ficha', async () => {
    const user = userEvent.setup();
    const { send, view } = show();
    await askAndConfirm(user);
    await screen.findByText(copy.sent(EMAIL));
    view.unmount();
    show({ send });
    expect(createButton()).toBeDisabled();
    expect(screen.getByText(/Podrás mandarlo otra vez en \d+ segundos?\./)).toBeVisible();
  });

  it('al terminar la espera el botón vuelve a servir', async () => {
    markPasswordLinkSent(ANA, Date.now() - 59_200);
    show();
    expect(createButton()).toBeDisabled();
    expect(screen.getByText(copy.wait(1))).toBeVisible();
    await waitFor(
      () => {
        expect(createButton()).toBeEnabled();
      },
      { timeout: 3_000 },
    );
    expect(screen.getByText(copy.hint)).toBeVisible();
  });

  it('un rechazo por exceso de correos lo dice y también espera', async () => {
    const user = userEvent.setup();
    show({ send: sender({ ok: false, reason: 'rate_limited' }) });
    await askAndConfirm(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.rate_limited);
    expect(createButton()).toBeDisabled();
  });

  it.each(['failed', 'no_cloud'] as const)(
    'si falla (%s) lo dice y deja intentar otra vez de inmediato',
    async (reason) => {
      const user = userEvent.setup();
      const send = sender({ ok: false, reason });
      show({ send });
      await askAndConfirm(user);
      expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors[reason]);
      expect(createButton()).toBeEnabled();
      await askAndConfirm(user);
      expect(send).toHaveBeenCalledTimes(2);
    },
  );
});

describe('PersonPasswordLink en la ficha de la persona', () => {
  const card = (role: AppRole, send: PasswordLinkSender) => {
    const w = fakeWorld();
    const opening = fakeOpeningApi({
      signIn: () => Promise.resolve(done({ hasPassword: false, lastSignInAt: null })),
    });
    render(
      <MemoryRouter>
        <PersonCard
          api={w.api}
          directory={w.directory}
          files={w.files}
          courses={w.courses}
          opening={opening}
          person={person()}
          callerRole={role}
          isSelf={false}
          sendPasswordLink={send}
          onChanged={vi.fn()}
          onDeleted={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
  };

  it('un administrador lo ve en la ficha de un alumno sin contraseña y manda a su correo', async () => {
    const user = userEvent.setup();
    const send = sender();
    card('admin', send);
    await screen.findByRole('heading', { name: NAME });
    await askAndConfirm(user);
    expect(await screen.findByText(copy.sent(EMAIL))).toBeVisible();
    expect(send).toHaveBeenCalledWith(EMAIL);
  });

  it('quien no es administrador no lo ve', async () => {
    card('instructor', sender());
    await screen.findByRole('heading', { name: NAME });
    expect(screen.queryByRole('button', { name: copy.createFor(NAME) })).toBeNull();
    expect(screen.queryByText(copy.hint)).toBeNull();
  });
});

describe('textos del enlace para la contraseña', () => {
  it('van sin dos puntos ni signos de exclamación', () => {
    const values = [
      copy.create,
      copy.createFor(NAME),
      copy.reset,
      copy.resetFor(NAME),
      copy.hint,
      copy.confirmTitle(EMAIL),
      copy.confirmBody,
      copy.confirm,
      copy.sending,
      copy.sent(EMAIL),
      copy.wait(1),
      copy.wait(30),
      copy.noEmail,
      ...Object.values(copy.errors),
    ];
    for (const value of values) expect(value).not.toMatch(/[:!¡]/);
    expect(copy.wait(1)).toBe('Podrás mandarlo otra vez en 1 segundo.');
  });
});
