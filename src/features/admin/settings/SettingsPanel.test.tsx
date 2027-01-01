// @vitest-environment jsdom
// Funciones y Reglas, en sus dos pestañas de Ajustes. Con una API falsa, sin tocar la nube. Prender y apagar pide confirmar, las reglas mandan solo lo
// que cambió y dentro de su rango, lo de dinero solo se lee y, si el servidor no tiene las funciones, todo queda en lectura
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStoredFlags, writeStoredFlags, type StoredFlags } from '@/config/featureFlags';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { AdminSettingsApi, SettingsResult, SettingValues } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { AdminPlace } from '../placeFixture';
import { AdminSettingsPanel } from './AdminSettingsPanel';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  writeStoredFlags(null);
});

const copy = adminSettingsText;
const flags = copy.flags;
const rules = copy.rules;
const blog = flags.items.blog;
const cart = flags.items.courseCart;
const device = rules.items.device_policy;

const ok = <T,>(value: T): CourseAdminResult<T> => ({ ok: true, value });
const UNAVAILABLE: SettingsResult<never> = { ok: false, reason: 'unavailable' };

const SETTINGS: SettingValues = {
  device_policy: {
    requireCode: true,
    blockSwitching: false,
    releaseAlertAfter: 3,
    windowHours: 24,
    sessionChurnAfter: 10,
    manyDevicesAfter: 4,
  },
  playback_binge_policy: null,
  course_refunds: {
    windowDays: 7,
    maxWatchedPercent: 10,
    refundingStaleDays: 3,
    timezone: 'America/Mexico_City',
    manualTransferMethods: ['oxxo'],
  },
  waitlist_limits: { perIpPerHour: 5, globalPerHour: 5000 },
  alumni_review_limits: null,
  commissions: { availableAfterDays: 8, timezone: 'America/Mexico_City' },
  credits: null,
  billing_rules: null,
  course_checkout: { renewalWindowDays: 0 },
  plans: null,
};

function fakeApi(
  overrides: Partial<AdminSettingsApi> = {},
  stored: StoredFlags | null = { blog: false, courseCart: true },
) {
  return {
    readFlags: vi.fn(() => Promise.resolve(ok(stored))),
    setFlag: vi.fn((flag: string, enabled: boolean) =>
      Promise.resolve(ok({ ...stored, [flag]: enabled })),
    ),
    readSettings: vi.fn(() => Promise.resolve(ok(SETTINGS))),
    updateSetting: vi.fn((key: string, patch: Record<string, unknown>) =>
      Promise.resolve(ok({ ...(SETTINGS[key] as Record<string, unknown>), ...patch })),
    ),
    ...overrides,
  } satisfies AdminSettingsApi;
}

const tabPath = (tab: string) => `${panelsNav.paths.adminSettings}?tab=${tab}`;
const tabs = boardsText.admin.tabs;

/** Ajustes en su dirección, como lo abre el marco */
const show = (api: AdminSettingsApi, at = tabPath(panelsNav.adminTabs.settings.features)) => {
  const router = createMemoryRouter(
    [
      {
        path: panelsNav.paths.adminSettings,
        element: (
          <AdminPlace id={panelsNav.adminDrawers.settings}>
            <AdminSettingsPanel api={api} />
          </AdminPlace>
        ),
      },
    ],
    { initialEntries: [at] },
  );
  render(<RouterProvider router={router} />);
  return router;
};

const rowOf = (name: string) => {
  const row = screen.getByText(name, { selector: 'span' }).closest('li');
  if (!row) throw new Error(`No está la función ${name}`);
  return within(row);
};

const openRules = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('tab', { name: tabs.rules }));
  await screen.findByText(rules.intro);
};

/** Abre una regla y regresa lo que hay dentro */
const openRule = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  const list = within(screen.getByRole('list', { name: rules.pick }));
  await user.click(list.getByRole('button', { name: new RegExp(`^${title}`) }));
  return within(screen.getByRole('region', { name: title }));
};

const switchOf = (name: string) => screen.getByRole('switch', { name });

describe('Funciones', () => {
  it('lista cada función con su nombre, lo que hace y cómo está', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    expect(await screen.findByText(blog.name)).toBeVisible();
    expect(switchOf(blog.name)).not.toBeChecked();
    expect(switchOf(cart.name)).toBeChecked();
    // Lo que hace se abre con su botón, y el interruptor lo describe aunque esté guardado
    expect(rowOf(blog.name).getByText(blog.what)).not.toBeVisible();
    expect(switchOf(blog.name)).toHaveAccessibleDescription(blog.what);
    await user.click(screen.getByRole('button', { name: flags.about(blog.name) }));
    expect(rowOf(blog.name).getByText(blog.what)).toBeVisible();
    // Sin valor guardado en el servidor lo dice
    const partial = flags.items.partialExam;
    expect(switchOf(partial.name)).toHaveAccessibleDescription(`${partial.what} ${flags.factory}.`);
  });

  it('una que el servidor lee por su cuenta y no está guardada lo dice, y lo que ofrece es prenderla', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    const rewards = flags.items.referralRewards;
    await screen.findByText(rewards.name);
    const row = rowOf(rewards.name);
    // Se lee al abrir lo que hace, no en la lista, donde parecía una alarma
    const saidOff = () => row.getByText((text) => text.includes(flags.serverUnsaved));
    expect(saidOff()).not.toBeVisible();
    await user.click(row.getByRole('button', { name: flags.about(rewards.name) }));
    expect(saidOff()).toBeVisible();
    expect(switchOf(rewards.name)).not.toBeChecked();
    expect(switchOf(rewards.name)).toHaveAccessibleDescription(
      `${rewards.what} ${flags.serverUnsaved}.`,
    );
    await user.click(switchOf(rewards.name));
    await user.click(
      within(
        screen.getByRole('alertdialog', { name: flags.confirmOnTitle(rewards.name) }),
      ).getByRole('button', { name: flags.turnOn }),
    );
    expect(api.setFlag).toHaveBeenCalledWith('referralRewards', true);
    await waitFor(() => {
      expect(
        rowOf(rewards.name).queryByText((text) => text.includes(flags.serverUnsaved)),
      ).toBeNull();
    });
    expect(switchOf(rewards.name)).toBeChecked();
  });

  it('no muestra el segundo factor ni las banderas del ENARM', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    expect(screen.queryByText(/segundo factor obligatorio$/i)).toBeNull();
    expect(screen.queryByRole('switch', { name: /ENARM|segundo factor/i })).toBeNull();
    expect(screen.getByText(flags.hiddenNote)).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: flags.aboutHidden }));
    expect(screen.getByText(flags.hiddenNote)).toBeVisible();
  });

  it('prender pide confirmar y hasta entonces no guarda', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    const dialog = screen.getByRole('alertdialog', { name: flags.confirmOnTitle(blog.name) });
    expect(api.setFlag).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: flags.turnOn }));
    expect(api.setFlag).toHaveBeenCalledWith('blog', true);
    expect(
      await screen.findByText(`${flags.turnedOn(blog.name)} ${flags.reloadHint}`),
    ).toBeVisible();
    expect(switchOf(blog.name)).toBeChecked();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('al guardar, la copia de este navegador queda igual que el servidor', async () => {
    const user = userEvent.setup();
    // La copia de antes decía otra cosa, como cuando el admin abrió la app antes del cambio
    writeStoredFlags({ blog: false });
    show(fakeApi());
    await screen.findByText(blog.name);
    expect(readStoredFlags()).toEqual({ blog: false });
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    await screen.findByText(`${flags.turnedOn(blog.name)} ${flags.reloadHint}`);
    expect(readStoredFlags()).toEqual({ blog: true, courseCart: true });
  });

  it('si el guardado falla, la copia de este navegador no se toca', async () => {
    const user = userEvent.setup();
    writeStoredFlags({ blog: false });
    const api = fakeApi({
      setFlag: vi.fn(() => Promise.resolve({ ok: false as const, reason: 'network' as const })),
    });
    show(api);
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    await screen.findByRole('alert');
    expect(readStoredFlags()).toEqual({ blog: false });
  });

  it('cancelar deja todo como estaba', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(cart.name);
    await user.click(switchOf(cart.name));
    const dialog = screen.getByRole('alertdialog', { name: flags.confirmOffTitle(cart.name) });
    // Las que tocan cobros avisan antes
    expect(within(dialog).getByText(cart.warning)).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: panelsLaneText.courseAdmin.cancel }),
    );
    expect(api.setFlag).not.toHaveBeenCalled();
    expect(switchOf(cart.name)).toBeChecked();
  });

  it('si la base rechaza el cambio lo dice y no cambia el estado', async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      setFlag: vi.fn(() =>
        Promise.resolve({ ok: false, reason: 'not_admin' } as SettingsResult<StoredFlags>),
      ),
    });
    show(api);
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    expect(
      await within(screen.getByRole('alertdialog')).findByText(
        panelsLaneText.courseAdmin.failed.not_admin,
      ),
    ).toBeVisible();
    expect(switchOf(blog.name)).not.toBeChecked();
  });

  it('si el servidor todavía no tiene la función, queda en lectura y lo dice', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ setFlag: vi.fn(() => Promise.resolve(UNAVAILABLE)) });
    show(api);
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    expect(await screen.findByText(copy.readOnly)).toBeVisible();
    // Se sigue viendo cómo está cada una, sin poder cambiarla
    expect(switchOf(blog.name)).not.toBeChecked();
    expect(switchOf(blog.name)).toBeDisabled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // Y Reglas también queda en lectura
    await openRules(user);
    const open = within(screen.getByRole('tabpanel', { name: tabs.rules }));
    expect(open.getByText(copy.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: rules.save })).toBeNull();
    const form = await openRule(user, device.title);
    expect(form.getByLabelText(device.fields.windowHours.label)).toBeDisabled();
  });

  it('busca por nombre o por lo que hace, sin acentos, y filtra por prendidas y apagadas', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    const total = screen.getAllByRole('switch').length;
    const search = screen.getByRole('searchbox', { name: flags.search });
    await user.type(search, 'RESENAS');
    expect(switchOf(flags.items.courseReviews.name)).toBeVisible();
    expect(screen.queryByRole('switch', { name: blog.name })).toBeNull();
    await user.clear(search);
    await user.click(screen.getByRole('button', { name: new RegExp(`^${flags.onOnes}`) }));
    const on = screen.getAllByRole('switch');
    for (const item of on) expect(item).toBeChecked();
    await user.click(screen.getByRole('button', { name: new RegExp(`^${flags.offOnes}`) }));
    const off = screen.getAllByRole('switch');
    for (const item of off) expect(item).not.toBeChecked();
    // Entre las dos están todas
    expect(on.length + off.length).toBe(total);
    await user.type(search, 'xyzxyz');
    expect(screen.getByText(flags.noneTitle)).toBeVisible();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('el interruptor no se mueve hasta confirmar, y buscar otra cosa deja atrás la confirmación', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(cart.name);
    await user.click(switchOf(cart.name));
    expect(switchOf(cart.name)).toBeChecked();
    // Mientras se confirma se lee qué hace
    expect(rowOf(cart.name).getByText(cart.what)).toBeVisible();
    await user.type(screen.getByRole('searchbox', { name: flags.search }), 'carrito');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.setFlag).not.toHaveBeenCalled();
  });

  it('con un filtro puesto, el renglón guardado sale de la lista y el foco pasa al aviso', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    await user.click(screen.getByRole('button', { name: new RegExp(`^${flags.offOnes}`) }));
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    const note = await screen.findByText(`${flags.turnedOn(blog.name)} ${flags.reloadHint}`);
    expect(screen.queryByRole('switch', { name: blog.name })).toBeNull();
    await waitFor(() => {
      expect(note.parentElement).toHaveFocus();
    });
  });

  it('sin filtro, al guardar el foco regresa al interruptor', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    await screen.findByText(`${flags.turnedOn(blog.name)} ${flags.reloadHint}`);
    await waitFor(() => {
      expect(switchOf(blog.name)).toHaveFocus();
    });
  });

  it('mientras se guarda no se puede buscar ni filtrar, y el error sale en su renglón', async () => {
    const user = userEvent.setup();
    let fail: () => void = () => undefined;
    const setFlag = vi.fn(
      () =>
        new Promise<SettingsResult<StoredFlags>>((resolve) => {
          fail = () => {
            resolve({ ok: false, reason: 'network' });
          };
        }),
    );
    show(fakeApi({ setFlag }));
    await screen.findByText(blog.name);
    await user.click(switchOf(blog.name));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
    );
    const search = screen.getByRole('searchbox', { name: flags.search });
    const chip = screen.getByRole('button', { name: new RegExp(`^${flags.onOnes}`) });
    expect(search).toBeDisabled();
    expect(chip).toBeDisabled();
    fail();
    expect(
      await rowOf(blog.name).findByText(panelsLaneText.courseAdmin.failed.network),
    ).toBeVisible();
    expect(search).toBeEnabled();
    expect(chip).toBeEnabled();
  });

  it('si no se pudieron leer las funciones, lo dice con su reintento', async () => {
    const api = fakeApi({
      readFlags: vi.fn(() => Promise.resolve({ ok: false, reason: 'network' } as const)),
    });
    show(api);
    expect(await screen.findByText(panelsLaneText.courseAdmin.failed.network)).toBeVisible();
    expect(screen.getByRole('button', { name: panelsLaneText.courseAdmin.retry })).toBeVisible();
  });
});

describe('Reglas', () => {
  it('es una pestaña con su dirección, y un enlace o atrás la abren', async () => {
    const user = userEvent.setup();
    const router = show(fakeApi());
    await screen.findByText(blog.name);
    await openRules(user);
    expect(router.state.location.search).toBe('?tab=reglas');
    expect(screen.getByText(blog.name)).not.toBeVisible();
    await act(() => router.navigate(-1));
    expect(switchOf(blog.name)).toBeVisible();
    expect(screen.getByText(rules.intro)).not.toBeVisible();
    cleanup();
    const api = fakeApi();
    show(api, tabPath(panelsNav.adminTabs.settings.rules));
    expect(await screen.findByText(rules.intro)).toBeVisible();
    // Las funciones no se leen si nadie las abre
    expect(api.readFlags).not.toHaveBeenCalled();
  });

  it('muestra cada regla con lo guardado, o con el respaldo si no hay nada guardado', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    await openRules(user);
    const form = await openRule(user, device.title);
    expect(form.getByLabelText(device.fields.windowHours.label)).toHaveValue('24');
    expect(form.getByLabelText(device.fields.requireCode.label)).toBeChecked();
    // El rango de cada número va a la vista
    expect(form.getByText(new RegExp(rules.range(1, 168).replace('.', '\\.')))).toBeVisible();
    const binge = rules.items.playback_binge_policy;
    const bingeForm = await openRule(user, binge.title);
    expect(bingeForm.getByLabelText(binge.fields.ratioPercent.label)).toHaveValue('60');
  });

  it('cambiar de regla o ir a Funciones no pierde lo tecleado, y la lista dice cuál falta guardar', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(blog.name);
    // Las reglas se leen hasta que se abren
    expect(api.readSettings).not.toHaveBeenCalled();
    await openRules(user);
    const form = await openRule(user, device.title);
    const hours = form.getByLabelText(device.fields.windowHours.label);
    await user.clear(hours);
    await user.type(hours, '48');
    await openRule(user, rules.items.course_refunds.title);
    expect(hours).not.toBeVisible();
    await user.click(screen.getByRole('tab', { name: tabs.features }));
    expect(switchOf(blog.name)).toBeVisible();
    await user.click(screen.getByRole('tab', { name: tabs.rules }));
    const list = within(screen.getByRole('list', { name: rules.pick }));
    expect(list.getAllByText(rules.unsaved)).toHaveLength(1);
    const back = await openRule(user, device.title);
    expect(back.getByLabelText(device.fields.windowHours.label)).toHaveValue('48');
    await user.click(back.getByRole('button', { name: rules.discard }));
    expect(back.getByLabelText(device.fields.windowHours.label)).toHaveValue('24');
    expect(list.queryByText(rules.unsaved)).toBeNull();
    expect(api.updateSetting).not.toHaveBeenCalled();
  });

  it('en el teléfono la regla se elige en un selector', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    await openRules(user);
    await user.selectOptions(screen.getByRole('combobox', { name: rules.pick }), copy.money.title);
    expect(screen.getByRole('region', { name: copy.money.title })).toBeVisible();
    expect(screen.queryByRole('region', { name: device.title })).toBeNull();
  });

  it('guardar pide confirmar con lo que cambia y manda solo eso', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const form = await openRule(user, device.title);
    expect(form.getByRole('button', { name: rules.save })).toBeDisabled();
    const hours = form.getByLabelText(device.fields.windowHours.label);
    await user.clear(hours);
    await user.type(hours, '48');
    await user.click(form.getByRole('button', { name: rules.save }));
    const dialog = form.getByRole('alertdialog', { name: rules.confirmTitle(device.title) });
    expect(
      within(dialog).getByText(rules.change(device.fields.windowHours.label, '24', '48')),
    ).toBeVisible();
    expect(api.updateSetting).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: rules.confirm }));
    expect(api.updateSetting).toHaveBeenCalledWith('device_policy', { windowHours: 48 });
    expect(await screen.findByText(rules.saved(device.title))).toBeVisible();
    expect(form.getByLabelText(device.fields.windowHours.label)).toHaveValue('48');
    expect(form.getByRole('button', { name: rules.save })).toBeDisabled();
  });

  it('un valor fuera de rango se dice junto a su campo y no se manda', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const form = await openRule(user, device.title);
    const hours = form.getByLabelText(device.fields.windowHours.label);
    await user.clear(hours);
    await user.type(hours, '500');
    await user.click(form.getByRole('button', { name: rules.save }));
    expect(form.getByText(rules.errors.range(1, 168))).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.updateSetting).not.toHaveBeenCalled();
  });

  it('un rechazo de la base se lee en la confirmación, con su texto', async () => {
    const user = userEvent.setup();
    const message = 'El campo windowHours va de 1 a 168, sin decimales';
    const api = fakeApi({
      updateSetting: vi.fn(() =>
        Promise.resolve({ ok: false, reason: 'invalid', message } as SettingsResult<never>),
      ),
    });
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const form = await openRule(user, device.title);
    await user.click(form.getByLabelText(device.fields.blockSwitching.label));
    await user.click(form.getByRole('button', { name: rules.save }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: rules.confirm }),
    );
    expect(await within(screen.getByRole('alertdialog')).findByText(message)).toBeVisible();
  });

  it('la devolución avisa que los textos legales dicen lo mismo', async () => {
    const user = userEvent.setup();
    show(fakeApi());
    await screen.findByText(blog.name);
    await openRules(user);
    const refunds = rules.items.course_refunds;
    const form = await openRule(user, refunds.title);
    expect(form.getByText(rules.refundsLegal)).toBeVisible();
    expect(form.getByLabelText(refunds.fields.windowDays.label)).toHaveValue('7');
    // La zona horaria y las formas de pago de la devolución no se cambian aquí
    expect(form.getAllByRole('textbox')).toHaveLength(3);
  });

  it('sin la política de devoluciones en el servidor no deja inventarla', async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      readSettings: vi.fn(() => Promise.resolve(ok({ ...SETTINGS, course_refunds: null }))),
    });
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const refunds = rules.items.course_refunds;
    const form = await openRule(user, refunds.title);
    expect(form.getByText(rules.refundsMissing)).toBeVisible();
    expect(form.getByLabelText(refunds.fields.windowDays.label)).toBeDisabled();
    expect(form.queryByRole('button', { name: rules.save })).toBeNull();
  });

  it('del carrito solo se cambia cuántas cosas caben, dentro de su rango', async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      readSettings: vi.fn(() =>
        Promise.resolve(ok({ ...SETTINGS, course_cart: { maxItems: 8, minChargeMxn: null } })),
      ),
    });
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const cartRule = rules.items.course_cart;
    const form = await openRule(user, cartRule.title);
    // Un solo campo. Los montos del carrito no salen aquí
    expect(form.getAllByRole('textbox')).toHaveLength(1);
    const items = form.getByLabelText(cartRule.fields.maxItems.label);
    expect(items).toHaveValue('8');
    await user.clear(items);
    await user.type(items, '11');
    await user.click(form.getByRole('button', { name: rules.save }));
    expect(form.getByText(rules.errors.range(1, 10))).toBeVisible();
    expect(api.updateSetting).not.toHaveBeenCalled();
    await user.clear(items);
    await user.type(items, '5');
    await user.click(form.getByRole('button', { name: rules.save }));
    const dialog = form.getByRole('alertdialog', { name: rules.confirmTitle(cartRule.title) });
    await user.click(within(dialog).getByRole('button', { name: rules.confirm }));
    expect(api.updateSetting).toHaveBeenCalledWith('course_cart', { maxItems: 5 });
  });

  describe('el aviso por correo de acceso por vencer', () => {
    const expiry = rules.items.course_expiry_emails;
    const mails = rules.emailsConfirm;

    it('nace apagado y dice a la vista que manda correos a alumnos', async () => {
      const user = userEvent.setup();
      show(fakeApi());
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, expiry.title);
      expect(form.getByText(rules.emailsNote)).toBeVisible();
      expect(form.getByLabelText(expiry.fields.enabled.label)).not.toBeChecked();
      expect(form.getByLabelText(expiry.fields.includeMigration.label)).not.toBeChecked();
    });

    it('prenderlo pide una confirmación que dice que se mandan correos, y cancelar no guarda', async () => {
      const user = userEvent.setup();
      const api = fakeApi();
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, expiry.title);
      await user.click(form.getByLabelText(expiry.fields.enabled.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      const dialog = form.getByRole('alertdialog', { name: mails.title });
      expect(within(dialog).getByText(mails.body)).toBeVisible();
      expect(mails.body).toContain('MANDA CORREOS A ALUMNOS');
      expect(within(dialog).getByText(mails.warning)).toBeVisible();
      expect(
        within(dialog).getByText(rules.change(expiry.fields.enabled.label, rules.no, rules.yes)),
      ).toBeVisible();
      // No hay un Sí, guardar de paso. El botón dice lo que hace
      expect(within(dialog).queryByRole('button', { name: rules.confirm })).toBeNull();
      await user.click(
        within(dialog).getByRole('button', { name: panelsLaneText.courseAdmin.cancel }),
      );
      expect(api.updateSetting).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      // Sigue marcado en el formulario, sin guardar, y se puede volver a pedir
      await user.click(form.getByRole('button', { name: rules.save }));
      await user.click(
        within(form.getByRole('alertdialog', { name: mails.title })).getByRole('button', {
          name: mails.confirm,
        }),
      );
      expect(api.updateSetting).toHaveBeenCalledTimes(1);
      expect(api.updateSetting).toHaveBeenCalledWith('course_expiry_emails', { enabled: true });
      expect(await screen.findByText(rules.saved(expiry.title))).toBeVisible();
    });

    it('apagarlo se confirma como cualquier otra regla', async () => {
      const user = userEvent.setup();
      const api = fakeApi({
        readSettings: vi.fn(() =>
          Promise.resolve(
            ok({ ...SETTINGS, course_expiry_emails: { enabled: true, includeMigration: false } }),
          ),
        ),
      });
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, expiry.title);
      await user.click(form.getByLabelText(expiry.fields.enabled.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      const dialog = form.getByRole('alertdialog', { name: rules.confirmTitle(expiry.title) });
      expect(within(dialog).queryByText(mails.warning)).toBeNull();
      await user.click(within(dialog).getByRole('button', { name: rules.confirm }));
      expect(api.updateSetting).toHaveBeenCalledWith('course_expiry_emails', { enabled: false });
    });

    it('estando prendido, sumar a los alumnos migrados también avisa que salen correos', async () => {
      const user = userEvent.setup();
      const api = fakeApi({
        readSettings: vi.fn(() =>
          Promise.resolve(
            ok({ ...SETTINGS, course_expiry_emails: { enabled: true, includeMigration: false } }),
          ),
        ),
      });
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, expiry.title);
      await user.click(form.getByLabelText(expiry.fields.includeMigration.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      const dialog = form.getByRole('alertdialog', { name: mails.title });
      await user.click(within(dialog).getByRole('button', { name: mails.confirm }));
      expect(api.updateSetting).toHaveBeenCalledWith('course_expiry_emails', {
        includeMigration: true,
      });
    });

    it('apagado, marcar solo a los migrados no manda nada y se confirma normal', async () => {
      const user = userEvent.setup();
      const api = fakeApi();
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, expiry.title);
      await user.click(form.getByLabelText(expiry.fields.includeMigration.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      expect(
        form.getByRole('alertdialog', { name: rules.confirmTitle(expiry.title) }),
      ).toBeVisible();
    });

    it('si el servidor todavía no tiene la función, no deja marcarlo', async () => {
      const user = userEvent.setup();
      const api = fakeApi({ setFlag: vi.fn(() => Promise.resolve(UNAVAILABLE)) });
      show(api);
      await screen.findByText(blog.name);
      // Una escritura que el servidor no conoce deja todo el panel en lectura
      await user.click(switchOf(blog.name));
      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: flags.turnOn }),
      );
      await openRules(user);
      const form = await openRule(user, expiry.title);
      expect(form.getByLabelText(expiry.fields.enabled.label)).toBeDisabled();
      expect(form.queryByRole('button', { name: rules.save })).toBeNull();
    });
  });

  describe('el respaldo de video con YouTube', () => {
    const video = rules.items.video_force_youtube;
    const youtube = rules.videoConfirm;

    it('nace apagado y explica a la vista qué se pierde', async () => {
      const user = userEvent.setup();
      show(fakeApi());
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, video.title);
      expect(form.getByText(rules.videoNote)).toBeVisible();
      expect(form.queryByText(rules.emailsNote)).toBeNull();
      expect(form.getByLabelText(video.fields.enabled.label)).not.toBeChecked();
    });

    it('prenderlo pide una confirmación aparte, y cancelar no guarda', async () => {
      const user = userEvent.setup();
      const api = fakeApi();
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, video.title);
      await user.click(form.getByLabelText(video.fields.enabled.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      const dialog = form.getByRole('alertdialog', { name: youtube.title });
      expect(within(dialog).getByText(youtube.body)).toBeVisible();
      expect(within(dialog).getByText(youtube.warning)).toBeVisible();
      expect(
        within(dialog).getByText(rules.change(video.fields.enabled.label, rules.no, rules.yes)),
      ).toBeVisible();
      expect(within(dialog).queryByRole('button', { name: rules.confirm })).toBeNull();
      await user.click(
        within(dialog).getByRole('button', { name: panelsLaneText.courseAdmin.cancel }),
      );
      expect(api.updateSetting).not.toHaveBeenCalled();
      await user.click(form.getByRole('button', { name: rules.save }));
      await user.click(
        within(form.getByRole('alertdialog', { name: youtube.title })).getByRole('button', {
          name: youtube.confirm,
        }),
      );
      expect(api.updateSetting).toHaveBeenCalledTimes(1);
      expect(api.updateSetting).toHaveBeenCalledWith('video_force_youtube', { enabled: true });
      expect(await screen.findByText(rules.saved(video.title))).toBeVisible();
    });

    it('apagarlo regresa a Bunny y se confirma como cualquier otra regla', async () => {
      const user = userEvent.setup();
      const api = fakeApi({
        readSettings: vi.fn(() =>
          Promise.resolve(ok({ ...SETTINGS, video_force_youtube: { enabled: true } })),
        ),
      });
      show(api);
      await screen.findByText(blog.name);
      await openRules(user);
      const form = await openRule(user, video.title);
      expect(form.getByLabelText(video.fields.enabled.label)).toBeChecked();
      await user.click(form.getByLabelText(video.fields.enabled.label));
      await user.click(form.getByRole('button', { name: rules.save }));
      const dialog = form.getByRole('alertdialog', { name: rules.confirmTitle(video.title) });
      expect(within(dialog).queryByText(youtube.warning)).toBeNull();
      await user.click(within(dialog).getByRole('button', { name: rules.confirm }));
      expect(api.updateSetting).toHaveBeenCalledWith('video_force_youtube', { enabled: false });
    });
  });

  it('las reglas de dinero solo se leen', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    show(api);
    await screen.findByText(blog.name);
    await openRules(user);
    const box = await openRule(user, copy.money.title);
    expect(box.getByText(copy.money.note)).toBeVisible();
    const commissions = box
      .getByRole('heading', { name: copy.money.items.commissions })
      .closest('section');
    if (!commissions) throw new Error('No está la sección de comisiones');
    expect(within(commissions).getByText(copy.money.fields.availableAfterDays)).toBeVisible();
    expect(within(commissions).getByText('8')).toBeVisible();
    expect(within(commissions).queryByRole('textbox')).toBeNull();
    expect(within(commissions).queryByRole('button')).toBeNull();
    // Lo que no está guardado lo dice
    expect(box.getAllByText(copy.money.empty).length).toBeGreaterThan(0);
    expect(box.queryByRole('textbox')).toBeNull();
    // Pide las claves de dinero solo para leerlas, nunca las manda a guardar
    expect(api.readSettings).toHaveBeenCalledWith(
      expect.arrayContaining([
        'commissions',
        'credits',
        'billing_rules',
        'course_checkout',
        'plans',
      ]),
    );
  });
});
