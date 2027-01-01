// @vitest-environment jsdom
// El calendario nuevo en la pantalla completa, con una nube de mentira que se porta como la base. El alta rápida, el detalle,
// la casilla del instructor, los pendientes, la semana, arrastrar, el teclado, el menú y deshacer. Y lo que pasa si la base
// todavía no trae las funciones nuevas o si no hay conexión
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { writeCachedDates, type CalendarDate } from '@/data/catalog/studentDates';
import type * as CloudClient from '@/data/cloud/client';
import { loadCloud } from '@/data/cloud/client';
import { weekOf } from '@/engines/agenda';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { CALENDAR_TITLE_ID } from './calendarIds';
import { CALENDAR_PREFS_KEY_PREFIX } from './calendarPrefs';
import { longDay } from './dayFormat';

vi.mock('@/data/cloud/client', async (original) => ({
  ...(await original<typeof CloudClient>()),
  loadCloud: vi.fn(),
}));
vi.setConfig({ testTimeout: 30_000 });
// Radix Toast lo pide y jsdom no lo trae
Element.prototype.hasPointerCapture = () => false;

/** jsdom no trae ResizeObserver y Radix lo pide */
class NoResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const text = calendarDatesText;
const old = studentDatesText.calendar;
const own = studentCalendarText;
const WAIT = { timeout: 15_000 };
const SUBJECT = '22222222-2222-4222-8222-222222222222';
const ZONE = 'America/Merida';
/** Un miércoles de esta semana o de la que viene, para que siempre haya días a los lados */
const TODAY = studyDayOf(new Date(), ZONE);
const DAY = weekOf(addDays(TODAY, 7))[2] ?? TODAY;

interface Row {
  id: string;
  kind: string;
  subject_id: string | null;
  subject_title: string | null;
  day: string;
  starts_at_time: string | null;
  ends_at_time: string | null;
  title: string;
  note: string;
  color: string | null;
  is_private: boolean;
  done_at: string | null;
}
const row = (patch: Partial<Row> = {}): Row => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'partial',
  subject_id: SUBJECT,
  subject_title: 'Bioquímica',
  day: DAY,
  starts_at_time: null,
  ends_at_time: null,
  title: '',
  note: '',
  color: null,
  is_private: true,
  done_at: null,
  ...patch,
});

/** Lo que guarda la base de mentira, y cómo contesta */
const server = {
  rows: [] as Row[],
  consentedAt: null as string | null,
  notice: true,
  /** Ya tiene las funciones nuevas */
  details: true,
  /** Lo siguiente que se guarde se rechaza con esto */
  reject: null as string | null,
  calls: [] as { name: string; args: Record<string, unknown> }[],
};
/** Como raise exception con su hint en la base */
const refuse = (hint: string) => ({
  data: null,
  error: { code: '22023', message: 'No se pudo guardar', hint },
});

function rpc(name: string, args: Record<string, unknown> = {}) {
  server.calls.push({ name, args });
  const isNew = name.includes('calendar_date');
  if (isNew && !server.details) {
    return { data: null, error: { code: 'PGRST202', message: 'no existe' }, status: 404 };
  }
  const id = args.p_id as string | null;
  switch (name) {
    case 'my_calendar_dates':
      return { data: server.rows.map((item) => ({ ...item })), error: null };
    case 'my_student_dates':
      return {
        data: server.rows.map(
          ({ id: own, kind, subject_id, subject_title, day, note, is_private }) => ({
            id: own,
            kind,
            subject_id,
            subject_title,
            day,
            note,
            is_private,
          }),
        ),
        error: null,
      };
    case 'my_student_dates_consent':
      return { data: server.consentedAt, error: null };
    case 'save_calendar_date': {
      if (server.reject !== null) {
        const hint = server.reject;
        server.reject = null;
        return refuse(hint);
      }
      if (args.p_share === true && server.consentedAt === null) {
        if (args.p_accept_name !== true) return refuse('consent_required');
        server.consentedAt = new Date().toISOString();
      }
      const before = server.rows.find((item) => item.id === id);
      const saved = row({
        id: id ?? crypto.randomUUID(),
        kind: args.p_kind as string,
        subject_id: args.p_subject as string | null,
        subject_title: args.p_subject === null ? null : 'Bioquímica',
        day: args.p_day as string,
        title: args.p_title as string,
        note: args.p_note as string,
        starts_at_time: args.p_starts_at as string | null,
        ends_at_time: args.p_ends_at as string | null,
        color: args.p_color as string | null,
        is_private: args.p_share !== true,
        done_at: args.p_kind === 'pending' ? (before?.done_at ?? null) : null,
      });
      server.rows = [...server.rows.filter((item) => item.id !== saved.id), saved];
      return { data: saved.id, error: null };
    }
    case 'set_calendar_date_done':
      server.rows = server.rows.map((item) =>
        item.id === id ? { ...item, done_at: args.p_done ? new Date().toISOString() : null } : item,
      );
      return { data: null, error: null };
    case 'delete_student_date':
      server.rows = server.rows.filter((item) => item.id !== id);
      return { data: null, error: null };
    case 'withdraw_student_dates_consent':
      server.consentedAt = null;
      return { data: null, error: null };
    default:
      return { data: null, error: null };
  }
}
const saves = () => server.calls.filter(({ name }) => name === 'save_calendar_date');
const lastSave = () => saves().at(-1)?.args;

let app: RenderedApp | undefined;
beforeEach(() => {
  Object.assign(server, {
    rows: [],
    consentedAt: null,
    notice: true,
    details: true,
    reject: null,
    calls: [],
  });
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  stubViewport('wide');
  vi.mocked(loadCloud).mockResolvedValue({
    rpc: (name: string, args?: Record<string, unknown>) => Promise.resolve(rpc(name, args)),
    from: (table: string) => ({
      select: () =>
        table === 'subjects'
          ? {
              eq: () =>
                Promise.resolve({
                  data: [{ id: SUBJECT, title: 'Bioquímica', position: 1 }],
                  error: null,
                }),
            }
          : Promise.resolve({
              data: server.notice ? [{ notice_version: PRIVACY_NOTICE_VERSION }] : [],
              error: null,
            }),
    }),
  } as never);
});
afterEach(async () => {
  vi.restoreAllMocks();
  cleanup();
  await resetApp(app?.api);
  vi.unstubAllGlobals();
  localStorage.clear();
  app = undefined;
});

const open = async (cached: CalendarDate[] | null = null) => {
  app = await renderApp(SCREENS.calendar.path, {
    user: { timeZone: ZONE },
    seed: (_api, user) => {
      writeStoredFlags({ studentDates: true });
      if (cached) writeCachedDates(user.id, cached, true);
      return Promise.resolve();
    },
  });
  await screen.findByRole('region', { name: own.day.title }, WAIT);
  return userEvent.setup();
};
/** La pantalla con el calendario nuevo listo para guardar */
const ready = async () => {
  const user = await open();
  await screen.findAllByRole('button', { name: text.add }, WAIT);
  return user;
};
const firstAdd = () => screen.getAllByRole('button', { name: text.add })[0] as HTMLElement;
const month = () => screen.getByRole('table', { name: /^Calendario de/ });
const dayButton = (day: string) =>
  within(month()).getByRole('button', { name: new RegExp(`^${longDay(day)}`) });
const pieceOf = (name: RegExp) =>
  screen.queryAllByRole('button', { name }).find((item) => item.dataset.piece !== undefined);
const need = (element: HTMLElement | undefined): HTMLElement => {
  if (!element) throw new Error('No está la fecha');
  return element;
};
/** Va al mes de la fecha de prueba, que a fin de mes no es el de hoy */
const goToDay = async (user: ReturnType<typeof userEvent.setup>) => {
  if (DAY.slice(0, 7) !== TODAY.slice(0, 7)) {
    await user.click(screen.getByRole('button', { name: t.calendar.next }));
  }
};
const newDialog = () => screen.findByRole('dialog', { name: old.form.newTitle });
const PARTIAL = /^Parcial de Bioquímica/;
/** El renglón de una fecha en Mi día */
const rowOf = (name: RegExp) =>
  within(screen.getByRole('region', { name: own.day.title })).getByRole('button', { name });
/** El número de un día del mes, que con ratón es lo que lo elige */
const numberOf = (day: string) =>
  need(dayButton(day).querySelector<HTMLElement>('[data-number]') ?? undefined);

describe.runIf(isPregradoBuild())('El calendario nuevo', () => {
  it('agrega un examen desde el alta rápida, lo pinta y ofrece deshacer', async () => {
    const user = await ready();
    expect(screen.queryByRole('region', { name: old.title })).toBeNull();
    await user.click(firstAdd());
    const form = within(await newDialog());
    await form.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(form.getByRole('combobox', { name: old.form.subject }), SUBJECT);
    // La casilla es una sola y no viene marcada
    expect(form.getByRole('checkbox', { name: text.form.share })).not.toBeChecked();
    await user.click(form.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: old.form.newTitle })).toBeNull();
    });
    expect(lastSave()).toMatchObject({
      p_id: null,
      p_kind: 'partial',
      p_subject: SUBJECT,
      p_day: TODAY,
      p_share: false,
      p_accept_name: false,
      p_starts_at: null,
    });
    expect(need(pieceOf(/^Parcial de Bioquímica/))).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: text.toast.undo }));
    await waitFor(() => {
      expect(server.rows).toHaveLength(0);
      expect(pieceOf(/^Parcial de Bioquímica/)).toBeUndefined();
    });
  });

  it('la casilla sale solo en exámenes, y la primera vez pide la aceptación con la frase de siempre', async () => {
    const user = await ready();
    await user.click(firstAdd());
    const form = within(await newDialog());
    await form.findByRole('option', { name: 'Bioquímica' });
    await user.click(form.getByRole('button', { name: text.groups.pending }));
    expect(form.queryByRole('checkbox', { name: text.form.share })).toBeNull();
    await user.click(form.getByRole('button', { name: text.groups.other }));
    expect(form.queryByRole('checkbox', { name: text.form.share })).toBeNull();
    await user.click(form.getByRole('button', { name: text.groups.exam }));
    await user.selectOptions(form.getByRole('combobox', { name: old.form.subject }), SUBJECT);
    await user.click(form.getByRole('checkbox', { name: text.form.share }));
    const accept = form.getByRole('checkbox', {
      name: 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo',
    });
    expect(accept).not.toBeChecked();
    // Sin marcarla no se manda nada y se dice por qué
    await user.click(form.getByRole('button', { name: text.form.save }));
    expect(form.getByText(old.problems.consent_required)).toBeVisible();
    expect(saves()).toHaveLength(0);
    await user.click(accept);
    await user.click(form.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(lastSave()).toMatchObject({ p_share: true, p_accept_name: true });
    });
    // Queda a la vista lo que aceptó, con el botón para retirarlo
    const consent = await screen.findByRole('region', { name: text.consentLabel });
    await user.click(within(consent).getByRole('button', { name: old.consent.withdraw }));
    await waitFor(() => {
      expect(server.consentedAt).toBeNull();
      expect(screen.queryByRole('region', { name: text.consentLabel })).toBeNull();
    });
  });

  it('quien ya aceptó no la vuelve a ver, y sin el aviso vigente no se comparte', async () => {
    server.consentedAt = '2026-12-01T12:00:00.000Z';
    server.notice = false;
    const user = await ready();
    await user.click(firstAdd());
    const form = within(await newDialog());
    await form.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(form.getByRole('combobox', { name: old.form.subject }), SUBJECT);
    await user.click(form.getByRole('checkbox', { name: text.form.share }));
    expect(form.queryByRole('checkbox', { name: old.form.accept })).toBeNull();
    expect(form.getByRole('region', { name: old.notice.title })).toBeVisible();
    await user.click(form.getByRole('button', { name: text.form.save }));
    expect(form.getByText(old.problems.notice_required)).toBeVisible();
    expect(saves()).toHaveLength(0);
  });

  it('un pendiente se anota con hora y color, y se palomea en Mi día', async () => {
    const user = await ready();
    await user.click(firstAdd());
    const form = within(await newDialog());
    await user.click(form.getByRole('button', { name: text.groups.pending }));
    await user.click(form.getByRole('button', { name: text.form.save }));
    const title = form.getByRole('textbox', { name: text.form.title });
    expect(title).toHaveFocus();
    expect(form.getByText(old.problems.title_required)).toBeVisible();
    await user.type(title, 'Entregar práctica');
    await user.click(form.getByRole('checkbox', { name: text.allDay }));
    fireEvent.change(form.getByLabelText(text.form.startsAt), { target: { value: '16:00' } });
    await user.click(form.getByRole('radio', { name: text.colors.lavender }));
    await user.click(form.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(lastSave()).toMatchObject({
        p_kind: 'pending',
        p_subject: null,
        p_title: 'Entregar práctica',
        p_starts_at: '16:00',
        p_ends_at: '17:00',
        p_color: 'lavender',
        p_share: false,
      });
    });
    const day = within(screen.getByRole('region', { name: own.day.title }));
    const check = await day.findByRole('checkbox', {
      name: text.detail.markDoneFor('Entregar práctica'),
    });
    expect(check).not.toBeChecked();
    await user.click(check);
    expect(check).toBeChecked();
    await waitFor(() => {
      expect(server.rows[0]?.done_at).not.toBeNull();
    });
    // Ya hecho, el lector de pantalla también lo dice en el mes
    expect(need(pieceOf(/^Entregar práctica/))).toHaveAccessibleName(new RegExp(text.done));
  });

  it('el detalle cambia el color y abre la edición con lo que ya tenía', async () => {
    server.rows = [
      row({ note: 'Temas 1 a 4', starts_at_time: '09:00:00', ends_at_time: '11:00:00' }),
    ];
    const user = await ready();
    await goToDay(user);
    await user.click(need(pieceOf(/^Parcial de Bioquímica/)));
    const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    expect(detail.getByText('9 a 11 a. m.')).toBeVisible();
    expect(detail.getByText('Temas 1 a 4')).toBeVisible();
    await user.click(detail.getByRole('radio', { name: text.colors.aqua }));
    await waitFor(() => {
      expect(lastSave()).toMatchObject({ p_color: 'aqua', p_note: 'Temas 1 a 4' });
    });
    await user.click(detail.getByRole('button', { name: old.editFor('Parcial de Bioquímica') }));
    const drawer = within(await screen.findByRole('dialog', { name: old.form.editTitle }));
    expect(drawer.getByRole('textbox', { name: old.form.note })).toHaveValue('Temas 1 a 4');
    expect(drawer.getByLabelText(text.form.startsAt)).toHaveValue('09:00');
    await user.click(drawer.getByRole('button', { name: old.form.save }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: old.form.editTitle })).toBeNull();
    });
  });

  it('con un detalle abierto, tocar otra fecha abre la otra, y tocar la misma lo cierra', async () => {
    server.rows = [
      row(),
      row({ id: '33333333-3333-4333-8333-333333333333', kind: 'pending', title: 'Comprar bata' }),
    ];
    const user = await ready();
    await goToDay(user);
    const shown = () => screen.queryByRole('dialog', { name: text.detail.label });
    await user.click(need(pieceOf(PARTIAL)));
    await waitFor(() => {
      expect(shown()).toHaveTextContent('Parcial de Bioquímica');
    });
    await user.click(need(pieceOf(/^Comprar bata/)));
    // Radix avisa del clic de afuera un momento después
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(shown()).toHaveTextContent('Comprar bata');
    await user.click(need(pieceOf(/^Comprar bata/)));
    await waitFor(() => {
      expect(shown()).toBeNull();
    });
  });

  it('después de un cambio, Escape cierra el detalle y deja el aviso con Deshacer', async () => {
    server.rows = [row({ kind: 'pending', title: 'Comprar bata' })];
    const user = await ready();
    await goToDay(user);
    await user.click(need(pieceOf(/^Comprar bata/)));
    const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    await user.click(detail.getByRole('button', { name: text.detail.markDone }));
    await screen.findByRole('button', { name: text.toast.undo });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: text.detail.label })).toBeNull();
    expect(screen.getByRole('button', { name: text.toast.undo })).toBeVisible();
  });

  it('compartir desde el detalle sin haber aceptado lleva a la edición, y dejar de compartir no pide nada', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    await user.click(need(pieceOf(/^Parcial de Bioquímica/)));
    let detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    await user.click(detail.getByRole('checkbox', { name: text.form.share }));
    const drawer = within(await screen.findByRole('dialog', { name: old.form.editTitle }));
    expect(drawer.getByRole('checkbox', { name: text.form.share })).toBeChecked();
    expect(saves()).toHaveLength(0);
    await user.click(drawer.getByRole('checkbox', { name: old.form.accept }));
    await user.click(drawer.getByRole('button', { name: old.form.save }));
    await waitFor(() => {
      expect(server.rows[0]?.is_private).toBe(false);
    });
    await user.click(need(pieceOf(/^Parcial de Bioquímica/)));
    detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    await user.click(detail.getByRole('checkbox', { name: text.form.share }));
    await waitFor(() => {
      expect(server.rows[0]?.is_private).toBe(true);
    });
  });

  describe.each(['wide', 'narrow'] as const)('al cerrar el foco regresa, ventana %s', (size) => {
    /** La pantalla con una fecha y su día elegido, así que también está en Mi día */
    const withDate = async () => {
      stubViewport(size);
      server.rows = [row()];
      const user = await ready();
      await goToDay(user);
      await user.click(numberOf(DAY));
      return user;
    };
    const editDialog = async () =>
      within(await screen.findByRole('dialog', { name: old.form.editTitle }));
    const closed = (focused: HTMLElement) =>
      waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(focused).toHaveFocus();
      });

    it('a la fecha que tenía el menú, después de Editar y Cancelar', async () => {
      const user = await withDate();
      for (const date of [need(pieceOf(PARTIAL)), rowOf(PARTIAL)]) {
        fireEvent.contextMenu(date);
        await user.click(await screen.findByRole('menuitem', { name: text.detail.edit }));
        await user.click((await editDialog()).getByRole('button', { name: old.form.cancel }));
        await closed(date);
      }
    });

    it('a la fecha que abrió el detalle, después de Editar y Cancelar', async () => {
      const user = await withDate();
      const date = rowOf(PARTIAL);
      await user.click(date);
      const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
      await user.click(detail.getByRole('button', { name: old.editFor('Parcial de Bioquímica') }));
      await user.click((await editDialog()).getByRole('button', { name: old.form.cancel }));
      await closed(date);
    });

    it('al renglón de Mi día y al botón de agregar, con Escape y con Cerrar', async () => {
      const user = await withDate();
      for (const close of [
        () => user.keyboard('{Escape}'),
        () => user.click(screen.getByRole('button', { name: text.detail.close })),
      ]) {
        const date = rowOf(PARTIAL);
        await user.click(date);
        await screen.findByRole('dialog', { name: text.detail.label });
        await close();
        await closed(date);
        const add = firstAdd();
        await user.click(add);
        await newDialog();
        await close();
        await closed(add);
      }
    });

    it('a la fecha en su lugar nuevo si al guardar cambió de día', async () => {
      const user = await withDate();
      await user.click(need(pieceOf(PARTIAL)));
      const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
      await user.click(detail.getByRole('button', { name: old.editFor('Parcial de Bioquímica') }));
      const drawer = await editDialog();
      fireEvent.change(drawer.getByLabelText(old.form.day), {
        target: { value: addDays(DAY, 1) },
      });
      await user.click(drawer.getByRole('button', { name: old.form.save }));
      await waitFor(() => {
        const moved = need(pieceOf(PARTIAL));
        expect(moved.closest('td')?.dataset.drop).toBe(addDays(DAY, 1));
        expect(moved).toHaveFocus();
      });
      // Y Mi día se va con ella, para que no parezca que se perdió
      expect(rowOf(PARTIAL)).toBeVisible();
    });
  });

  it('Supr en un renglón de Mi día también la borra, y sin otro renglón el foco pasa al título', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    await user.click(numberOf(DAY));
    act(() => {
      rowOf(PARTIAL).focus();
    });
    await user.keyboard('{Delete}');
    await waitFor(() => {
      expect(pieceOf(PARTIAL)).toBeUndefined();
    });
    expect(document.getElementById(CALENDAR_TITLE_ID)).toHaveFocus();
  });

  it('con la tecla C el foco regresa a donde estaba, no al título', async () => {
    const user = await ready();
    act(() => {
      dayButton(TODAY).focus();
    });
    await user.keyboard('c');
    await newDialog();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(dayButton(TODAY)).toHaveFocus();
    });
  });

  it('con ratón, un clic en el hueco de un día agrega ahí, y en su número o con Enter lo elige', async () => {
    const user = await ready();
    await goToDay(user);
    await user.click(dayButton(DAY));
    const form = within(await newDialog());
    expect(form.getByLabelText(old.form.day)).toHaveValue(DAY);
    await user.click(form.getByRole('button', { name: text.detail.close }));
    await waitFor(() => {
      expect(dayButton(DAY)).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(numberOf(addDays(DAY, 1)));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dayButton(addDays(DAY, 1))).toHaveAttribute('aria-pressed', 'true');
  });

  it('en el teléfono tocar un día solo lo elige', async () => {
    stubViewport('narrow');
    const user = await ready();
    await goToDay(user);
    await user.click(dayButton(DAY));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dayButton(DAY)).toHaveAttribute('aria-pressed', 'true');
  });

  it('en el teléfono abrir otra alta quita el aviso de la anterior, que tapaba el botón de guardar', async () => {
    stubViewport('narrow');
    const user = await ready();
    await user.click(firstAdd());
    const first = within(await newDialog());
    await user.click(first.getByRole('button', { name: text.groups.pending }));
    await user.type(first.getByRole('textbox', { name: text.form.title }), 'Comprar bata');
    await user.click(first.getByRole('button', { name: text.form.save }));
    await screen.findByRole('button', { name: text.toast.undo });
    await user.click(firstAdd());
    await newDialog();
    expect(screen.queryByRole('button', { name: text.toast.undo })).toBeNull();
  });

  it('el tipo de examen se elige en fichas, y cambiarlo ya cuenta como algo sin guardar', async () => {
    const user = await ready();
    await user.click(firstAdd());
    let form = within(await newDialog());
    expect(form.getByRole('radio', { name: studentDatesText.kinds.partial })).toBeChecked();
    await user.click(form.getByRole('radio', { name: studentDatesText.kinds.extraordinary }));
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: text.toast.recover }));
    form = within(await newDialog());
    expect(form.getByRole('radio', { name: studentDatesText.kinds.extraordinary })).toBeChecked();
    await form.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(form.getByRole('combobox', { name: old.form.subject }), SUBJECT);
    await user.click(form.getByRole('button', { name: old.form.save }));
    await waitFor(() => {
      expect(lastSave()).toMatchObject({ p_kind: 'extraordinary', p_subject: SUBJECT });
    });
  });

  it('las flechas, agregar y Más opciones van juntos, aparte de Hoy y las vistas', async () => {
    await ready();
    const group = screen.getByRole('button', { name: own.more }).parentElement;
    if (!group) throw new Error('No hay grupo');
    for (const name of [t.calendar.prev, t.calendar.next, text.add]) {
      expect(within(group).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(group).queryByRole('button', { name: t.calendar.today })).toBeNull();
    expect(within(group).queryByRole('button', { name: text.week.view })).toBeNull();
  });

  it('cerrar con algo escrito no lo pierde', async () => {
    const user = await ready();
    await user.click(firstAdd());
    const form = within(await newDialog());
    await user.type(form.getByRole('textbox', { name: text.form.titleOptional }), 'Congreso');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: old.form.newTitle })).toBeNull();
    await user.click(await screen.findByRole('button', { name: text.toast.recover }));
    const drawer = within(await newDialog());
    expect(drawer.getByRole('textbox', { name: text.form.titleOptional })).toHaveValue('Congreso');
  });

  it('con Alt y flechas se mueve, el foco va con la fecha y Deshacer la regresa', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    act(() => {
      need(pieceOf(/^Parcial de Bioquímica/)).focus();
    });
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => {
      expect(server.rows[0]?.day).toBe(addDays(DAY, 1));
    });
    const moved = need(pieceOf(/^Parcial de Bioquímica/));
    expect(moved).toHaveFocus();
    expect(moved.closest('td')?.dataset.drop).toBe(addDays(DAY, 1));
    await user.click(await screen.findByRole('button', { name: text.toast.undo }));
    await waitFor(() => {
      expect(server.rows[0]?.day).toBe(DAY);
    });
  });

  it('deshacer un borrado que ya no se puede compartir la regresa solo para el alumno, y lo dice', async () => {
    server.consentedAt = '2026-12-01T12:00:00.000Z';
    server.rows = [row({ is_private: false, note: 'Temas 1 a 4' })];
    const user = await ready();
    await goToDay(user);
    act(() => {
      need(pieceOf(/^Parcial de Bioquímica/)).focus();
    });
    await user.keyboard('{Delete}');
    await waitFor(() => {
      expect(server.rows).toHaveLength(0);
    });
    server.reject = 'consent_required';
    await user.click(await screen.findByRole('button', { name: text.toast.undo }));
    expect(
      await screen.findByText(text.toast.restoredPrivate('Parcial de Bioquímica')),
    ).toBeVisible();
    expect(server.rows[0]).toMatchObject({ is_private: true, note: 'Temas 1 a 4', day: DAY });
  });

  it('si la base no acepta el movimiento, la fecha regresa con el foco y se dice por qué', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    act(() => {
      need(pieceOf(/^Parcial de Bioquímica/)).focus();
    });
    server.reject = 'duplicate';
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(await screen.findByText(old.problems.duplicate)).toBeVisible();
    const back = need(pieceOf(/^Parcial de Bioquímica/));
    expect(back.closest('td')?.dataset.drop).toBe(DAY);
    expect(back).toHaveFocus();
  });

  it('borrar desde el detalle deja el foco en el título del calendario', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    await user.click(need(pieceOf(/^Parcial de Bioquímica/)));
    const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    await user.click(detail.getByRole('button', { name: old.removeFor('Parcial de Bioquímica') }));
    await waitFor(() => {
      expect(server.rows).toHaveLength(0);
      expect(document.getElementById(CALENDAR_TITLE_ID)).toHaveFocus();
    });
  });

  it('Supr borra, el foco queda en el día y Z la regresa', async () => {
    server.rows = [row({ title: 'Parcial grande' })];
    const user = await ready();
    await goToDay(user);
    act(() => {
      need(pieceOf(/^Parcial grande/)).focus();
    });
    await user.keyboard('{Delete}');
    await waitFor(() => {
      expect(server.rows).toHaveLength(0);
    });
    expect(dayButton(DAY)).toHaveFocus();
    await user.keyboard('z');
    await waitFor(() => {
      expect(server.rows).toHaveLength(1);
      expect(pieceOf(/^Parcial grande/)).toBeDefined();
    });
    expect(server.rows[0]).toMatchObject({ title: 'Parcial grande', day: DAY });
  });

  it('se arrastra a otro día del mes, y si la base no lo acepta regresa', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    // jsdom no mide. Cada día del mes ocupa su cuadro de 100 por 100
    const cells = [...month().querySelectorAll<HTMLElement>('[data-drop]')];
    cells.forEach((cell, index) => {
      cell.getBoundingClientRect = () =>
        new DOMRect((index % 7) * 100, Math.floor(index / 7) * 100, 100, 100);
    });
    const at = (day: string) => {
      const index = cells.findIndex((cell) => cell.dataset.drop === day);
      return { clientX: (index % 7) * 100 + 50, clientY: Math.floor(index / 7) * 100 + 50 };
    };
    const drag = (to: string) => {
      const piece = need(pieceOf(/^Parcial de Bioquímica/));
      fireEvent.pointerDown(piece, { button: 0, pointerType: 'mouse', ...at(DAY) });
      fireEvent.pointerMove(window, at(to));
      expect(cells.find((cell) => cell.dataset.drop === to)).toHaveClass('bg-primary-soft');
      fireEvent.pointerUp(window, at(to));
      fireEvent.click(piece);
    };
    drag(addDays(DAY, 2));
    // El clic que sigue a soltar no abre el detalle
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(server.rows[0]?.day).toBe(addDays(DAY, 2));
    });
    await screen.findByText(new RegExp('^Movimos Parcial de Bioquímica'));

    server.reject = 'duplicate';
    const piece = need(pieceOf(/^Parcial de Bioquímica/));
    fireEvent.pointerDown(piece, { button: 0, pointerType: 'mouse', ...at(addDays(DAY, 2)) });
    fireEvent.pointerMove(window, at(DAY));
    fireEvent.pointerUp(window, at(DAY));
    expect(await screen.findByText(old.problems.duplicate)).toBeVisible();
    expect(need(pieceOf(/^Parcial de Bioquímica/)).closest('td')?.dataset.drop).toBe(
      addDays(DAY, 2),
    );
  });

  it('el menú de una fecha le cambia el color, la edita y la borra', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    fireEvent.contextMenu(need(pieceOf(/^Parcial de Bioquímica/)));
    const menu = within(await screen.findByRole('menu'));
    // Un examen no se palomea
    expect(menu.queryByRole('menuitem', { name: text.detail.markDone })).toBeNull();
    await user.click(menu.getByRole('menuitemradio', { name: text.colors.sky }));
    await waitFor(() => {
      expect(server.rows[0]?.color).toBe('sky');
    });
    fireEvent.contextMenu(need(pieceOf(/^Parcial de Bioquímica/)));
    await user.click(await screen.findByRole('menuitem', { name: text.detail.edit }));
    const drawer = within(await screen.findByRole('dialog', { name: old.form.editTitle }));
    await user.click(drawer.getByRole('button', { name: old.form.cancel }));
    fireEvent.contextMenu(need(pieceOf(/^Parcial de Bioquímica/)));
    await user.click(await screen.findByRole('menuitem', { name: text.detail.remove }));
    await waitFor(() => {
      expect(server.rows).toHaveLength(0);
    });
  });

  it('al levantar el dedo que abrió el menú no se abre también el detalle', async () => {
    server.rows = [row()];
    const user = await ready();
    await goToDay(user);
    const piece = need(pieceOf(PARTIAL));
    fireEvent.pointerDown(piece, { pointerType: 'touch' });
    fireEvent.contextMenu(piece);
    await screen.findByRole('menu');
    fireEvent.click(piece, { detail: 1 });
    expect(screen.getByRole('menu')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: text.detail.label })).toBeNull();
  });

  it('la semana se elige, se recuerda y pinta cada cosa a su hora', async () => {
    server.rows = [
      row({ starts_at_time: '09:00:00', ends_at_time: '11:00:00' }),
      row({
        id: '33333333-3333-4333-8333-333333333333',
        kind: 'pending',
        subject_id: null,
        subject_title: null,
        title: 'Leer capítulo 3',
      }),
    ];
    const user = await ready();
    await user.click(screen.getByRole('button', { name: text.week.view }));
    const week = await screen.findByRole('region', { name: text.week.label }, WAIT);
    expect(week.querySelectorAll('[data-day]')).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: text.week.next }));
    const exam = need(pieceOf(/^Parcial de Bioquímica/));
    expect(exam.closest<HTMLElement>('[data-drop]')?.dataset).toMatchObject({
      drop: DAY,
      dropAt: 'hours',
    });
    expect(
      need(pieceOf(/^Leer capítulo 3/)).closest<HTMLElement>('[data-drop]')?.dataset.dropAt,
    ).toBe('allDay');
    // Con el teclado, arriba y abajo cambian la hora
    act(() => {
      exam.focus();
    });
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => {
      expect(server.rows.find((item) => item.kind === 'partial')).toMatchObject({
        starts_at_time: '09:30',
        ends_at_time: '11:30',
      });
    });
    expect(localStorage.getItem(`${CALENDAR_PREFS_KEY_PREFIX}${app?.user.id ?? ''}`)).toContain(
      '"view":"week"',
    );
  });

  it('en la semana, tocar un hueco propone esa hora', async () => {
    const user = await ready();
    await user.click(screen.getByRole('button', { name: text.week.view }));
    const week = await screen.findByRole('region', { name: text.week.label }, WAIT);
    const columns = [...week.querySelectorAll<HTMLElement>('[data-drop-at="hours"]')];
    // De las 6 a las 23 son 17 horas. Aquí cada una mide 40
    columns.forEach((column, index) => {
      column.getBoundingClientRect = () => new DOMRect(index * 100, 0, 100, 680);
    });
    const scroller = week.querySelector<HTMLElement>('[data-scroller]');
    if (scroller) scroller.getBoundingClientRect = () => new DOMRect(0, 0, 700, 680);
    fireEvent.click(need(columns[3]), { clientX: 350, clientY: 40 * 4 + 5 });
    const form = within(await newDialog());
    expect(form.getByLabelText(text.form.startsAt)).toHaveValue('10:00');
    expect(form.getByLabelText(text.form.endsAt)).toHaveValue('11:00');
    expect(form.getByLabelText(old.form.day)).toHaveValue(weekOf(TODAY)[3]);
  });

  it('los atajos de una tecla funcionan y se pueden apagar', async () => {
    const user = await ready();
    await user.keyboard('a');
    expect(await screen.findByRole('button', { name: text.week.view })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: own.view.agenda })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.keyboard('m');
    await user.keyboard('c');
    await newDialog();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: own.more }));
    await user.click(await screen.findByRole('menuitem', { name: own.helpItem }));
    const help = within(await screen.findByRole('dialog', { name: own.helpItem }));
    await user.click(help.getByRole('switch', { name: text.keys.enabled }));
    await user.click(help.getByRole('button', { name: own.close }));
    await user.keyboard('a');
    expect(screen.getByRole('button', { name: own.view.month })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sin las funciones nuevas en la base queda la sección de antes, sin semana ni pendientes', async () => {
    server.details = false;
    server.rows = [row()];
    const user = await open();
    const section = await screen.findByRole('region', { name: old.title }, WAIT);
    expect(await within(section).findByText(/Parcial de Bioquímica/)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.week.view })).toBeNull();
    expect(document.querySelector('[data-piece]')).toBeNull();
    await user.click(within(section).getByRole('button', { name: old.add }));
    expect(within(section).queryByText(text.groups.pending)).toBeNull();
    // Una tecla suelta no hace nada
    await user.keyboard('{Escape}');
    expect(saves()).toHaveLength(0);
  });

  it('una semana guardada abre en el mes si la base no trae lo nuevo', async () => {
    server.details = false;
    app = await renderApp(SCREENS.calendar.path, {
      user: { timeZone: ZONE },
      seed: (_api, user) => {
        writeStoredFlags({ studentDates: true });
        localStorage.setItem(
          `${CALENDAR_PREFS_KEY_PREFIX}${user.id}`,
          JSON.stringify({ view: 'week', hidden: [], onlyExams: false }),
        );
        return Promise.resolve();
      },
    });
    await screen.findByRole('region', { name: old.title }, WAIT);
    expect(month()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.week.view })).toBeNull();
    expect(screen.getByRole('button', { name: own.view.month })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sin conexión enseña lo último conocido y no deja moverlo ni agregar', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const user = await open([
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'pending',
        subjectId: null,
        subjectTitle: null,
        day: TODAY,
        title: 'Entregar práctica',
        note: '',
        startsAt: null,
        endsAt: null,
        color: null,
        isPrivate: true,
        doneAt: null,
      },
    ]);
    expect(screen.getByText(old.offline)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.add })).toBeNull();
    const piece = need(pieceOf(/^Entregar práctica/));
    expect(piece).not.toHaveAttribute('aria-keyshortcuts');
    expect(screen.queryByRole('checkbox', { name: /Entregar práctica/ })).toBeNull();
    await waitFor(async () => {
      await user.click(piece);
      expect(screen.getByRole('dialog', { name: text.detail.label })).toBeVisible();
    });
    const detail = within(screen.getByRole('dialog', { name: text.detail.label }));
    expect(detail.getByRole('button', { name: text.detail.markDone })).toBeDisabled();
    expect(server.calls.filter(({ name }) => /save|done|delete/.test(name))).toHaveLength(0);
  });
});
