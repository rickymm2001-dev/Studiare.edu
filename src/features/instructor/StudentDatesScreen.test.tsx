// @vitest-environment jsdom
// Fechas de mis alumnos. La lista por día, los nombres al abrir, la nota como texto y el servidor sin la función
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { StudentDateRow } from '@/data/instructor/instructorApi';
import { chosenDateLabel } from '@/i18n/lanes/panels/instructorPeople';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { StudentDatesScreen } from './StudentDatesScreen';

const copy = studentDatesText.instructor;
const row = (patch: Partial<StudentDateRow> = {}): StudentDateRow => ({
  name: 'Ana',
  subjectId: 's1',
  subjectTitle: 'Bioquímica',
  kind: 'partial',
  day: '2027-02-03',
  note: '',
  ...patch,
});
const apiWith = (rows: StudentDateRow[]) =>
  fakeApi({ listStudentDates: vi.fn(() => Promise.resolve(ok({ rows, truncated: false }))) });

beforeEach(() => {
  // Solo la fecha. Los relojes de user-event y de Testing Library siguen siendo los de verdad
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T18:00:00Z') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Fechas de mis alumnos', () => {
  it('dice el día, el examen y cuántos, y al abrir los nombres con su nota como texto', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <StudentDatesScreen api={apiWith([row(), row({ name: 'Beto', note: '<b>Temas</b>' })])} />,
    );
    const list = await screen.findByRole('list', { name: copy.upcomingLabel });
    // A la vista, el examen. La fecha larga la oye el lector de pantalla y la ve quien mira la hoja
    const title = within(list).getByText('parcial de Bioquímica');
    expect(title.parentElement).toHaveTextContent('3 de febrero, parcial de Bioquímica');
    expect(within(list).getByText('3 de febrero,')).toHaveClass('sr-only');
    expect(within(list).getByText(copy.students(2))).toBeVisible();
    expect(within(list).getByText('Ana')).not.toBeVisible();
    await user.click(title);
    expect(within(list).getByText('Ana')).toBeVisible();
    expect(within(list).getByText('Beto')).toBeVisible();
    expect(within(list).getByText('<b>Temas</b>')).toBeVisible();
    expect(container.querySelector('b')).toBeNull();
  });

  it('en una pantalla ancha los alumnos del examen elegido van a un lado, y empieza en el más cercano', async () => {
    stubViewport('wide');
    const user = userEvent.setup();
    render(
      <StudentDatesScreen
        api={apiWith([row(), row({ name: 'Beto', day: '2027-02-10', note: 'Temas 1 a 4' })])}
      />,
    );
    const list = await screen.findByRole('list', { name: copy.upcomingLabel });
    const [first, second] = within(list).getAllByRole('button');
    const detail = (day: string) =>
      within(
        screen.getByRole('region', { name: chosenDateLabel(`${day}, parcial de Bioquímica`) }),
      );
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(detail('3 de febrero').getByText('Ana')).toBeVisible();
    expect(screen.queryByText('Beto')).toBeNull();
    await user.click(second as HTMLElement);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(first).toHaveAttribute('aria-pressed', 'false');
    expect(detail('10 de febrero').getByText('Beto')).toBeVisible();
    expect(detail('10 de febrero').getByText('Temas 1 a 4')).toBeVisible();
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('lo que ya pasó queda aparte', async () => {
    render(<StudentDatesScreen api={apiWith([row({ day: '2027-01-10' })])} />);
    expect(await screen.findByText(copy.emptyUpcoming)).toBeVisible();
    expect(screen.getByText(copy.past)).toBeVisible();
    expect(screen.queryByRole('list', { name: copy.upcomingLabel })).toBeNull();
  });

  it('sin fechas lo dice, y sin la función en el servidor también', async () => {
    render(<StudentDatesScreen api={fakeApi()} />);
    expect(await screen.findByText(copy.empty)).toBeVisible();
    cleanup();
    const api = fakeApi({
      listStudentDates: vi.fn(() => Promise.resolve(fail('unknown', 'server_update_needed'))),
    });
    render(<StudentDatesScreen api={api} />);
    expect(await screen.findByText(copy.unavailable)).toBeVisible();
  });
});
