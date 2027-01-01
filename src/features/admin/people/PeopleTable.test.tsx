// @vitest-environment jsdom
// La tabla de personas con el detalle que manda la base nueva y sin él. Ningún dato es real
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectoryRow, PersonDetail } from '@/data/admin/people/directoryTypes';
import { panelDataText } from '@/i18n/lanes/panelData';
import { peopleLaneText } from '@/i18n/lanes/people';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { NAME, person } from './peopleFakeWorld';
import { PeopleTable } from './PeopleTable';

const copy = peopleLaneText.table;
const more = panelDataText.people;

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const course = (title: string) => ({ id: title, slug: title.toLowerCase(), title });
const detail = (patch: Partial<PersonDetail> = {}): PersonDetail => ({
  state: 'active',
  allCourses: false,
  sees: [course('Uno'), course('Dos'), course('Tres')],
  teaches: [],
  teachesTotal: 0,
  ...patch,
});

const show = (rows: DirectoryRow[], suspended = false) =>
  render(
    <PeopleTable
      rows={rows}
      openId={null}
      onOpen={vi.fn()}
      opensDrawer
      suspended={suspended}
      toolbar={null}
      empty={null}
    />,
  );
const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent);
const rowOf = (name = NAME) => within(screen.getByText(name).closest('tr') as HTMLElement);

describe('PeopleTable. Sin el estado en la base', () => {
  it('dice cuántos cursos son y no inventa una columna de estado', () => {
    show([person(), person({ userId: 'b', fullName: 'Otra Persona', courses: 0 })]);
    expect(headers()).toEqual(Object.values(copy.columns));
    expect(rowOf().getByText(copy.coursesShort('3'))).toBeInTheDocument();
    expect(rowOf('Otra Persona').getByText(copy.noCourses)).toBeInTheDocument();
    for (const state of Object.values(more.state)) expect(screen.queryByText(state)).toBeNull();
  });

  it('en la lista de suspendidas la etiqueta va con el rol', () => {
    show([person()], true);
    expect(rowOf().getByText(copy.suspended)).toBeInTheDocument();
  });
});

describe('PeopleTable. Con el estado en la base', () => {
  it('cada quien lleva su estado y los primeros cursos por su nombre', () => {
    show([
      person({ detail: detail() }),
      person({ userId: 'b', fullName: 'Sin Clave', detail: detail({ state: 'no_password' }) }),
      person({
        userId: 'c',
        fullName: 'Sin Cursos',
        courses: 0,
        detail: detail({ sees: [] }),
      }),
      person({
        userId: 'd',
        fullName: 'Con Todo',
        courses: 9,
        detail: detail({ allCourses: true }),
      }),
    ]);
    expect(headers()).toEqual([...Object.values(copy.columns), more.column]);
    expect(rowOf().getByText(more.state.active)).toBeInTheDocument();
    expect(rowOf().getByText('Uno')).toBeInTheDocument();
    expect(rowOf().getByText('Dos')).toBeInTheDocument();
    expect(rowOf().queryByText('Tres')).toBeNull();
    expect(rowOf().getByText(more.more(1))).toBeInTheDocument();
    expect(rowOf().queryByText(copy.coursesShort('3'))).toBeNull();
    expect(rowOf('Sin Clave').getByText(more.state.no_password)).toBeInTheDocument();
    expect(rowOf('Sin Cursos').getByText(copy.noCourses)).toBeInTheDocument();
    expect(rowOf('Con Todo').getByText(copy.allCoursesShort)).toBeInTheDocument();
  });

  it('los que faltan salen del total, aunque la base solo mande los primeros', () => {
    show([person({ courses: 15, detail: detail() })]);
    expect(rowOf().getByText(more.more(13))).toBeInTheDocument();
  });

  it('de un instructor dice lo que imparte, y aparte lo que puede ver si compró algo', () => {
    const teaches = { teaches: [course('Propio')], teachesTotal: 4 };
    show([
      person({ role: 'instructor', courses: 0, detail: detail({ ...teaches, sees: [] }) }),
      person({
        userId: 'b',
        fullName: 'También Alumna',
        role: 'instructor',
        courses: 1,
        detail: detail({ ...teaches, sees: [course('Comprado')] }),
      }),
    ]);
    expect(rowOf().getByText(more.teaches)).toBeInTheDocument();
    expect(rowOf().getByText('Propio')).toBeInTheDocument();
    expect(rowOf().getByText(more.more(3))).toBeInTheDocument();
    expect(rowOf().queryByText(copy.noCourses)).toBeNull();
    expect(rowOf().queryByText(more.sees)).toBeNull();
    expect(rowOf('También Alumna').getByText(more.sees)).toBeInTheDocument();
    expect(rowOf('También Alumna').getByText('Comprado')).toBeInTheDocument();
  });

  it('una suspendida lo dice una sola vez, también en su lista', () => {
    show([person({ detail: detail({ state: 'suspended' }) })], true);
    expect(rowOf().getAllByText(more.state.suspended)).toHaveLength(1);
  });

  it('a 80rem la universidad cede su lugar, y vuelve en una ventana más ancha', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: Number(/min-width: ([\d.]+)rem/.exec(query)?.[1] ?? 0) <= 80,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show([person()]);
    expect(headers()).toContain(copy.columns.university);
    cleanup();
    show([person({ detail: detail() })]);
    expect(headers()).not.toContain(copy.columns.university);
    cleanup();
    stubViewport('wide');
    show([person({ detail: detail() })]);
    expect(headers()).toContain(copy.columns.university);
  });

  it('en el teléfono el estado solo sale si no es el normal, y los cursos en un renglón', () => {
    stubViewport('narrow');
    show([
      person({ detail: detail() }),
      person({ userId: 'b', fullName: 'Sin Clave', detail: detail({ state: 'no_password' }) }),
      person({
        userId: 'c',
        fullName: 'Da Clases',
        role: 'instructor',
        courses: 0,
        detail: detail({ sees: [], teaches: [course('Propio')], teachesTotal: 2 }),
      }),
    ]);
    expect(screen.queryByText(more.state.active)).toBeNull();
    expect(screen.getByText(more.state.no_password)).toBeInTheDocument();
    expect(screen.getAllByText(copy.coursesShort('3'))).toHaveLength(2);
    expect(screen.getByText(`${more.teaches} ${copy.coursesShort('2')}`)).toBeInTheDocument();
  });
});
