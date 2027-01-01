// @vitest-environment jsdom
// Sección Correos y alertas de Plataforma (pantalla 25, B15). Sin la nube no se cambia nada. Con la nube lee
// los interruptores y los conteos, prende y pausa, y manda el error de prueba. Todo se imita en memoria.
import { FunctionsFetchError } from '@supabase/supabase-js';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { adminEngagementText as text } from '@/i18n/adminEngagement';
import { EngagementSettings } from './EngagementSettings';

vi.setConfig({ testTimeout: 30_000 });

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

// Las pruebas técnicas solo salen en la construcción del ENARM
const audience = vi.hoisted(() => ({ pregrado: true }));
vi.mock('@/config/audience', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isPregradoBuild: () => audience.pregrado,
}));

const COURSE_KINDS = [
  'course_payment_pending',
  'course_purchase',
  'daily_review_reminder',
  'invoice_requested',
];
// De la suscripción y de la revisión médica del ENARM. La base los sigue contando
const ENARM_KINDS = ['content_report', 'distractor_flags', 'pass_expiring', 'trial_ending'];
// migration_welcome lo manda el script de la migración y no pasa por la cola. La base lo cuenta igual
const KINDS = [...COURSE_KINDS, ...ENARM_KINDS, 'migration_welcome', 'tipo_nuevo'];

interface Options {
  settings?: Record<string, unknown>;
  overview?: Record<string, { queued: number; sent: number; skipped: number; failed: number }>;
  failUpserts?: boolean;
  failRead?: boolean;
  invoke?: () => Promise<{ data: unknown; error: unknown }>;
  overviewError?: string;
  /** Lo que responde admin_failed_emails en cada lectura. Sin esto la base todavía no tiene la función */
  failedEmails?: { data: unknown; error: unknown }[];
  /** Lo que responde admin_requeue_email */
  requeue?: { data: unknown; error: unknown };
}

interface FakeState {
  upserts: { key: string; value: unknown }[];
  rpc: [string, unknown][];
  invoked: string[];
}

function fakeCloud(options: Options = {}): FakeState {
  const state: FakeState = { upserts: [], rpc: [], invoked: [] };
  const settings: Record<string, unknown> = {
    email_delivery: { enabled: false, paused: [] },
    analytics: { enabled: false },
    ...options.settings,
  };
  holder.cloud = {
    rpc: (name: string, args: unknown) => {
      if (name === 'admin_failed_emails') {
        const replies = options.failedEmails;
        if (!replies) return Promise.resolve({ data: null, error: { code: 'PGRST202' } });
        const reads = state.rpc.filter(([called]) => called === name).length;
        state.rpc.push([name, args]);
        return Promise.resolve(replies[Math.min(reads, replies.length - 1)]);
      }
      state.rpc.push([name, args]);
      if (name === 'admin_requeue_email') {
        return Promise.resolve(options.requeue ?? { data: { ok: true }, error: null });
      }
      if (options.overviewError) {
        return Promise.resolve({ data: null, error: { code: options.overviewError } });
      }
      return Promise.resolve({
        data: {
          days: 7,
          kinds: KINDS.map((kind) => ({
            kind,
            queued: 0,
            sent: 0,
            skipped: 0,
            failed: 0,
            ...options.overview?.[kind],
          })),
        },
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
        maybeSingle: () =>
          Promise.resolve(
            options.failRead
              ? { data: null, error: { code: '500' } }
              : { data: { value: settings[key] }, error: null },
          ),
        upsert: (row: { key: string; value: unknown }) => {
          state.upserts.push({ key: row.key, value: row.value });
          if (options.failUpserts) return Promise.resolve({ error: { code: '42501' } });
          settings[row.key] = row.value;
          return Promise.resolve({ error: null });
        },
      };
      return query;
    },
    functions: {
      invoke: (name: string) => {
        state.invoked.push(name);
        return (
          options.invoke ?? (() => Promise.resolve({ data: { result: 'sent' }, error: null }))
        )();
      },
    },
  };
  return state;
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
  audience.pregrado = true;
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
});

const open = (title: string) => {
  const summary = screen.getByText(title).closest('summary') as HTMLElement;
  return userEvent.click(summary);
};
/** El botón del error de prueba, que está guardado en Pruebas técnicas */
const alertButton = async () => {
  await screen.findByRole('checkbox', { name: text.delivery.switchLabel });
  await open(text.technical.title);
  return screen.getByRole('button', { name: text.alerts.button });
};
const row = (label: string) => screen.getByText(label).closest('li') as HTMLElement;

describe('Correos y alertas, sin la nube', () => {
  it('explica que los interruptores viven en el servidor y no ofrece cambiar nada', () => {
    useCloud.setState({ state: { status: 'off' } });
    render(<EngagementSettings />);
    expect(screen.getByRole('heading', { name: text.title })).toBeVisible();
    expect(screen.getByText(text.needsCloud)).toBeVisible();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.alerts.button })).not.toBeInTheDocument();
  });
});

describe('Correos y alertas, envío de correos', () => {
  it('cada tipo dice qué pasa con él en pausa, y el que no pasa por la cola no se ofrece', async () => {
    fakeCloud({
      settings: {
        email_delivery: {
          enabled: true,
          paused: ['course_purchase', 'invoice_requested', 'tipo_nuevo'],
        },
      },
    });
    render(<EngagementSettings />);
    await screen.findByRole('switch', { name: text.delivery.switchLabel });
    expect(
      within(row(text.kinds.course_purchase as string)).getByText(text.pauseEffect.lost),
    ).toBeVisible();
    expect(
      within(row(text.kinds.invoice_requested as string)).getByText(text.pauseEffect.waits),
    ).toBeVisible();
    // El que no está en pausa no lo repite
    const sending = within(row(text.kinds.daily_review_reminder as string));
    for (const effect of Object.values(text.pauseEffect))
      expect(sending.queryByText(effect)).toBeNull();
    // Uno que la app no conoce sale con su nombre técnico y sin decir nada que no se sabe
    const unknown = within(row('tipo_nuevo'));
    for (const effect of Object.values(text.pauseEffect))
      expect(unknown.queryByText(effect)).toBeNull();
    expect(screen.queryByText(text.kinds.migration_welcome as string)).toBeNull();
    expect(screen.queryByText('migration_welcome')).toBeNull();
  });

  it('muestra el interruptor apagado de fábrica y los conteos por tipo y estado', async () => {
    const state = fakeCloud({
      overview: {
        daily_review_reminder: { queued: 3, sent: 40, skipped: 5, failed: 2 },
        course_purchase: { queued: 0, sent: 1, skipped: 0, failed: 0 },
        // Del ENARM, que no cuenta en los totales
        trial_ending: { queued: 9, sent: 9, skipped: 9, failed: 9 },
      },
    });
    render(<EngagementSettings />);
    expect(
      await screen.findByRole('switch', { name: text.delivery.switchLabel }),
    ).not.toBeChecked();
    // Los totales de todos los tipos juntos, y lo de cada uno en su renglón sin los ceros
    expect(screen.getByText(text.counts.caption(7))).toBeVisible();
    for (const [status, total] of [
      ['queued', '3'],
      ['sent', '41'],
      ['skipped', '5'],
      ['failed', '2'],
    ] as const) {
      expect(screen.getByText(text.counts[status]).nextSibling).toHaveTextContent(total);
    }
    expect(
      within(row(text.kinds.daily_review_reminder as string)).getByText(
        '40 mandados, 3 en cola, 5 saltados, 2 fallidos',
      ),
    ).toBeVisible();
    expect(within(row(text.kinds.course_purchase as string)).getByText('1 mandado')).toBeVisible();
    // Todos los tipos, también los que están en cero, y ninguno con un destinatario
    for (const kind of COURSE_KINDS) {
      expect(screen.getByText(text.kinds[kind] as string)).toBeVisible();
    }
    for (const kind of ENARM_KINDS)
      expect(screen.queryByText(text.kinds[kind] as string)).toBeNull();
    // Lo de quien programa no sale en pregrado
    expect(screen.queryByText(text.technical.title)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: text.analytics.switchLabel })).toBeNull();
    expect(document.body).not.toHaveTextContent('@');
    expect(state.rpc).toEqual([['admin_email_overview', { p_days: 7 }]]);
  });

  it('prende el envío en el servidor y vuelve a leer', async () => {
    const state = fakeCloud();
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await typing.click(await screen.findByRole('switch', { name: text.delivery.switchLabel }));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(state.upserts).toEqual([
      { key: 'email_delivery', value: { enabled: true, paused: [] } },
    ]);
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: text.delivery.switchLabel })).toBeChecked(),
    );
    expect(state.rpc.length).toBeGreaterThanOrEqual(2);
  });

  it('pausa y reanuda un tipo sin tocar el interruptor ni los demás tipos', async () => {
    const state = fakeCloud({
      settings: { email_delivery: { enabled: true, paused: ['invoice_requested'] } },
    });
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await screen.findByRole('switch', { name: text.delivery.switchLabel });
    const kind = (name: string) => screen.getByRole('switch', { name: text.kinds[name] as string });
    expect(kind('invoice_requested')).not.toBeChecked();
    expect(kind('daily_review_reminder')).toBeChecked();
    await typing.click(kind('daily_review_reminder'));
    await screen.findByText(text.saved);
    expect(state.upserts.at(-1)).toEqual({
      key: 'email_delivery',
      value: { enabled: true, paused: ['invoice_requested', 'daily_review_reminder'] },
    });
    await typing.click(kind('invoice_requested'));
    await waitFor(() => {
      expect(state.upserts.at(-1)).toEqual({
        key: 'email_delivery',
        value: { enabled: true, paused: ['daily_review_reminder'] },
      });
    });
  });

  it('en el ENARM prende los eventos de dinero de la analítica, apagados de fábrica', async () => {
    audience.pregrado = false;
    const state = fakeCloud();
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await screen.findByRole('checkbox', { name: text.delivery.switchLabel });
    await open(text.technical.title);
    await typing.click(screen.getByRole('checkbox', { name: text.analytics.switchLabel }));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(state.upserts).toEqual([{ key: 'analytics', value: { enabled: true } }]);
  });

  it('en el ENARM las pausas siguen guardadas, con su botón y sus conteos', async () => {
    audience.pregrado = false;
    const state = fakeCloud({
      overview: { trial_ending: { queued: 1, sent: 2, skipped: 0, failed: 0 } },
    });
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await screen.findByRole('checkbox', { name: text.delivery.switchLabel });
    expect(screen.getByText(text.counts.caption(7))).not.toBeVisible();
    await open(text.delivery.byKind);
    const label = text.kinds.trial_ending as string;
    expect(within(row(label)).getByText(text.counts.sent).nextSibling).toHaveTextContent('2');
    await typing.click(screen.getByRole('button', { name: text.pauseLabel(label) }));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(state.upserts.at(-1)).toEqual({
      key: 'email_delivery',
      value: { enabled: false, paused: ['trial_ending'] },
    });
  });

  it('si la base rechaza el cambio lo dice y no finge que se guardó', async () => {
    const state = fakeCloud({ failUpserts: true });
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await typing.click(await screen.findByRole('switch', { name: text.delivery.switchLabel }));
    expect(await screen.findByText(text.saveFailed)).toBeVisible();
    expect(screen.queryByText(text.saved)).not.toBeInTheDocument();
    expect(state.upserts).toHaveLength(1);
    expect(screen.getByRole('switch', { name: text.delivery.switchLabel })).not.toBeChecked();
  });

  it('si no se pueden leer los interruptores no los muestra apagados', async () => {
    fakeCloud({ failRead: true });
    render(<EngagementSettings />);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('si la base no deja leer los conteos (otro rol o falta la migración) muestra el error', async () => {
    fakeCloud({ overviewError: '42501' });
    render(<EngagementSettings />);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('Correos y alertas, error de prueba', () => {
  beforeEach(() => {
    audience.pregrado = false;
  });

  it('manda el del navegador y llama a monitoring-test, y dice cómo le fue a cada uno', async () => {
    const state = fakeCloud();
    const sendBrowserTest = vi.fn(() => Promise.resolve('sent' as const));
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={sendBrowserTest} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.browser.sent)).toBeVisible();
    expect(screen.getByText(text.alerts.server.sent)).toBeVisible();
    expect(sendBrowserTest).toHaveBeenCalledTimes(1);
    expect(state.invoked).toEqual(['monitoring-test']);
  });

  it('sin SENTRY_DSN en las funciones lo dice, y sin destino de Sentry en el navegador también', async () => {
    fakeCloud({ invoke: () => Promise.resolve({ data: { result: 'missing_dsn' }, error: null }) });
    const typing = userEvent.setup();
    render(<EngagementSettings />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.server.missing_dsn)).toBeVisible();
    expect(screen.getByText(text.alerts.browser.unavailable)).toBeVisible();
  });

  it('si el navegador no pudo mandar o lanza, la prueba de las funciones sigue', async () => {
    const state = fakeCloud();
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={() => Promise.reject(new Error('sin red'))} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.browser.blocked)).toBeVisible();
    expect(screen.getByText(text.alerts.server.sent)).toBeVisible();
    expect(state.invoked).toEqual(['monitoring-test']);
  });

  it('un 401 de la función es que la sesión no es de admin con segundo factor', async () => {
    fakeCloud({
      invoke: () =>
        Promise.resolve({ data: null, error: { context: new Response('{}', { status: 401 }) } }),
    });
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={() => Promise.resolve('sent')} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.server.forbidden)).toBeVisible();
  });

  it('sin monitoring-test publicada lo dice aparte, y la prueba del navegador sale igual', async () => {
    const state = fakeCloud({
      invoke: () =>
        Promise.resolve({ data: null, error: { context: new Response('{}', { status: 404 }) } }),
    });
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={() => Promise.resolve('sent')} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.server.not_deployed)).toBeVisible();
    expect(screen.getByText(text.alerts.browser.sent)).toBeVisible();
    expect(screen.queryByText(text.alerts.server.failed)).toBeNull();
    expect(state.invoked).toEqual(['monitoring-test']);
  });

  it('sin ninguna respuesta de monitoring-test dice que puede faltar publicarla o la conexión', async () => {
    fakeCloud({
      invoke: () =>
        Promise.resolve({
          data: null,
          error: new FunctionsFetchError(new TypeError('Failed to fetch')),
        }),
    });
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={() => Promise.resolve('sent')} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.server.unreachable)).toBeVisible();
    expect(screen.getByText(text.alerts.browser.sent)).toBeVisible();
    expect(screen.queryByText(text.alerts.server.failed)).toBeNull();
  });

  it('una función caída se dice, sin lanzar', async () => {
    fakeCloud({ invoke: () => Promise.reject(new Error('sin red')) });
    const typing = userEvent.setup();
    render(<EngagementSettings sendBrowserTest={() => Promise.resolve('sent')} />);
    await typing.click(await alertButton());
    expect(await screen.findByText(text.alerts.server.failed)).toBeVisible();
  });

  it('el mensaje de la prueba no lleva datos de nadie, solo el botón y los avisos', async () => {
    fakeCloud();
    render(<EngagementSettings sendBrowserTest={() => Promise.resolve('sent')} />);
    await alertButton();
    expect(document.body).not.toHaveTextContent(/yo@ejemplo\.mx|authId/);
  });
});

describe('Correos fallidos', () => {
  const list = text.failedList;
  const ID_ONE = '0e000000-0000-4000-8000-000000000001';
  const ID_TWO = '0e000000-0000-4000-8000-000000000002';
  const failedRow = (extra: Record<string, unknown> = {}) => ({
    id: ID_ONE,
    kind: 'course_purchase',
    created_at: '2027-01-20T18:00:00+00:00',
    attempts: 5,
    last_error: 'Resend respondió 422 para [correo]',
    recipient: 'user',
    recipient_alias: 'Alumna Uno',
    exhausted: true,
    total: 2,
    ...extra,
  });
  const TWO = [
    failedRow(),
    failedRow({
      id: ID_TWO,
      kind: 'invoice_requested',
      attempts: 2,
      last_error: null,
      recipient: 'team',
      recipient_alias: null,
      exhausted: false,
    }),
  ];
  const listBox = () => screen.getByRole('region', { name: list.title });
  const item = (label: string) => {
    const box = listBox();
    return within(within(box).getByText(label).closest('li') as HTMLElement);
  };
  const overviewReads = (state: FakeState) =>
    state.rpc.filter(([name]) => name !== 'admin_failed_emails' && name !== 'admin_requeue_email')
      .length;

  it('mientras el servidor no tiene la lista, no se pinta y lo demás sigue igual', async () => {
    fakeCloud();
    render(<EngagementSettings />);
    await screen.findByRole('switch', { name: text.delivery.switchLabel });
    expect(screen.queryByText(list.title)).toBeNull();
    expect(screen.getByText(text.delivery.byKind)).toBeVisible();
  });

  it('lista cada fallido con su tipo, fecha, intentos, a quién iba y su último error, sin correos', async () => {
    fakeCloud({ failedEmails: [{ data: TWO, error: null }] });
    const { container } = render(<EngagementSettings />);
    await screen.findByText(list.title);
    expect(screen.getByText(list.summary(2))).toBeVisible();
    const purchase = item(text.kinds.course_purchase as string);
    expect(purchase.getByText(list.exhausted)).toBeVisible();
    expect(purchase.getByText(/5 intentos\. Para Alumna Uno\./)).toBeVisible();
    expect(purchase.getByText(list.lastError('Resend respondió 422 para [correo]'))).toBeVisible();
    const invoice = item(text.kinds.invoice_requested as string);
    expect(invoice.queryByText(list.exhausted)).toBeNull();
    expect(invoice.getByText(/2 intentos\. Para el equipo\./)).toBeVisible();
    expect(invoice.getByText(list.noError)).toBeVisible();
    expect(container.textContent).not.toContain('@');
  });

  it('sin fallidos lo dice', async () => {
    fakeCloud({ failedEmails: [{ data: [], error: null }] });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    expect(screen.getByText(list.summary(0))).toBeVisible();
    expect(screen.getByText(list.empty)).toBeVisible();
  });

  it('avisa cuando hay más fallidos que los que trae la lista', async () => {
    fakeCloud({ failedEmails: [{ data: [failedRow({ total: 80 })], error: null }] });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    expect(screen.getByText(list.more(1, 80))).toBeVisible();
  });

  it('con muchos enseña los primeros y los demás al pedirlos', async () => {
    const many = Array.from({ length: 6 }, (_, index) =>
      failedRow({ id: `0e000000-0000-4000-8000-00000000001${String(index)}`, total: 6 }),
    );
    fakeCloud({ failedEmails: [{ data: many, error: null }] });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    const rows = () => within(listBox()).getAllByRole('listitem').length;
    expect(rows()).toBe(4);
    await userEvent.click(screen.getByRole('button', { name: list.showAll(6) }));
    expect(rows()).toBe(6);
    await userEvent.click(screen.getByRole('button', { name: list.showLess }));
    expect(rows()).toBe(4);
  });

  it('en el ENARM la lista sigue plegada', async () => {
    audience.pregrado = false;
    fakeCloud({ failedEmails: [{ data: TWO, error: null }] });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    expect(screen.getByText(list.caption)).not.toBeVisible();
    await open(list.title);
    expect(screen.getByText(list.caption)).toBeVisible();
  });

  it('volver a intentar pide confirmar, y cancelar no manda nada', async () => {
    const state = fakeCloud({ failedEmails: [{ data: TWO, error: null }] });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    const purchase = item(text.kinds.course_purchase as string);
    await userEvent.click(purchase.getByRole('button', { name: /^Volver a intentar/ }));
    const dialog = screen.getByRole('alertdialog', { name: list.confirmTitle });
    expect(
      within(dialog).getByText(
        list.confirmBody(text.kinds.course_purchase as string, 'Para Alumna Uno'),
      ),
    ).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(state.rpc.some(([name]) => name === 'admin_requeue_email')).toBe(false);
  });

  it('al confirmar regresa el correo a la cola, lo dice y vuelve a leer la lista y los conteos', async () => {
    const state = fakeCloud({
      failedEmails: [
        { data: TWO, error: null },
        { data: [{ ...TWO[1], total: 1 }], error: null },
      ],
    });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    const before = overviewReads(state);
    await userEvent.click(
      item(text.kinds.course_purchase as string).getByRole('button', {
        name: /^Volver a intentar/,
      }),
    );
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: list.confirm }),
    );
    expect(await screen.findByText(list.requeued)).toBeVisible();
    expect(state.rpc).toContainEqual(['admin_requeue_email', { p_id: ID_ONE }]);
    await waitFor(() => {
      expect(screen.getByText(list.summary(1))).toBeVisible();
    });
    const box = listBox();
    expect(within(box).queryByText(text.kinds.course_purchase as string)).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // La nota sigue a la vista después de volver a leer
    expect(screen.getByText(list.requeued)).toBeVisible();
    await waitFor(() => {
      expect(overviewReads(state)).toBeGreaterThan(before);
    });
  });

  it('si el correo ya no estaba fallido lo dice y actualiza la lista', async () => {
    fakeCloud({
      failedEmails: [
        { data: TWO, error: null },
        { data: [], error: null },
      ],
      requeue: { data: { ok: false, reason: 'not_failed' }, error: null },
    });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    await userEvent.click(
      item(text.kinds.course_purchase as string).getByRole('button', {
        name: /^Volver a intentar/,
      }),
    );
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: list.confirm }),
    );
    expect(await screen.findByText(list.gone)).toBeVisible();
    expect(await screen.findByText(list.empty)).toBeVisible();
  });

  it('si el reintento falla, el error se lee en la confirmación y el correo sigue en la lista', async () => {
    fakeCloud({
      failedEmails: [{ data: TWO, error: null }],
      requeue: { data: null, error: { code: '500' } },
    });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    await userEvent.click(
      item(text.kinds.course_purchase as string).getByRole('button', {
        name: /^Volver a intentar/,
      }),
    );
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: list.confirm }),
    );
    expect(
      await within(screen.getByRole('alertdialog')).findByText(list.errors.failed),
    ).toBeVisible();
    expect(screen.queryByText(list.requeued)).toBeNull();
  });

  it('si la lista no se pudo leer, lo dice con su reintento', async () => {
    fakeCloud({
      failedEmails: [
        { data: null, error: { code: '500' } },
        { data: [], error: null },
      ],
    });
    render(<EngagementSettings />);
    await screen.findByText(list.title);
    expect(screen.getByText(list.loadFailedSummary)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: list.retryLoad }));
    expect(await screen.findByText(list.empty)).toBeVisible();
  });
});
