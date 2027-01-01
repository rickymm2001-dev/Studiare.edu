// @vitest-environment jsdom
// El Panel del instructor. El menú con sus apartados, cada uno con su dirección, e Inicio al llegar. Lo que depende de una
// bandera solo sale con ella. La API es de mentira. Las tarjetas de Inicio se prueban en home/InstructorHomeSection.test.tsx
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { screenPath } from '@/app/screens';
import { writeStoredFlags } from '@/config/featureFlags';
import { instructorApi } from '@/data/instructor/api';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { createInstructorHomeReaders } from './home/homeData';
import { InstructorBoardScreen } from './InstructorBoardScreen';
import { UnsavedChangesArea } from './unsavedChanges';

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
  const { pathname, search, hash } = useLocation();
  return <output data-testid="aqui">{`${pathname}${search}${hash}`}</output>;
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
  it('abre en Resumen y el menú trae la salida a la app y sus cinco apartados, cada uno con su dirección', () => {
    writeStoredFlags({
      studentDates: true,
      courseBooking: true,
      courseSupport: true,
      instructorProfiles: true,
    });
    open();
    expect(screen.getByRole('heading', { level: 1, name: board.title })).toBeVisible();
    const links = within(menu()).getAllByRole('link');
    expect(links.map((link) => [link.textContent.trim(), link.getAttribute('href')])).toEqual([
      [panelFrameText.backToApp, screenPath('home')],
      ['Resumen', panelsNav.paths.instructor],
      ['Mis cursos', at(ids.courses)],
      ['Alumnos', at(ids.students)],
      ['Ventas', at(ids.sales)],
      ['Perfil y contacto', at(ids.profile)],
    ]);
    expect(entry(board.sections.home)).toHaveAttribute('aria-current', 'page');
  });

  it('Resumen no repite el menú en accesos directos, y cómo va una pestaña lo dice la pestaña', async () => {
    writeStoredFlags({ courseBooking: true, instructorProfiles: true });
    open();
    expect(
      await screen.findByRole('region', { name: panelHomeText.instructor.attend.title }, WAIT),
    ).toBeVisible();
    // El único enlace a Perfil y contacto es el del menú
    expect(screen.getAllByRole('link', { name: board.sections.profile.title })).toEqual([
      entry(board.sections.profile.title),
    ]);
    cleanup();
    open(`${at(ids.profile)}?tab=citas`);
    expect(await screen.findByText(board.status.noBooking, {}, WAIT)).toBeVisible();
  });

  it('con algo escrito en Citas, cambiar de pestaña pregunta antes, y solo el ancla no', async () => {
    writeStoredFlags({ courseBooking: true, instructorProfiles: true, courseSupport: true });
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: '/instructor',
          element: (
            <UnsavedChangesArea>
              <InstructorBoardScreen readers={readers} />
            </UnsavedChangesArea>
          ),
          children: [{ path: '*' }],
        },
      ],
      { initialEntries: [`${at(ids.profile)}?tab=citas`] },
    );
    render(<RouterProvider router={router} />);
    const field = await screen.findByLabelText(copy.booking.urlLabel, {}, WAIT);
    await user.type(field, 'https://citas.prueba');
    await act(() => router.navigate(`${at(ids.profile)}?tab=citas#abajo`));
    expect(router.state.location.hash).toBe('#abajo');
    expect(screen.queryByRole('alertdialog')).toBeNull();

    const other = board.tabs.profile;
    await user.click(screen.getByRole('tab', { name: other }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: copy.unsaved.stay,
      }),
    );
    expect(screen.getByLabelText(copy.booking.urlLabel)).toHaveValue('https://citas.prueba');
    expect(screen.getByRole('tab', { name: board.tabs.booking })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(screen.getByRole('tab', { name: other }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: copy.unsaved.leave,
      }),
    );
    await waitFor(() => {
      expect(router.state.location.search).toBe('');
    });
    expect(screen.getByRole('tab', { name: other })).toHaveAttribute('aria-selected', 'true');
    // Ya sin nada escrito no pregunta
    await user.click(screen.getByRole('tab', { name: board.tabs.booking }));
    expect(await screen.findByLabelText(copy.booking.urlLabel, {}, WAIT)).toHaveValue('');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('elegir un apartado cambia la página y la dirección, y el menú se queda', async () => {
    const user = userEvent.setup();
    open();
    const before = menu();
    const { students } = board.sections;
    await user.click(entry(students.title));
    expect(screen.getByTestId('aqui')).toHaveTextContent(at(ids.students));
    expect(screen.getByRole('heading', { level: 1, name: students.title })).toBeVisible();
    expect(entry(students.title)).toHaveAttribute('aria-current', 'page');
    expect(entry(board.sections.home)).not.toHaveAttribute('aria-current');
    expect(await screen.findByText(copy.students.empty, {}, WAIT)).toBeVisible();
    expect(menu()).toBe(before);
  });

  it.each([
    [ids.courses, ids.courses, board.sections.courses.title, null, copy.subjects.empty],
    [ids.sales, ids.sales, board.sections.sales.title, null, copy.sales.monthsEmpty],
    [
      ids.results,
      `${ids.students}?tab=resultados`,
      board.sections.students.title,
      board.tabs.results,
      copy.results.empty,
    ],
    [
      ids.booking,
      `${ids.profile}?tab=citas`,
      board.sections.profile.title,
      board.tabs.booking,
      copy.booking.description,
    ],
  ])(
    '/instructor/%s abre lo suyo, con la dirección de antes y con el #',
    async (old, now, title, tab, inside) => {
      writeStoredFlags({ courseBooking: true, instructorProfiles: true });
      for (const address of [at(old), `${panelsNav.paths.instructor}#${old}`, at(now)]) {
        open(address);
        expect(await screen.findByText(inside, {}, WAIT)).toBeVisible();
        expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
        expect(entry(title)).toHaveAttribute('aria-current', 'page');
        expect(screen.getByTestId('aqui').textContent).toBe(at(now));
        if (tab !== null) {
          expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
        }
        cleanup();
      }
    },
  );

  it('con todo prendido, Alumnos y Perfil y contacto traen sus pestañas en orden', () => {
    writeStoredFlags({
      studentDates: true,
      courseBooking: true,
      courseSupport: true,
      instructorProfiles: true,
    });
    open(at(ids.students));
    const names = () => screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(names()).toEqual(['Lista', 'Resultados', 'Fechas']);
    cleanup();
    open(at(ids.profile));
    expect(names()).toEqual(['Perfil público', 'WhatsApp y sesión en vivo', 'Citas']);
  });

  it('sin studentDates no hay pestaña Fechas, y su dirección lleva a la lista de Alumnos', () => {
    writeStoredFlags({ studentDates: false });
    open(at(ids.dates));
    expect(screen.queryByRole('tab', { name: board.tabs.dates })).toBeNull();
    expect(screen.getByRole('tab', { name: board.tabs.list })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('aqui').textContent).toBe(at(ids.students));
  });

  it('Perfil y contacto sale con lo que esté prendido, y sin nada no sale ni se abre', () => {
    const off = { instructorProfiles: false, courseSupport: false, courseBooking: false };
    writeStoredFlags({ ...off, courseSupport: true });
    open(at(ids.booking));
    expect(screen.getByTestId('aqui').textContent).toBe(at(ids.profile));
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([board.tabs.support]);
    cleanup();
    writeStoredFlags(off);
    open(at(ids.support));
    expect(within(menu()).queryByRole('link', { name: board.sections.profile.title })).toBeNull();
    expect(screen.getByTestId('aqui').textContent).toBe(panelsNav.paths.instructor);
  });

  it('Fechas de mis alumnos pide las de todos sus cursos', async () => {
    writeStoredFlags({ studentDates: true });
    open(at(ids.dates));
    expect(await screen.findByText(studentDatesText.instructor.empty, {}, WAIT)).toBeVisible();
    expect(instructorApi.listStudentDates).toHaveBeenCalledWith(null);
  });
});
