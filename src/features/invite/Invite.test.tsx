// @vitest-environment jsdom
// Invitar (E1). El enlace con copiar y compartir, el número de registrados sin nombres, y el enlace que se abre sin cuenta
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccess } from '@/app/accessState';
import { useCloud } from '@/app/cloudState';
import { PENDING_INVITE_KEY, readPendingInvite } from '@/data/attribution/pendingInvite';
import type { MyCommissions } from '@/data/attribution/myCommissions';
import type { MyCredits } from '@/data/attribution/myCredits';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { t } from '@/i18n/es-MX';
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

  describe('con la cuenta sin confirmar', () => {
    const open = (status: 'checking' | 'error') => {
      useCloud.setState({ state: { status } });
      const load = vi.fn(() => Promise.resolve({ token: TOKEN, registered: 1 }));
      render(
        <MemoryRouter>
          <InviteScreen load={load} />
        </MemoryRouter>,
      );
      return load;
    };
    const retryButton = () => screen.getByRole('button', { name: t.states.error.retry });
    afterEach(() => {
      useAccess.setState({ recheck: null });
    });

    it('mientras conecta dice que carga, sin pedir una cuenta, y al conectar muestra el enlace', async () => {
      const load = open('checking');
      expect(screen.getByText(text.loading)).toBeInTheDocument();
      expect(screen.queryByText(text.needsAccount)).toBeNull();
      expect(load).not.toHaveBeenCalled();
      act(() => {
        link(true);
      });
      expect(await screen.findByTestId('invite-link')).toHaveTextContent(`/i/${TOKEN}`);
    });

    it('si la conexión falló lo dice y Intentar de nuevo la revisa', async () => {
      const recheck = vi.fn();
      useAccess.setState({ recheck });
      open('error');
      expect(screen.getByRole('alert')).toHaveTextContent(text.errorTitle);
      expect(screen.queryByText(text.needsAccount)).toBeNull();
      fireEvent.click(retryButton());
      expect(recheck).toHaveBeenCalledOnce();
      // Mientras contesta se ve que está cargando
      expect(screen.getByText(text.loading)).toBeInTheDocument();
      act(() => {
        link(true);
      });
      expect(await screen.findByTestId('invite-link')).toBeInTheDocument();
    });

    it('sin el puente de la nube, Intentar de nuevo recarga la página', () => {
      const reload = vi.fn();
      vi.stubGlobal('location', { reload });
      try {
        open('error');
        fireEvent.click(retryButton());
        expect(reload).toHaveBeenCalledOnce();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('si vuelve a fallar regresa el aviso con su botón', () => {
      const recheck = vi.fn(() => {
        useCloud.setState({ state: { status: 'error' } });
      });
      useAccess.setState({ recheck });
      open('error');
      fireEvent.click(retryButton());
      fireEvent.click(retryButton());
      expect(recheck).toHaveBeenCalledTimes(2);
    });
  });
});

/** Una regla distinta a la sembrada en la base, para ver que sale del servidor y no del código */
const CREDITS: MyCredits = {
  enabled: true,
  rules: {
    percent: 14,
    availableAfterDays: 11,
    expiresMonths: 8,
    maxSharePercent: 35,
    withCoupon: true,
  },
  availableMxn: 0,
  pendingMxn: 0,
  nextExpiry: null,
  total: 0,
  rows: [],
};

const PROMOTER: MyCommissions = {
  promoter: true,
  active: true,
  availableMxn: 0,
  pendingMxn: 0,
  paidMxn: 0,
  balanceMxn: 0,
  total: 0,
  rows: [],
};

describe('créditos por invitar', () => {
  const nudge = referralsLaneText.nudge;
  const how = referralsLaneText.how;

  function open(
    loadCredits: () => Promise<MyCredits | null>,
    commissions: MyCommissions | null = { promoter: false },
  ) {
    link(true);
    render(
      <MemoryRouter>
        <InviteScreen
          load={() => Promise.resolve({ token: TOKEN, registered: 1 })}
          loadCredits={loadCredits}
          loadCommissions={() => Promise.resolve(commissions)}
        />
      </MemoryRouter>,
    );
    return screen.findByTestId('invite-link');
  }

  it('lo primero es que invitar da créditos, con la regla del servidor', async () => {
    const loadCredits = vi.fn(() => Promise.resolve(CREDITS));
    await open(loadCredits);
    expect(await screen.findByRole('heading', { level: 2, name: nudge.title })).toBeVisible();
    expect(screen.getByText(nudge.body(14).replaceAll('\u00a0', ' '))).toBeVisible();
    expect(screen.getByRole('region', { name: how.title })).toHaveTextContent('11 días');
    expect(screen.getByTestId('credits-available')).toBeVisible();
    expect(loadCredits).toHaveBeenCalledTimes(1);
  });

  it('un promotor vigente gana comisión, así que no se le prometen créditos', async () => {
    await open(() => Promise.resolve(CREDITS), PROMOTER);
    expect(
      await screen.findByRole('region', { name: referralsLaneText.commissions.title }),
    ).toBeVisible();
    expect(screen.queryByText(nudge.title)).toBeNull();
    expect(screen.queryByRole('region', { name: how.title })).toBeNull();
    expect(screen.queryByTestId('credits-available')).toBeNull();
  });

  it('sin saber si es promotor tampoco promete nada', async () => {
    await open(() => Promise.resolve(CREDITS), null);
    expect(await screen.findByText(text.restFailed)).toBeVisible();
    expect(screen.queryByText(nudge.title)).toBeNull();
    // Tampoco se le habla de comisiones a quien tal vez no las gana
    expect(screen.queryByText(referralsLaneText.commissions.loadFailedTitle)).toBeNull();
  });

  it('si los créditos no cargan queda el enlace sin promesa, y al reintentar sale la oferta', async () => {
    const loadCredits = vi
      .fn<() => Promise<MyCredits | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(CREDITS);
    await open(loadCredits);
    expect(await screen.findByText(text.restFailed)).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: text.linkLabel })).toBeVisible();
    expect(screen.getByText(text.description)).toBeVisible();
    expect(screen.getByRole('button', { name: text.copy })).toBeVisible();
    expect(screen.getByRole('button', { name: text.share })).toBeVisible();
    // Ni título, ni tarjeta, ni una palabra de créditos
    expect(document.body.textContent).not.toMatch(/crédit|gana/i);
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(nudge.body(14).replaceAll('\u00a0', ' '))).toBeVisible();
    expect(screen.queryByText(text.restFailed)).toBeNull();
    expect(screen.getByTestId('credits-available')).toBeVisible();
  });

  it('el enlace sale en cuanto llega, sin esperar a los créditos, y la oferta sale después', async () => {
    let answer: (credits: MyCredits) => void = () => undefined;
    await open(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    expect(screen.getByRole('button', { name: text.copy })).toBeVisible();
    expect(screen.queryByText(text.loading)).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: text.linkLabel })).toBeVisible();
    answer(CREDITS);
    expect(await screen.findByRole('heading', { level: 2, name: nudge.title })).toBeVisible();
  });

  it('a un promotor vigente no se le promete nada aunque los créditos no carguen', async () => {
    await open(() => Promise.resolve(null), PROMOTER);
    expect(
      await screen.findByRole('region', { name: referralsLaneText.commissions.title }),
    ).toBeVisible();
    expect(screen.queryByText(nudge.title)).toBeNull();
  });

  it('con los créditos apagados en el servidor el enlace va sin promesa', async () => {
    await open(() => Promise.resolve({ enabled: false }));
    expect(screen.getByRole('heading', { level: 2, name: text.linkLabel })).toBeVisible();
    expect(screen.queryByText(nudge.title)).toBeNull();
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
