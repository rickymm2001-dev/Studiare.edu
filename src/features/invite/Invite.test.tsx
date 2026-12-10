// @vitest-environment jsdom
// Invitar (E1). El enlace con copiar y compartir, el número de registrados sin nombres, y el enlace que se abre sin cuenta
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { PENDING_INVITE_KEY, readPendingInvite } from '@/data/attribution/pendingInvite';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { InviteLanding } from './InviteLanding';
import { InviteScreen } from './InviteScreen';

const TOKEN = '0123456789abcdef0123456789abcdef';
const text = referralsLaneText.invite;

// La construcción de pruebas tiene la nube configurada para que el enlace guarde su token
vi.mock('@/data/cloud/client', () => ({
  cloudConfigured: () => true,
  getCloud: () => null,
  loadCloud: () => Promise.resolve(null),
}));

const link = (linked: boolean) => {
  useCloud.setState({
    state: linked
      ? ({ status: 'linked', identity: { authId: 'a' } } as never)
      : ({ status: 'signed-out' } as never),
  });
};

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  link(false);
});

describe('pantalla Invitar', () => {
  it('muestra el enlace con solo el token y cuántas personas se registraron', async () => {
    link(true);
    render(
      <MemoryRouter>
        <InviteScreen load={() => Promise.resolve({ token: TOKEN, registered: 3 })} />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('invite-link')).toHaveTextContent(`/i/${TOKEN}`);
    expect(screen.getByTestId('invite-count')).toHaveTextContent(text.registered(3));
    // Sin promesas de dinero ni de créditos
    expect(document.body.textContent).not.toMatch(/\$|crédit|comisi|gana/i);
  });

  it('con cero registrados lo dice sin inventar nada', async () => {
    link(true);
    render(
      <MemoryRouter>
        <InviteScreen load={() => Promise.resolve({ token: TOKEN, registered: 0 })} />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('invite-count')).toHaveTextContent(text.registeredNone);
  });

  it('copia el enlace', async () => {
    link(true);
    const copy = vi.fn(() => Promise.resolve());
    render(
      <MemoryRouter>
        <InviteScreen
          load={() => Promise.resolve({ token: TOKEN, registered: 1 })}
          shareDeps={{ copy }}
        />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: text.copy }));
    await waitFor(() => {
      expect(copy).toHaveBeenCalledWith(expect.stringContaining(`/i/${TOKEN}`));
    });
    expect(await screen.findByText(text.copied)).toBeInTheDocument();
  });

  it('comparte con el menú del sistema, y cancelar no copia', async () => {
    link(true);
    const copy = vi.fn(() => Promise.resolve());
    const share = vi.fn(() => Promise.reject(new DOMException('x', 'AbortError')));
    render(
      <MemoryRouter>
        <InviteScreen
          load={() => Promise.resolve({ token: TOKEN, registered: 1 })}
          shareDeps={{ copy, share }}
        />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: text.share }));
    await waitFor(() => {
      expect(share).toHaveBeenCalled();
    });
    expect(copy).not.toHaveBeenCalled();
  });

  it('si falla ofrece volver a cargar', async () => {
    link(true);
    const load = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ token: TOKEN, registered: 2 });
    render(
      <MemoryRouter>
        <InviteScreen load={load} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /intentar|reintentar|de nuevo/i }));
    expect(await screen.findByTestId('invite-link')).toBeInTheDocument();
  });

  it('sin cuenta conectada pide conectarla y no llama a la nube', () => {
    link(false);
    const load = vi.fn();
    render(
      <MemoryRouter>
        <InviteScreen load={load} />
      </MemoryRouter>,
    );
    expect(screen.getByText(text.needsAccount)).toBeInTheDocument();
    expect(load).not.toHaveBeenCalled();
  });
});

function renderLanding(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/i/:token" element={<InviteLanding />} />
        <Route path="/bienvenida" element={<p>bienvenida</p>} />
        <Route path="/" element={<p>inicio</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('enlace abierto', () => {
  it('sin cuenta guarda el token y sigue a la bienvenida', async () => {
    link(false);
    renderLanding(`/i/${TOKEN}`);
    expect(await screen.findByText('bienvenida')).toBeInTheDocument();
    expect(readPendingInvite()).toBe(TOKEN);
  });

  it('el primer enlace abierto gana: abrir otro después no lo cambia', async () => {
    link(false);
    const other = 'fedcba9876543210fedcba9876543210';
    renderLanding(`/i/${TOKEN}`);
    expect(await screen.findByText('bienvenida')).toBeInTheDocument();
    cleanup();
    renderLanding(`/i/${other}`);
    expect(await screen.findByText('bienvenida')).toBeInTheDocument();
    expect(readPendingInvite()).toBe(TOKEN);
  });

  it('con sesión iniciada no guarda nada', async () => {
    link(true);
    renderLanding(`/i/${TOKEN}`);
    expect(await screen.findByText('inicio')).toBeInTheDocument();
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull();
  });

  it('un token con otra forma no se guarda', async () => {
    link(false);
    renderLanding('/i/no-es-un-token');
    expect(await screen.findByText('bienvenida')).toBeInTheDocument();
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull();
  });
});
