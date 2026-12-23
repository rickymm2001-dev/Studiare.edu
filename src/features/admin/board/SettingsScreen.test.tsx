// @vitest-environment jsdom
// Configuración (lámina 11). Nada cambia hasta Guardar cambios, salir del panel con cambios avisa, la regalía se revisa antes de
// guardar y, si algo falla, lo que sí quedó deja de contar. Los nombres y los porcentajes de aquí son inventados
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import type { RoyaltyShare, SalesInsightsApi } from '@/data/admin/sales/types';
import { REGISTRATION_SETTING_KEY } from '@/data/cloud/invitations';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { adminEngagementText } from '@/i18n/adminEngagement';
import { t } from '@/i18n/es-MX';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { fail, ok } from '../courseAdminFakeApi';
import { SettingsScreen } from './SettingsScreen';

vi.setConfig({ testTimeout: 30_000 });

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const text = adminBoardText.settings;
const royalty = adminBoardText.royalty;
const registration = t.accounts.admin.invitations.registration;
const emails = adminEngagementText.delivery;
const notice = openingToolsText.notice;

/** La nube con los ajustes en memoria. failing son las llaves que no se dejan guardar */
function fakeCloud(failing: readonly string[] = [], noticeMissing = false) {
  const rpcs: string[] = [];
  const settings: Record<string, unknown> = {
    [REGISTRATION_SETTING_KEY]: false,
    email_delivery: { enabled: false, paused: [] },
  };
  const writes: string[] = [];
  holder.cloud = {
    rpc: (name: string, args?: Record<string, unknown>) => {
      rpcs.push(name);
      if (name === 'admin_site_notice') {
        return Promise.resolve(
          noticeMissing
            ? { data: null, error: { code: 'PGRST202', message: 'no existe' } }
            : { data: { enabled: false, text: '', tone: 'notice', updated_at: null }, error: null },
        );
      }
      if (name === 'admin_set_site_notice') {
        return Promise.resolve({
          data: { enabled: args?.p_enabled, text: args?.p_text, tone: args?.p_tone },
          error: null,
        });
      }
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
        maybeSingle: () => Promise.resolve({ data: { value: settings[key] }, error: null }),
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
  return { settings, writes, rpcs };
}

const SHARES: RoyaltyShare[] = [
  { label: 'Parte de prueba A', pct: 4 },
  { label: 'Parte de prueba B', pct: 2.5 },
];
const fakeSales = () => ({
  royalty: vi.fn<SalesInsightsApi['royalty']>(() => Promise.resolve(ok(SHARES))),
  saveRoyalty: vi.fn<SalesInsightsApi['saveRoyalty']>(() => Promise.resolve(ok(true))),
});

async function show(sales = fakeSales()) {
  const recount = vi.fn<() => void>();
  const tree = (visit: number) => (
    <RecountContext value={recount}>
      <CardNestingContext value={{ title: text.title, visit, page: true }}>
        <SettingsScreen sales={sales} />
      </CardNestingContext>
    </RecountContext>
  );
  const view = render(tree(1));
  await screen.findByRole('checkbox', { name: emails.switchLabel });
  return {
    recount,
    sales,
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
const pct = (n: number) => screen.getByRole('textbox', { name: royalty.pctOf(n) });
const part = (n: number) => screen.getByRole('textbox', { name: royalty.nameOf(n) });

describe('SettingsScreen', () => {
  it('cuenta los cambios y nada se guarda hasta Guardar cambios', async () => {
    const cloud = fakeCloud();
    const { user, recount, sales } = await show();
    expect(screen.getByText(text.nothingToSave)).toBeVisible();
    expect(button(text.save)).toBeDisabled();
    await user.click(button(registration.openAction));
    expect(screen.getByText(text.willOpen)).toBeVisible();
    await user.click(screen.getByRole('checkbox', { name: emails.switchLabel }));
    expect(screen.getByText(text.pending(2))).toBeVisible();
    expect(cloud.writes).toEqual([]);
    await user.click(button(text.save));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(cloud.settings).toMatchObject({
      [REGISTRATION_SETTING_KEY]: true,
      email_delivery: { enabled: true, paused: [] },
    });
    // Lo que no se tocó no se vuelve a escribir
    expect(sales.saveRoyalty).not.toHaveBeenCalled();
    expect(recount).toHaveBeenCalled();
    expect(button(text.save)).toBeDisabled();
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
              <SettingsScreen sales={fakeSales()} />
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
    const { comeBack, user, sales } = await show();
    await user.click(button(registration.openAction));
    cloud.settings.email_delivery = { enabled: true, paused: [] };
    comeBack();
    await waitFor(() => {
      expect(sales.royalty).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText(text.pending(1))).toBeVisible();
    cleanup();
    cloud.settings.email_delivery = { enabled: false, paused: [] };
    const again = await show();
    cloud.settings.email_delivery = { enabled: true, paused: [] };
    again.comeBack();
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: emails.switchLabel })).toBeChecked();
    });
    expect(screen.getByText(text.nothingToSave)).toBeVisible();
  });

  it('dice dónde se cambian las funciones y las reglas', async () => {
    fakeCloud();
    await show();
    expect(screen.getByText(adminSettingsText.drawerPointer)).toBeVisible();
  });

  it('trae el aviso para todos, que se guarda por su lado y no cuenta como cambio de Configuración', async () => {
    const cloud = fakeCloud();
    const { user } = await show();
    const card = within(await screen.findByRole('region', { name: notice.title }));
    await user.type(await card.findByLabelText(notice.textLabel), 'Mantenimiento a las 10');
    expect(screen.getByText(text.nothingToSave)).toBeInTheDocument();
    await user.click(card.getByRole('button', { name: notice.save }));
    expect(await card.findByText(notice.savedOff)).toBeInTheDocument();
    expect(cloud.rpcs).toContain('admin_set_site_notice');
    expect(cloud.writes).toEqual([]);
  });

  it('sin la función del aviso en el servidor, la tarjeta dice que llega con la próxima actualización y lo demás sirve', async () => {
    fakeCloud([], true);
    await show();
    const card = within(await screen.findByRole('region', { name: notice.title }));
    expect(await card.findByText(openingToolsText.unavailable)).toBeInTheDocument();
    expect(card.queryByLabelText(notice.textLabel)).toBeNull();
    expect(screen.getByRole('checkbox', { name: emails.switchLabel })).toBeEnabled();
  });

  it('la regalía se suma al escribirla y se guarda con sus partes', async () => {
    fakeCloud();
    const { user, sales } = await show();
    expect(part(1)).toHaveValue('Parte de prueba A');
    expect(pct(2)).toHaveValue('2.5');
    expect(screen.getByText(royalty.total(6.5))).toBeVisible();
    await user.click(button(royalty.remove('Parte de prueba B')));
    await user.click(button(royalty.add));
    await user.type(part(2), 'Parte de prueba C');
    await user.type(pct(2), '3,25');
    expect(screen.getByText(royalty.total(7.25))).toBeVisible();
    await user.click(button(text.save));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(sales.saveRoyalty).toHaveBeenCalledWith([
      { label: 'Parte de prueba A', pct: 4 },
      { label: 'Parte de prueba C', pct: 3.25 },
    ]);
  });

  it('con la regalía mal escrita no se guarda nada, tampoco lo demás', async () => {
    const cloud = fakeCloud();
    const { user, sales } = await show();
    await user.click(button(registration.openAction));
    await user.clear(pct(1));
    await user.type(pct(1), 'mucho');
    await user.click(button(text.save));
    expect(screen.getByText(royalty.errors.pct)).toBeVisible();
    expect(cloud.writes).toEqual([]);
    expect(sales.saveRoyalty).not.toHaveBeenCalled();
    // Al corregirla el aviso se quita
    await user.clear(pct(1));
    await user.type(pct(1), '4');
    expect(screen.queryByText(royalty.errors.pct)).not.toBeInTheDocument();
  });

  it('si algo no se pudo guardar lo dice, y lo que sí quedó deja de contar', async () => {
    const cloud = fakeCloud(['email_delivery']);
    const { user } = await show();
    await user.click(button(registration.openAction));
    await user.click(screen.getByRole('checkbox', { name: emails.switchLabel }));
    await user.click(button(text.save));
    expect(await screen.findByText(text.failed)).toBeVisible();
    expect(cloud.writes).toEqual([REGISTRATION_SETTING_KEY]);
    expect(button(text.save)).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: emails.switchLabel })).toBeChecked();
    expect(screen.queryByText(text.willOpen)).not.toBeInTheDocument();
  });

  it('lo que la base no acepta de la regalía se dice con sus palabras', async () => {
    fakeCloud();
    const sales = fakeSales();
    sales.saveRoyalty.mockResolvedValue(fail('invalid', 'Las partes suman demasiado.'));
    const { user } = await show(sales);
    await user.clear(pct(1));
    await user.type(pct(1), '5');
    await user.click(button(text.save));
    expect(await screen.findByText('Las partes suman demasiado.')).toBeVisible();
    expect(pct(1)).toHaveValue('5');
  });

  it('si la regalía no se pudo leer lo demás se puede cambiar igual', async () => {
    const cloud = fakeCloud();
    const sales = fakeSales();
    sales.royalty.mockResolvedValue(fail('network'));
    const { user } = await show(sales);
    expect(screen.getByText(royalty.unread)).toBeVisible();
    await user.click(button(registration.openAction));
    await user.click(button(text.save));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(cloud.writes).toEqual([REGISTRATION_SETTING_KEY]);
  });

  it('sin la nube lo dice y deja reintentar', async () => {
    render(<SettingsScreen sales={fakeSales()} />);
    const retry = await screen.findByRole('button', { name: /de nuevo|Reintentar/ });
    fakeCloud();
    await userEvent.setup().click(retry);
    await waitFor(() => {
      expect(button(registration.openAction)).toBeVisible();
    });
  });
});
