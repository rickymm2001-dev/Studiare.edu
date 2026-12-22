// @vitest-environment jsdom
// El tablero del instructor. Una sola pantalla con sus paneles, los cursos abiertos al llegar y lo demás cerrado,
// diciendo cómo va sin abrirse. El perfil solo sale con su bandera. La API es de mentira
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { writeStoredFlags } from '@/config/featureFlags';
import { instructorApi } from '@/data/instructor/api';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { InstructorBoardScreen } from './InstructorBoardScreen';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

vi.mock('@/data/instructor/api', async () => {
  const { fakeApi } = await import('@/data/instructor/fakeApi');
  return { instructorApi: fakeApi() };
});

const board = boardsText.instructor;
const copy = panelsLaneText.instructor;
const ids = panelsNav.instructorPanels;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  usePreferences.setState({ role: 'instructor' });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

function Here() {
  const { pathname, hash } = useLocation();
  return <output data-testid="aqui">{`${pathname}${hash}`}</output>;
}

const open = (at: string = panelsNav.paths.instructor) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <InstructorBoardScreen />
      <Here />
    </MemoryRouter>,
  );

const panels = () => screen.getByRole('group', { name: board.panelsLabel });
const header = (title: string) => within(panels()).getByRole('button', { name: title });

describe('tablero del instructor', () => {
  it('trae sus seis paneles en orden, con su pista o cómo va, los cursos abiertos y lo demás cerrado', async () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    const { courses, students, results, sales, booking, support } = board.panels;
    // El seguimiento por WhatsApp y Meet sale con su bandera, que en desarrollo nace prendida
    const expected = [courses, students, results, sales, booking, support];
    const buttons = within(panels())
      .getAllByRole('heading', { level: 2 })
      .map((title) => within(title).getByRole('button'));
    expect(buttons).toEqual(expected.map(({ title }) => header(title)));
    expect(header(courses.title)).toHaveAccessibleDescription(courses.hint);
    for (const { title } of expected) {
      expect(header(title)).toHaveAttribute('aria-expanded', String(title === courses.title));
    }
    expect(await screen.findByText(copy.subjects.empty)).toBeVisible();
    expect(header(students.title)).toHaveAccessibleDescription(board.status.students(0, 0, false));
    expect(header(sales.title)).toHaveAccessibleDescription(board.status.noSales);
    expect(header(booking.title)).toHaveAccessibleDescription(board.status.noBooking);
    // De lo cerrado solo se pide cómo va
    expect(instructorApi.listSubjects).toHaveBeenCalledTimes(1);
    expect(instructorApi.listStudents).toHaveBeenCalledTimes(1);
    expect(instructorApi.salesByMonth).toHaveBeenCalledTimes(1);
    expect(instructorApi.salesByMonth).toHaveBeenCalledWith(1);
    expect(instructorApi.getBookingUrl).toHaveBeenCalledTimes(1);
    // Los resultados de cuestionarios no se piden hasta abrir su panel
    expect(header(results.title)).toHaveAccessibleDescription(results.hint);
    expect(instructorApi.listQuizResults).not.toHaveBeenCalled();
    expect(instructorApi.listAllStudents).not.toHaveBeenCalled();
  });

  it('abrir un panel cierra el otro, pide lo suyo y queda en la dirección', async () => {
    const user = userEvent.setup();
    open();
    const { courses, students } = board.panels;
    await user.click(header(students.title));
    expect(header(students.title)).toHaveAttribute('aria-expanded', 'true');
    expect(header(courses.title)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('aqui')).toHaveTextContent(
      `${panelsNav.paths.instructor}#${ids.students}`,
    );
    expect(await screen.findByText(copy.students.empty, {}, WAIT)).toBeVisible();
    // La línea de cómo va pide una página. El panel abierto pide la lista completa
    expect(instructorApi.listStudents).toHaveBeenCalledTimes(1);
    expect(instructorApi.listAllStudents).toHaveBeenCalledTimes(1);
  });

  it.each([
    [ids.results, board.panels.results.title, copy.results.empty],
    [ids.sales, board.panels.sales.title, copy.sales.monthsEmpty],
    [ids.booking, board.panels.booking.title, copy.booking.none],
  ])('llegar a #%s abre su panel y lleva ahí el foco', async (id, title, inside) => {
    open(`${panelsNav.paths.instructor}#${id}`);
    expect(await screen.findByText(inside, {}, WAIT)).toBeVisible();
    expect(header(title)).toHaveAttribute('aria-expanded', 'true');
    expect(header(board.panels.courses.title)).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(header(title)).toHaveFocus();
    });
  });

  it('Mi perfil no sale sin la bandera instructorProfiles, ni con su dirección', async () => {
    writeStoredFlags({ instructorProfiles: false });
    open(`${panelsNav.paths.instructor}#${ids.profile}`);
    // Sin ese panel la dirección no dice nada y quedan abiertos los cursos
    expect(await screen.findByText(copy.subjects.empty)).toBeVisible();
    expect(within(panels()).queryByRole('button', { name: board.panels.profile.title })).toBeNull();
  });

  it('con la bandera prendida Mi perfil es el último panel', () => {
    writeStoredFlags({ instructorProfiles: true });
    open();
    const titles = within(panels()).getAllByRole('heading', { level: 2 });
    expect(titles).toHaveLength(7);
    expect(titles.at(-1)).toContainElement(header(board.panels.profile.title));
  });

  it('Fechas de mis alumnos solo sale con la bandera studentDates', async () => {
    writeStoredFlags({ studentDates: true });
    open(`${panelsNav.paths.instructor}#${ids.dates}`);
    expect(await screen.findByText(studentDatesText.instructor.empty, {}, WAIT)).toBeVisible();
    expect(header(board.panels.dates.title)).toHaveAttribute('aria-expanded', 'true');
    expect(instructorApi.listStudentDates).toHaveBeenCalledWith(null);
    cleanup();
    writeStoredFlags({ studentDates: false });
    open();
    expect(within(panels()).queryByRole('button', { name: board.panels.dates.title })).toBeNull();
  });

  it('sin la bandera courseSupport no sale el panel del seguimiento', () => {
    writeStoredFlags({ courseSupport: false });
    open();
    expect(within(panels()).queryByRole('button', { name: board.panels.support.title })).toBeNull();
  });
});
