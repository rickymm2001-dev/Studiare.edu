// @vitest-environment jsdom
// El Panel del instructor. El menú con sus apartados, cada uno con su dirección, e Inicio al llegar. Lo que depende de una
// bandera solo sale con ella. La API es de mentira. Las tarjetas de Inicio se prueban en home/InstructorHomeSection.test.tsx
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { writeStoredFlags } from '@/config/featureFlags';
import { instructorApi } from '@/data/instructor/api';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { createInstructorHomeReaders } from './home/homeData';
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
  stubViewport('wide');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const readers = createInstructorHomeReaders({
  loadCatalog: () => Promise.resolve({ ok: true, catalog: { subjects: [] } }),
  loadReviews: () => Promise.resolve({ ok: true, reviews: null }),
});

function Here() {
  const { pathname, hash } = useLocation();
  return <output data-testid="aqui">{`${pathname}${hash}`}</output>;
}

const open = (at: string = panelsNav.paths.instructor) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <InstructorBoardScreen readers={readers} />
      <Here />
    </MemoryRouter>,
  );

const menu = () => screen.getByRole('navigation', { name: board.panelsLabel });
const entry = (title: string) => within(menu()).getByRole('link', { name: title });
const at = (id: string) => `${panelsNav.paths.instructor}/${id}`;

describe('Panel del instructor', () => {
  it('abre en Inicio y el menú trae sus apartados por grupo, cada uno con su dirección', async () => {
    writeStoredFlags({
      studentDates: true,
      courseBooking: true,
      courseSupport: true,
      instructorProfiles: true,
    });
    open();
    expect(screen.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    const links = within(menu()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      panelsNav.paths.instructor,
      ...[
        ids.courses,
        ids.results,
        ids.students,
        ids.dates,
        ids.booking,
        ids.support,
        ids.sales,
        ids.profile,
      ].map(at),
    ]);
    expect(entry(panelFrameText.home)).toHaveAttribute('aria-current', 'page');
    expect(
      within(within(menu()).getByRole('list', { name: board.groups.students })).getAllByRole(
        'link',
      ),
    ).toHaveLength(4);
    // Inicio también dice cómo va cada apartado
    expect(await screen.findByText(board.status.noBooking)).toBeVisible();
  });

  it('elegir un apartado cambia la página y la dirección, y el menú se queda', async () => {
    const user = userEvent.setup();
    open();
    const before = menu();
    const { students } = board.panels;
    await user.click(entry(students.title));
    expect(screen.getByTestId('aqui')).toHaveTextContent(at(ids.students));
    expect(screen.getByRole('heading', { level: 1, name: students.title })).toBeVisible();
    expect(entry(students.title)).toHaveAttribute('aria-current', 'page');
    expect(entry(panelFrameText.home)).not.toHaveAttribute('aria-current');
    expect(await screen.findByText(copy.students.empty, {}, WAIT)).toBeVisible();
    expect(menu()).toBe(before);
  });

  it.each([
    [ids.courses, board.panels.courses.title, copy.subjects.empty],
    [ids.results, board.panels.results.title, copy.results.empty],
    [ids.sales, board.panels.sales.title, copy.sales.monthsEmpty],
    [ids.booking, board.panels.booking.title, copy.booking.none],
  ])('/instructor/%s se abre directo, y también con el # de antes', async (id, title, inside) => {
    writeStoredFlags({ courseBooking: true });
    for (const address of [at(id), `${panelsNav.paths.instructor}#${id}`]) {
      open(address);
      expect(await screen.findByText(inside, {}, WAIT)).toBeVisible();
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
      expect(entry(title)).toHaveAttribute('aria-current', 'page');
      expect(screen.getByTestId('aqui')).toHaveTextContent(new RegExp(`^${at(id)}$`));
      cleanup();
    }
  });

  it.each([
    ['instructorProfiles', ids.profile, board.panels.profile.title],
    ['studentDates', ids.dates, board.panels.dates.title],
    ['courseSupport', ids.support, board.panels.support.title],
    ['courseBooking', ids.booking, board.panels.booking.title],
  ] as const)(
    'sin la bandera %s su apartado no sale, y su dirección lleva a Inicio',
    (flag, id, title) => {
      writeStoredFlags({ [flag]: false });
      open(at(id));
      expect(within(menu()).queryByRole('link', { name: title })).toBeNull();
      expect(screen.getByTestId('aqui')).toHaveTextContent(
        new RegExp(`^${panelsNav.paths.instructor}$`),
      );
    },
  );

  it('Fechas de mis alumnos pide las de todos sus cursos', async () => {
    writeStoredFlags({ studentDates: true });
    open(at(ids.dates));
    expect(await screen.findByText(studentDatesText.instructor.empty, {}, WAIT)).toBeVisible();
    expect(instructorApi.listStudentDates).toHaveBeenCalledWith(null);
  });
});
