// @vitest-environment jsdom
// Los paneles del calendario nuevo, solos. El aviso de privacidad que falta, lo que contesta la base y tocar fuera con algo
// escrito. Lo demás va en calendarDates.test.tsx, con la pantalla completa
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDetails } from '@/data/catalog/studentDates';
import type * as CloudClient from '@/data/cloud/client';
import { loadCloud } from '@/data/cloud/client';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { useToasts } from '@/ui/components/toastStore';
import { DatePanels, type DatePanelsHandle } from './DatePanels';
import { anchorAt } from './panelAnchor';
import type { DateActions } from './useDateActions';
import type { CalendarDatesState } from './useStudentDates';

vi.mock('@/data/cloud/client', async (original) => ({
  ...(await original<typeof CloudClient>()),
  loadCloud: vi.fn(),
}));

const text = calendarDatesText;
const old = studentDatesText.calendar;
const TODAY = '2027-01-15';
const SUBJECT = '22222222-2222-4222-8222-222222222222';
const exam = withDetails({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'partial',
  subjectId: SUBJECT,
  subjectTitle: 'Bioquímica',
  day: '2027-02-03',
  note: '',
  isPrivate: true,
});

const save = vi.fn<DateActions['save']>();
const actions: DateActions = {
  save,
  change: vi.fn(),
  setDone: vi.fn(),
  remove: vi.fn(),
  undo: vi.fn(),
  quiet: vi.fn(),
  withdraw: vi.fn(),
};
const handle = createRef<DatePanelsHandle>();

const view = (patch: Partial<CalendarDatesState> = {}) => {
  const state: CalendarDatesState = {
    dates: [],
    entries: [exam],
    details: true,
    consentedAt: '2026-12-01T12:00:00.000Z',
    noticeAccepted: true,
    acceptNotice: () => Promise.resolve(true),
    online: true,
    loading: false,
    failure: null,
    reload: vi.fn(),
    apply: vi.fn(),
    ...patch,
  };
  return (
    <MemoryRouter>
      <button
        type="button"
        onClick={(event) => {
          handle.current?.openNew(
            { day: '2027-02-10', startsAt: null, endsAt: null },
            anchorAt(event.currentTarget),
          );
        }}
      >
        Otro día
      </button>
      <DatePanels
        ref={handle}
        state={state}
        actions={actions}
        today={TODAY}
        wide
        ghost={null}
        onDraft={vi.fn()}
      />
    </MemoryRouter>
  );
};
const openNew = () => {
  act(() => {
    handle.current?.openNew(
      { day: '2027-02-03', startsAt: null, endsAt: null },
      anchorAt(document.body),
    );
  });
  return screen.findByRole('dialog', { name: old.form.newTitle });
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  save.mockReset().mockResolvedValue({ ok: true, id: exam.id });
  vi.mocked(loadCloud).mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () =>
          Promise.resolve({
            data: [{ id: SUBJECT, title: 'Bioquímica', position: 1 }],
            error: null,
          }),
      }),
    }),
  } as never);
});
afterEach(() => {
  cleanup();
  useToasts.setState({ toasts: [] });
  vi.unstubAllGlobals();
});

describe('DatePanels', () => {
  it('sin el aviso vigente lo pide ahí mismo, y al aceptarlo el foco regresa a la casilla', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      view({
        noticeAccepted: false,
        acceptNotice: () => {
          rerender(view());
          return Promise.resolve(true);
        },
      }),
    );
    act(() => {
      handle.current?.openEdit(exam, { share: true });
    });
    const form = within(await screen.findByRole('dialog', { name: old.form.editTitle }));
    const notice = within(form.getByRole('region', { name: old.notice.title }));
    await user.click(form.getByRole('button', { name: old.form.save }));
    expect(save).not.toHaveBeenCalled();
    await user.click(notice.getByRole('button', { name: old.notice.accept }));
    await waitFor(() => {
      expect(form.queryByRole('region', { name: old.notice.title })).toBeNull();
      expect(form.getByRole('checkbox', { name: text.form.share })).toHaveFocus();
    });
    await user.click(form.getByRole('button', { name: old.form.save }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ id: exam.id, share: true, acceptName: false }),
      'Bioquímica',
      exam,
    );
  });

  it('lo que rechaza la base se dice y no se pierde lo escrito', async () => {
    const user = userEvent.setup();
    save.mockResolvedValueOnce({ ok: false, reason: 'invalid', problem: 'duplicate' });
    render(view());
    const form = within(await openNew());
    await form.findByRole('option', { name: 'Bioquímica' });
    await user.type(form.getByRole('textbox', { name: text.form.titleOptional }), 'Primer parcial');
    await user.selectOptions(form.getByRole('combobox', { name: old.form.subject }), SUBJECT);
    await user.click(form.getByRole('button', { name: text.form.save }));
    expect(await form.findByText(old.problems.duplicate)).toBeVisible();
    expect(form.getByRole('textbox', { name: text.form.titleOptional })).toHaveValue(
      'Primer parcial',
    );
    // Más opciones abre el cajón con lo mismo
    await user.click(form.getByRole('button', { name: text.form.more }));
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: old.form.note })).toBeVisible();
    });
    expect(screen.getByDisplayValue('Primer parcial')).toBeVisible();
  });

  it('tocar fuera con algo escrito la cierra con su aviso y no abre otra encima', async () => {
    const user = userEvent.setup();
    render(view());
    const form = within(await openNew());
    await user.type(form.getByRole('textbox', { name: text.form.titleOptional }), 'Congreso');
    // Radix empieza a escuchar fuera un instante después de abrir
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    const other = screen.getByRole('button', { name: 'Otro día' });
    await user.click(other);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(useToasts.getState().toasts.map((toast) => toast.text)).toEqual([text.toast.draft]);
    // Después ya abre una nueva, también con el teclado, y vacía
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    act(() => {
      other.focus();
    });
    await user.keyboard('{Enter}');
    const next = within(await screen.findByRole('dialog', { name: old.form.newTitle }));
    expect(next.getByRole('textbox', { name: text.form.titleOptional })).toHaveValue('');
    expect(next.getByLabelText(old.form.day)).toHaveValue('2027-02-10');
  });

  it('sin poder guardar, el detalle solo se lee', async () => {
    render(view({ online: false }));
    act(() => {
      handle.current?.openDetail(exam.id, anchorAt(document.body));
    });
    const detail = within(await screen.findByRole('dialog', { name: text.detail.label }));
    expect(detail.getByText(old.onlyMe)).toBeVisible();
    expect(detail.queryByRole('checkbox')).toBeNull();
    expect(
      detail.getByRole('button', { name: old.editFor('Parcial de Bioquímica') }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: old.consent.withdraw })).toBeDisabled();
  });
});
