// @vitest-environment jsdom
// Configuración (lámina 11). Nada cambia hasta Guardar cambios, salir del panel con cambios avisa y, si algo falla, lo que sí
// quedó deja de contar. La regalía se prueba en payments/RoyaltyDrawer.test.tsx y el aviso en SiteNoticeCard.test.tsx
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { REGISTRATION_SETTING_KEY } from '@/data/cloud/invitations';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { adminEngagementText } from '@/i18n/adminEngagement';
import { t } from '@/i18n/es-MX';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { FAILED_EMAILS_PATH } from '../adminPlaces';
import { SettingsScreen } from './SettingsScreen';

vi.setConfig({ testTimeout: 30_000 });

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const text = adminBoardText.settings;
const registration = t.accounts.admin.invitations.registration;
const emails = adminEngagementText.delivery;

/** La nube con los ajustes en memoria. failing son las llaves que no se dejan guardar */
function fakeCloud(failing: readonly string[] = []) {
  const rpcs: string[] = [];
  const settings: Record<string, unknown> = {
    [REGISTRATION_SETTING_KEY]: false,
    email_delivery: { enabled: false, paused: [] },
  };
  const writes: string[] = [];
  const reads: string[] = [];
  holder.cloud = {
    rpc: (name: string) => {
      rpcs.push(name);
      return Promise.resolve({
        data: name === 'admin_email_overview' ? { days: 7, kinds: [] } : [],
        error: null,
      });
    },
    from: () => {
      let key = '';
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => {
          key = value;
          return query;
        },
        maybeSingle: () => {
          reads.push(key);
          return Promise.resolve({ data: { value: settings[key] }, error: null });
        },
        upsert: (row: { key: string; value: unknown }) => {
          if (failing.includes(row.key)) return Promise.resolve({ error: { code: '42501' } });
          writes.push(row.key);
          settings[row.key] = row.value;
          return Promise.resolve({ error: null });
        },
      };
      return query;
    },
  };
  return { settings, writes, reads, rpcs };
}

async function show() {
  const recount = vi.fn<() => void>();
  const tree = (visit: number) => (
    <MemoryRouter>
      <RecountContext value={recount}>
        <CardNestingContext value={{ title: text.title, visit, page: true }}>
          <SettingsScreen />
        </CardNestingContext>
      </RecountContext>
    </MemoryRouter>
  );
  const view = render(tree(1));
  await screen.findByRole('switch', { name: emails.switchLabel });
  return {
    recount,
    user: userEvent.setup(),
    /** Se fue a otro apartado y regresó. El marco deja puesta la pantalla y solo cuenta la visita */
    comeBack: () => {
      view.rerender(tree(2));
    },
  };
}

beforeEach(() => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'yo', email: 'yo@ejemplo.mx', role: 'admin', alias: null },
    },
  });
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
});

const button = (name: string) => screen.getByRole('button', { name });

describe('SettingsScreen', () => {
  it('cuenta los cambios y nada se guarda hasta Guardar cambios', async () => {
    const cloud = fakeCloud();
    const { user, recount } = await show();
    // Sin cambios no hay barra que estorbe abajo
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
    expect(screen.queryByText(text.nothingToSave)).toBeNull();
    await user.click(button(registration.openAction));
    expect(screen.getByText(text.willOpen)).toBeVisible();
    await user.click(screen.getByRole('switch', { name: emails.switchLabel }));
    expect(screen.getByText(text.pending(2))).toBeVisible();
    expect(cloud.writes).toEqual([]);
    await user.click(button(text.save));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(cloud.settings).toMatchObject({
      [REGISTRATION_SETTING_KEY]: true,
      email_delivery: { enabled: true, paused: [] },
    });
    expect(recount).toHaveBeenCalled();
    // Se queda lo que dice cómo quedó, con el foco, y el botón se va
    expect(screen.getByText(text.saved)).toHaveFocus();
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
  });

  it('el aviso de guardado no sigue ahí al regresar otro día al apartado', async () => {
    fakeCloud();
    const { user, comeBack } = await show();
    await user.click(button(registration.openAction));
    await user.click(button(text.save));
    expect(await screen.findByText(text.saved)).toBeVisible();
    comeBack();
    await waitFor(() => {
      expect(screen.queryByText(text.saved)).toBeNull();
    });
    expect(screen.queryByText(text.nothingToSave)).toBeNull();
  });

  it('Correo fallido en Inicio llega a la lista, con desplazamiento y foco, y solo una vez', async () => {
    fakeCloud();
    const scrolled = vi.fn<(this: Element) => void>();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        scrolled.call(this);
      },
    });
    try {
      const router = createMemoryRouter([{ path: '/admin/*', element: <SettingsScreen /> }], {
        initialEntries: [FAILED_EMAILS_PATH],
      });
      render(<RouterProvider router={router} />);
      const list = await screen.findByRole('region', {
        name: adminEngagementText.failedList.title,
      });
      await waitFor(() => {
        expect(list).toHaveFocus();
      });
      expect(scrolled.mock.contexts).toEqual([list]);
      // Cambiar algo después no vuelve a jalar la pantalla
      const user = userEvent.setup();
      await user.click(button(registration.openAction));
      expect(scrolled).toHaveBeenCalledTimes(1);
      cleanup();
      // Entrar a Configuración por su menú no mueve nada
      await show();
      await screen.findByRole('region', { name: adminEngagementText.failedList.title });
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('ir a otro apartado no pierde el borrador. Salir de Administración avisa y, si se sale, no guarda nada', async () => {
    const cloud = fakeCloud();
    const user = userEvent.setup();
    const { admin, adminSettings } = panelsNav.paths;
    const router = createMemoryRouter(
      [
        {
          path: `${admin}/*`,
          element: (
            <>
              <Link to={admin}>Inicio del panel</Link>
              <Link to="/">Fuera del panel</Link>
              <SettingsScreen />
            </>
          ),
        },
        { path: '/', element: <p>Otra parte de la app</p> },
      ],
      { initialEntries: [adminSettings] },
    );
    render(<RouterProvider router={router} />);
    await user.click(await screen.findByRole('button', { name: registration.openAction }));
    await user.click(screen.getByRole('link', { name: 'Inicio del panel' }));
    expect(router.state.location.pathname).toBe(admin);
    expect(screen.getByText(text.pending(1))).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Fuera del panel' }));
    expect(await screen.findByText(text.leaveTitle)).toBeVisible();
    await user.click(button(text.stay));
    expect(screen.getByText(text.pending(1))).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Fuera del panel' }));
    await user.click(await screen.findByRole('button', { name: text.leave }));
    expect(await screen.findByText('Otra parte de la app')).toBeVisible();
    expect(cloud.writes).toEqual([]);
  });

  it('al regresar vuelve a leer, pero con un borrador a medias deja el borrador', async () => {
    const cloud = fakeCloud();
    const { comeBack, user } = await show();
    const reads = cloud.reads.length;
    await user.click(button(registration.openAction));
    cloud.settings.email_delivery = { enabled: true, paused: [] };
    comeBack();
    await waitFor(() => {
      expect(cloud.reads.length).toBeGreaterThan(reads);
    });
    expect(screen.getByText(text.pending(1))).toBeVisible();
    cleanup();
    cloud.settings.email_delivery = { enabled: false, paused: [] };
    const again = await show();
    cloud.settings.email_delivery = { enabled: true, paused: [] };
    again.comeBack();
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: emails.switchLabel })).toBeChecked();
    });
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
  });

  it('dice dónde quedaron la regalía y el aviso para todos, y ya no los trae', async () => {
    const cloud = fakeCloud();
    await show();
    const pointer = adminSettingsText.drawerPointer;
    expect(screen.getByRole('link', { name: pointer.royaltyLink })).toHaveAttribute(
      'href',
      '/admin/ventas?tab=pagos',
    );
    expect(screen.getByRole('link', { name: pointer.noticeLink })).toHaveAttribute(
      'href',
      '/admin/avisos?tab=aviso',
    );
    expect(screen.queryByText(adminBoardText.royalty.title)).toBeNull();
    expect(cloud.rpcs).not.toContain('admin_site_notice');
    expect(screen.getByRole('switch', { name: emails.switchLabel })).toBeEnabled();
  });

  it('Descartar regresa a lo guardado sin escribir nada', async () => {
    const cloud = fakeCloud();
    const { user } = await show();
    const discard = adminSettingsText.rules.discard;
    expect(screen.queryByRole('button', { name: discard })).toBeNull();
    await user.click(button(registration.openAction));
    await user.click(screen.getByRole('switch', { name: emails.switchLabel }));
    await user.click(button(discard));
    expect(screen.getByText(text.nothingToSave)).toBeVisible();
    // El foco no se pierde al irse el botón
    expect(screen.getByText(text.nothingToSave)).toHaveFocus();
    expect(button(registration.openAction)).toBeVisible();
    expect(screen.getByRole('switch', { name: emails.switchLabel })).not.toBeChecked();
    expect(cloud.writes).toEqual([]);
  });

  it('si algo no se pudo guardar lo dice, y lo que sí quedó deja de contar', async () => {
    const cloud = fakeCloud(['email_delivery']);
    const { user } = await show();
    await user.click(button(registration.openAction));
    await user.click(screen.getByRole('switch', { name: emails.switchLabel }));
    await user.click(button(text.save));
    expect(await screen.findByText(text.failed)).toBeVisible();
    expect(cloud.writes).toEqual([REGISTRATION_SETTING_KEY]);
    expect(button(text.save)).toBeEnabled();
    expect(screen.getByRole('switch', { name: emails.switchLabel })).toBeChecked();
    expect(screen.queryByText(text.willOpen)).not.toBeInTheDocument();
  });

  it('sin la nube lo dice y deja reintentar', async () => {
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    const retry = await screen.findByRole('button', { name: /de nuevo|Reintentar/ });
    fakeCloud();
    await userEvent.setup().click(retry);
    await waitFor(() => {
      expect(button(registration.openAction)).toBeVisible();
    });
  });
});
