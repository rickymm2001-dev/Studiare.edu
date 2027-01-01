// @vitest-environment jsdom
// Tus fechas importantes. El formulario con su línea fija de quién ve la fecha, guardar, editar, borrar, sin conexión y la
// nota como texto. La nube es de mentira
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentDate } from '@/data/catalog/studentDates';
import type * as CloudClient from '@/data/cloud/client';
import { loadCloud } from '@/data/cloud/client';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { ImportantDates, type ImportantDatesHandle } from './ImportantDates';
import type { StudentDatesState } from './useStudentDates';

vi.mock('@/data/cloud/client', async (original) => ({
  ...(await original<typeof CloudClient>()),
  loadCloud: vi.fn(),
}));

/** jsdom no trae ResizeObserver y las opciones de quién la ve lo piden */
class NoResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const text = studentDatesText.calendar;
const audience = studentDatesText.audience;
const TODAY = '2027-01-15';
const SUBJECT = '22222222-2222-4222-8222-222222222222';

const date = (patch: Partial<StudentDate> = {}): StudentDate => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'partial',
  subjectId: SUBJECT,
  subjectTitle: 'Bioquímica',
  day: '2027-02-03',
  note: '',
  isPrivate: false,
  ...patch,
});

const rpc = vi.fn();
const reload = vi.fn();
const acceptNotice = vi.fn();

const handle = createRef<ImportantDatesHandle>();
const show = (patch: Partial<StudentDatesState> = {}, selected = TODAY) => {
  const state: StudentDatesState = {
    dates: [],
    consentedAt: null,
    noticeAccepted: true,
    acceptNotice,
    online: true,
    loading: false,
    failure: null,
    reload,
    ...patch,
  };
  return render(<ImportantDates ref={handle} state={state} selected={selected} today={TODAY} />, {
    wrapper: MemoryRouter,
  });
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  reload.mockReset();
  acceptNotice.mockReset().mockResolvedValue(true);
  const eq = () =>
    Promise.resolve({ data: [{ id: SUBJECT, title: 'Bioquímica', position: 1 }], error: null });
  vi.mocked(loadCloud).mockResolvedValue({
    rpc,
    from: () => ({ select: () => ({ eq }) }),
  } as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Tus fechas importantes', () => {
  it('registra un parcial con el día elegido y avisa que lo verá el instructor', async () => {
    const user = userEvent.setup();
    show({}, '2027-02-03');
    await user.click(screen.getByRole('button', { name: text.add }));
    expect(screen.getByLabelText(text.form.day)).toHaveValue('2027-02-03');
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    expect(screen.getByText(audience.instructor)).toBeVisible();
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('checkbox', { name: text.form.accept }));
    await user.type(screen.getByLabelText(text.form.note), 'Temas 1 a 4');
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('save_student_date', {
      p_id: null,
      p_kind: 'partial',
      p_subject: SUBJECT,
      p_day: '2027-02-03',
      p_note: 'Temas 1 a 4',
      p_private: false,
      p_accept_name: true,
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(text.form.day)).toBeNull();
  });

  it('Mi día abre el formulario con otro día, y el foco llega a él', () => {
    show();
    for (const day of ['2027-02-03', '2027-02-04', '2027-02-04']) {
      act(() => handle.current?.openNew(day));
      expect(screen.getByLabelText(text.form.day)).toHaveValue(day);
      expect(screen.getByRole('heading', { name: text.form.newTitle })).toHaveFocus();
    }
  });

  it('con un alta a medias, otro día solo cambia el día y conserva lo escrito', async () => {
    const user = userEvent.setup();
    show({}, '2027-02-05');
    act(() => handle.current?.openNew('2027-02-03'));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.kind), 'ordinary');
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.type(screen.getByLabelText(text.form.note), 'Temas 1 a 4');
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    const kept = (day: string) => {
      expect(screen.getByLabelText(text.form.day)).toHaveValue(day);
      expect(screen.getByLabelText(text.form.kind)).toHaveValue('ordinary');
      expect(screen.getByLabelText(text.form.subject)).toHaveValue(SUBJECT);
      expect(screen.getByLabelText(text.form.note)).toHaveValue('Temas 1 a 4');
      expect(screen.getByRole('radio', { name: text.form.onlyMe })).toBeChecked();
      expect(screen.getByRole('heading', { name: text.form.newTitle })).toHaveFocus();
    };
    act(() => handle.current?.openNew('2027-02-04'));
    kept('2027-02-04');
    await user.click(screen.getByRole('button', { name: text.add }));
    kept('2027-02-05');
  });

  it('con otra fecha en edición la conserva, le lleva el foco y lo dice', async () => {
    const user = userEvent.setup();
    show({ dates: [date({ note: 'Temas' })] });
    await user.click(screen.getByRole('button', { name: /^Editar/ }));
    await user.type(screen.getByLabelText(text.form.note), ' 1 a 4');
    act(() => handle.current?.openNew('2027-02-20'));
    expect(screen.getByLabelText(text.form.day)).toHaveValue('2027-02-03');
    expect(screen.getByLabelText(text.form.note)).toHaveValue('Temas 1 a 4');
    expect(screen.getByRole('heading', { name: text.form.editTitle })).toHaveFocus();
    expect(screen.getByText(studentCalendarText.finishEditing)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.form.cancel }));
    expect(screen.queryByText(studentCalendarText.finishEditing)).toBeNull();
  });

  it('mientras guarda no abre ni cambia nada, y al terminar se cierra', async () => {
    let finish: (value: unknown) => void = () => undefined;
    rpc.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    show({}, '2027-02-03');
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    await user.click(screen.getByRole('button', { name: text.form.save }));
    act(() => handle.current?.openNew('2027-02-20'));
    expect(screen.getByLabelText(text.form.day)).toHaveValue('2027-02-03');
    await waitFor(() => {
      expect(rpc).toHaveBeenCalled();
    });
    finish({ data: null, error: null });
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(screen.queryByLabelText(text.form.day)).toBeNull();
    // Ya guardada, se puede abrir otra
    act(() => handle.current?.openNew('2027-02-20'));
    expect(screen.getByLabelText(text.form.day)).toHaveValue('2027-02-20');
  });

  it('ninguna de las dos opciones viene puesta, y sin elegir no se guarda', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    expect(screen.getByRole('radio', { name: text.form.visible })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: text.form.onlyMe })).not.toBeChecked();
    expect(screen.getByText(audience.undecided)).toBeVisible();
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(screen.getByText(text.problems.invalid_private)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('la línea cambia al elegir Solo para mí, y así se guarda', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    expect(screen.getByText(audience.onlyMe)).toBeVisible();
    expect(screen.queryByText(audience.instructor)).toBeNull();
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        'save_student_date',
        expect.objectContaining({ p_private: true }),
      );
    });
  });

  it('la primera visible pide la aceptación, que no viene marcada, y sin ella no se manda', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    expect(screen.queryByRole('checkbox', { name: text.form.accept })).toBeNull();
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    const box = screen.getByRole('checkbox', { name: text.form.accept });
    expect(box).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(screen.getByText(text.problems.consent_required)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
    // Marcada y luego privada. La aceptación no viaja, y al volver a visible hay que marcarla otra vez
    await user.click(box);
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    expect(screen.queryByRole('checkbox', { name: text.form.accept })).toBeNull();
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    expect(screen.getByRole('checkbox', { name: text.form.accept })).not.toBeChecked();
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    await user.click(screen.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        'save_student_date',
        expect.objectContaining({ p_private: true, p_accept_name: false }),
      );
    });
  });

  it('junto a la casilla está el enlace para leer el aviso de privacidad', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    const link = screen.getByRole('link', { name: new RegExp(text.form.readNotice) });
    expect(link).toHaveAttribute('href', '/privacidad');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('sin el aviso vigente aceptado no se guarda una visible, y se acepta ahí mismo', async () => {
    const user = userEvent.setup();
    show({ noticeAccepted: false, consentedAt: '2027-01-10T18:00:00+00:00' });
    // Fuera del formulario también se dice, porque el instructor está viendo el alias
    expect(screen.getByRole('region', { name: text.notice.title })).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.add }));
    expect(screen.queryByRole('region', { name: text.notice.title })).toBeNull();
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    const block = within(screen.getByRole('region', { name: text.notice.title }));
    expect(block.getByRole('link', { name: new RegExp(text.notice.read) })).toHaveAttribute(
      'href',
      '/privacidad',
    );
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(screen.getByText(text.problems.notice_required)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
    acceptNotice.mockResolvedValueOnce(false);
    await user.click(block.getByRole('button', { name: text.notice.accept }));
    expect(await block.findByText(text.notice.failed)).toBeVisible();
    await user.click(block.getByRole('button', { name: text.notice.accept }));
    expect(acceptNotice).toHaveBeenCalledTimes(2);
  });

  it('sin el aviso vigente una fecha solo para el alumno sí se guarda', async () => {
    const user = userEvent.setup();
    show({ noticeAccepted: false });
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    expect(screen.queryByRole('region', { name: text.notice.title })).toBeNull();
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(await screen.findByText(text.saved)).toBeVisible();
  });

  it('si la base dice que falta el aviso, se vuelve a leer para pedirlo', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: { code: '22023', hint: 'notice_required' } });
    show({ dates: [date()] });
    const what = studentDatesText.dayAndTitle('3 de febrero', 'Parcial de Bioquímica');
    await user.click(screen.getByRole('button', { name: text.editFor(what) }));
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(await screen.findByText(text.problems.notice_required)).toBeVisible();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('quien ya aceptó no la vuelve a marcar, y la puede retirar', async () => {
    const user = userEvent.setup();
    const consentedAt = '2027-01-10T18:00:00+00:00';
    show({ consentedAt });
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    expect(screen.queryByRole('checkbox', { name: text.form.accept })).toBeNull();
    expect(screen.getByText(audience.instructor)).toBeVisible();
    expect(screen.getByText(text.consent.accepted(consentedAt))).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.consent.withdraw }));
    expect(await screen.findByText(text.consent.withdrawn)).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('withdraw_student_dates_consent');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('sin aceptación vigente, corregir una ya visible no la pide y dice que sale el alias', async () => {
    const user = userEvent.setup();
    show({ dates: [date()] });
    const what = studentDatesText.dayAndTitle('3 de febrero', 'Parcial de Bioquímica');
    expect(screen.queryByRole('button', { name: text.consent.withdraw })).toBeNull();
    await user.click(screen.getByRole('button', { name: text.editFor(what) }));
    expect(screen.queryByRole('checkbox', { name: text.form.accept })).toBeNull();
    expect(screen.getByText(audience.instructorAlias)).toBeVisible();
  });

  it('una fecha de otro tipo sin materia dice que solo la ve el alumno', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await user.selectOptions(screen.getByLabelText(text.form.kind), 'other');
    await user.click(screen.getByRole('radio', { name: text.form.visible }));
    expect(screen.getByText(audience.onlyMe)).toBeVisible();
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    expect(screen.getByText(audience.instructor)).toBeVisible();
  });

  it('un examen sin materia no se manda y dice qué falta', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(screen.getByText(text.problems.subject_required)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lo que rechaza la base se dice y no se pierde lo escrito', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: { code: '22023', hint: 'duplicate' } });
    show();
    await user.click(screen.getByRole('button', { name: text.add }));
    await screen.findByRole('option', { name: 'Bioquímica' });
    await user.selectOptions(screen.getByLabelText(text.form.subject), SUBJECT);
    await user.click(screen.getByRole('radio', { name: text.form.onlyMe }));
    await user.type(screen.getByLabelText(text.form.note), 'Mi nota');
    await user.click(screen.getByRole('button', { name: text.form.save }));
    expect(await screen.findByText(text.problems.duplicate)).toBeVisible();
    expect(screen.getByLabelText(text.form.note)).toHaveValue('Mi nota');
    expect(reload).not.toHaveBeenCalled();
  });

  it('separa las próximas de las que ya pasaron y dice quién ve cada una', () => {
    show({
      dates: [
        date({ id: 'a', day: '2027-01-10', kind: 'ordinary' }),
        date({ id: 'b' }),
        date({ id: 'c', day: '2027-02-05', isPrivate: true }),
      ],
    });
    const next = within(screen.getByRole('list', { name: text.listLabel }));
    expect(next.getAllByRole('listitem')).toHaveLength(2);
    expect(next.getByText(text.seenByInstructor)).toBeVisible();
    expect(next.getByText(text.onlyMe)).toBeVisible();
    expect(next.queryByText(/Ordinario/)).toBeNull();
  });

  it('la nota se pinta como texto, nunca como HTML', () => {
    const { container } = show({ dates: [date({ note: '<img src=x onerror=alert(1)>' })] });
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
  });

  it('edita con lo que ya tenía y manda su id', async () => {
    const user = userEvent.setup();
    show({ dates: [date({ note: 'Antes', isPrivate: true })] });
    const what = studentDatesText.dayAndTitle('3 de febrero', 'Parcial de Bioquímica');
    await user.click(screen.getByRole('button', { name: text.editFor(what) }));
    expect(screen.getByLabelText(text.form.subject)).toHaveValue(SUBJECT);
    expect(screen.getByRole('radio', { name: text.form.onlyMe })).toBeChecked();
    const note = screen.getByLabelText(text.form.note);
    await user.clear(note);
    await user.type(note, 'Después');
    await user.click(screen.getByRole('button', { name: text.form.save }));
    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        'save_student_date',
        expect.objectContaining({ p_id: date().id, p_note: 'Después', p_private: true }),
      );
    });
  });

  it('borrar pregunta antes', async () => {
    const user = userEvent.setup();
    show({ dates: [date()] });
    const what = studentDatesText.dayAndTitle('3 de febrero', 'Parcial de Bioquímica');
    await user.click(screen.getByRole('button', { name: text.removeFor(what) }));
    expect(rpc).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.confirmYes }));
    expect(await screen.findByText(text.removed)).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('delete_student_date', { p_id: date().id });
  });

  it('sin conexión deja ver lo último conocido y no deja guardar', () => {
    show({ online: false, dates: [date()] });
    expect(screen.getByText(text.offline)).toBeVisible();
    expect(screen.getByRole('list', { name: text.listLabel })).toBeVisible();
    expect(screen.getByRole('button', { name: text.add })).toBeDisabled();
    const what = studentDatesText.dayAndTitle('3 de febrero', 'Parcial de Bioquímica');
    expect(screen.getByRole('button', { name: text.editFor(what) })).toBeDisabled();
  });

  it('sin las funciones en el servidor lo dice y no ofrece guardar', () => {
    show({ failure: 'unavailable' });
    expect(screen.getByText(text.loadFailed.unavailable)).toBeVisible();
    expect(screen.getByRole('button', { name: text.add })).toBeDisabled();
  });
});
