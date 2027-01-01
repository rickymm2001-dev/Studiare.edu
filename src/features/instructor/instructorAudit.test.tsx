// @vitest-environment jsdom
// Lo que agregó la auditoría del panel del instructor, con una API falsa. Resultados de cuestionarios, lo que le toca de
// sus ventas, mover una clase a otra posición o unidad, confirmar antes de esconder un curso, el aviso de cambios sin
// guardar y la búsqueda y el CSV de Mis alumnos. Los alumnos, los cursos y los montos son de relleno
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  Outlet,
  Route,
  RouterProvider,
  Routes,
} from 'react-router';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { uiText } from '@/i18n/lanes/ui';
import { downloadTextFile } from '../admin/downloadTextFile';
import { BookingScreen } from './BookingScreen';
import { chooseFrom } from './course/chooseFrom';
import { resetVideoUploads, startVideoUpload } from './lesson/videoUploads';
import { QuizResultsScreen } from './QuizResultsScreen';
import { SalesScreen } from './SalesScreen';
import { StudentsScreen } from './StudentsScreen';
import { SubjectEditorScreen } from './SubjectEditorScreen';
import { UnsavedChangesArea } from './unsavedChanges';
import { useUnsavedChanges } from './useUnsavedChanges';

vi.setConfig({ testTimeout: 30_000 });
vi.mock('../admin/downloadTextFile', () => ({ downloadTextFile: vi.fn() }));

const text = panelsLaneText.instructor;

beforeEach(() => {
  vi.mocked(downloadTextFile).mockClear();
  usePreferences.setState({ role: 'instructor' });
});

afterEach(() => {
  cleanup();
  resetVideoUploads();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '12121212-1212-4212-8212-121212121212';
const B1 = '22222222-2222-4222-8222-222222222222';
const B2 = '77777777-7777-4777-8777-777777777777';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
const L3 = '55555555-5555-4555-8555-555555555555';
const Q1 = '66666666-6666-4666-8666-666666666666';
const Q2 = '88888888-8888-4888-8888-888888888888';
const AT = '2027-03-10T12:00:00.000Z';

const lesson = (id: string, title: string, status: string) => ({
  id,
  title,
  status,
  durationSeconds: null,
  assetCount: 1,
  quizCount: 0,
});

/** Un curso publicado con tres clases en la primera unidad (borrador, publicada y pendiente) y una unidad vacía */
const TREE = {
  id: S1,
  title: 'Anatomía',
  description: 'Todo el cuerpo',
  status: 'published',
  blocks: [
    {
      id: B1,
      title: 'Tórax',
      description: '',
      status: 'published',
      lessons: [
        lesson(L1, 'Corazón', 'draft'),
        lesson(L2, 'Pulmón', 'published'),
        lesson(L3, 'Pleura', 'pending'),
      ],
    },
    { id: B2, title: 'Abdomen', description: '', status: 'published', lessons: [] },
  ],
};

describe('la página de un curso', () => {
  const PATH = `${panelsNav.paths.instructor}/materias/:subjectId`;
  const open = (api: InstructorApi) =>
    render(
      <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
        <Routes>
          <Route path={PATH} element={<SubjectEditorScreen api={api} />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    );
  const withTree = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
    fakeApi({
      getSubject: () => Promise.resolve(ok(TREE)),
      getLesson: (id: string) =>
        Promise.resolve(
          ok({
            id,
            blockId: B1,
            subjectId: S1,
            title: 'Corazón',
            description: '',
            durationSeconds: null,
            status: 'draft',
            isFreeSample: false,
            assets: [],
          }),
        ),
      ...overrides,
    });
  const courseMenu = text.subjects.menuFor('Anatomía');
  /** El renglón que abre una clase. El resumen de al lado también la nombra, así que se busca entre las unidades */
  const lessonRow = async (title: string) =>
    within(await screen.findByRole('region', { name: text.subject.structureTitle })).findByRole(
      'link',
      { name: new RegExp(`^${title}`) },
    );
  const movePanel = (title: string) =>
    within(screen.getByRole('form', { name: text.move.lessonGroup(title) }));
  const openMove = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
    await chooseFrom(user, text.subject.lessonMenuFor(title), text.subject.lessonMove);
    return movePanel(title);
  };

  it('esconder un curso publicado pregunta antes, y cancelar no cambia nada', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, courseMenu, text.hide);
    expect(screen.getByText(text.hideConfirmTitle)).toBeVisible();
    expect(screen.getByText(text.hideConfirmBody('Anatomía'))).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: text.cancel }));
    expect(screen.queryByText(text.hideConfirmTitle)).toBeNull();
    expect(api.setStatus).not.toHaveBeenCalled();
  });

  it('al confirmar lo esconde y lo avisa', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, courseMenu, text.hide);
    await user.click(screen.getByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('subject', S1, 'hidden');
    });
    expect(await screen.findByText(text.statusSaid.subject.hidden)).toBeVisible();
    expect(screen.queryByText(text.hideConfirmTitle)).toBeNull();
  });

  it('esconder una clase publicada pregunta antes, con su propio texto, y cancelar no cambia nada', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, text.subject.lessonMenuFor('Pulmón'), text.hide);
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(text.hideLessonConfirmTitle)).toBeVisible();
    expect(ask.getByText(text.hideLessonConfirmBody('Pulmón'))).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: text.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.setStatus).not.toHaveBeenCalled();
    await chooseFrom(user, text.subject.lessonMenuFor('Pulmón'), text.hide);
    await user.click(screen.getByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L2, 'hidden');
    });
    // Una clase concuerda en femenino
    expect(await screen.findByText(text.statusSaid.lesson.hidden)).toBeVisible();
    expect(text.statusSaid.lesson.hidden).toMatch(/^Quedó escondida la clase/);
  });

  it('esconder una unidad publicada también pregunta antes', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, text.subject.blockMenuFor('Tórax'), text.hide);
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(text.hideBlockConfirmTitle)).toBeVisible();
    expect(ask.getByText(text.hideBlockConfirmBody('Tórax'))).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('block', B1, 'hidden');
    });
    expect(await screen.findByText(text.statusSaid.block.hidden)).toBeVisible();
  });

  it('lleva una clase de la primera a la última posición de un solo paso', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Corazón');
    const position = panel.getByLabelText(text.move.lessonPosition);
    expect(position).toHaveValue('0');
    expect(within(position).getAllByRole('option')).toHaveLength(3);
    // Sin cambios no hay nada que mover
    expect(panel.getByRole('button', { name: text.move.apply })).toBeDisabled();
    await user.selectOptions(position, text.move.positionOption(3, 3));
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L3, L1]);
    });
    expect(api.moveLesson).not.toHaveBeenCalled();
    expect(await screen.findByText(text.subject.placed('Corazón', 3, 3))).toBeVisible();
    // Al guardar se cierra
    expect(screen.queryByRole('form', { name: text.move.lessonGroup('Corazón') })).toBeNull();
  });

  it('pasa una clase en borrador a otra unidad, y avisa que queda al final', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Corazón');
    await user.selectOptions(panel.getByLabelText(text.move.unitLabel), 'Abdomen');
    expect(panel.getByText(text.move.toEndNote)).toBeVisible();
    expect(panel.getByLabelText(text.move.lessonPosition)).toBeDisabled();
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L1, B2);
    });
    expect(api.reorder).not.toHaveBeenCalled();
    expect(await screen.findByText(text.move.lessonMoved('Abdomen'))).toBeVisible();
    expect(api.getSubject).toHaveBeenCalledTimes(2);
  });

  it('una clase pendiente de aprobación también cambia de unidad', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Pleura');
    expect(panel.getByLabelText(text.move.unitLabel)).toBeVisible();
  });

  it('al instructor no le ofrece cambiar de unidad una clase publicada, y le dice por qué', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Pulmón');
    expect(panel.queryByLabelText(text.move.unitLabel)).toBeNull();
    expect(panel.getByText(text.move.publishedNote)).toBeVisible();
    // La posición dentro de su unidad sí
    expect(panel.getByLabelText(text.move.lessonPosition)).toBeEnabled();
  });

  it('el administrador sí cambia de unidad una clase publicada', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Pulmón');
    await user.selectOptions(panel.getByLabelText(text.move.unitLabel), 'Abdomen');
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    // Ya la ven los alumnos, así que confirma antes con lo que cambia para quien compró cada unidad
    expect(api.moveLesson).not.toHaveBeenCalled();
    const { confirm } = text.move.publishedConfirm(1, '', '');
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: confirm }),
    );
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L2, B2);
    });
  });

  it('si la base rechaza el cambio de unidad, dice por qué y el panel se queda abierto', async () => {
    const api = withTree({
      moveLesson: () => Promise.resolve(fail('invalid', 'published_move')),
    });
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Corazón');
    await user.selectOptions(panel.getByLabelText(text.move.unitLabel), 'Abdomen');
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    // El motivo sale en el panel, porque el diálogo tapa el aviso de la página
    expect(await panel.findByText(text.hints.published_move as string)).toBeVisible();
    expect(screen.getByRole('form', { name: text.move.lessonGroup('Corazón') })).toBeVisible();
    expect(api.getSubject).toHaveBeenCalledTimes(1);
  });

  it('si el servidor todavía no trae la función de mover, lo dice claro y no rompe nada', async () => {
    const api = withTree({
      moveLesson: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Corazón');
    await user.selectOptions(panel.getByLabelText(text.move.unitLabel), 'Abdomen');
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    expect(await panel.findByText(text.move.updateNeeded)).toBeVisible();
    await user.click(panel.getByRole('button', { name: text.cancel }));
    expect(await lessonRow('Corazón')).toBeVisible();
  });

  it('con un video subiendo no deja pasarla a otra unidad, y al terminar sí', async () => {
    let finish: ((value: unknown) => void) | undefined;
    const api = withTree({
      uploadLessonVideo: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    const file = new File(['x'], 'clase.mp4', { type: 'video/mp4' });
    void startVideoUpload({ api, lessonId: L1, part: 1, file, durationNote: null });
    const user = userEvent.setup();
    open(api);
    const panel = await openMove(user, 'Corazón');
    expect(panel.queryByLabelText(text.move.unitLabel)).toBeNull();
    expect(panel.getByText(text.move.busyNote)).toBeVisible();
    await user.click(panel.getByRole('button', { name: text.cancel }));
    act(() => finish?.({ ok: false, reason: 'too_large', incomplete: false }));
    const again = await openMove(user, 'Corazón');
    expect(again.getByLabelText(text.move.unitLabel)).toBeVisible();
  });

  it('lleva una unidad a otra posición desde su menú', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, text.subject.blockMenuFor('Abdomen'), text.subject.blockMove);
    const panel = within(screen.getByRole('form', { name: text.move.blockGroup('Abdomen') }));
    expect(panel.queryByLabelText(text.move.unitLabel)).toBeNull();
    await user.selectOptions(
      panel.getByLabelText(text.move.blockPosition),
      text.move.positionOption(1, 2),
    );
    await user.click(panel.getByRole('button', { name: text.move.apply }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('block', S1, [B2, B1]);
    });
  });
});

describe('el aviso de cambios sin guardar', () => {
  function Probe() {
    const [value, setValue] = useState('');
    useUnsavedChanges(value !== '');
    return (
      <>
        <label>
          Campo
          <input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
          />
        </label>
        <Link to="/otra">Ir a otra</Link>
        <Link to="/panel#citas">Abrir otro panel</Link>
      </>
    );
  }
  const openAt = (element: React.ReactNode) => {
    const router = createMemoryRouter(
      [
        {
          element: (
            <UnsavedChangesArea>
              <Outlet />
            </UnsavedChangesArea>
          ),
          children: [
            { path: '/panel', element },
            { path: '/otra', element: <p>Otra pantalla</p> },
          ],
        },
      ],
      { initialEntries: ['/panel'] },
    );
    render(<RouterProvider router={router} />);
    return router;
  };
  const leavePrevented = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('sin cambios se sale sin preguntar', async () => {
    const user = userEvent.setup();
    openAt(<Probe />);
    expect(leavePrevented()).toBe(false);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    expect(await screen.findByText('Otra pantalla')).toBeVisible();
  });

  it('con cambios pregunta, seguir editando se queda y conserva lo tecleado', async () => {
    const user = userEvent.setup();
    openAt(<Probe />);
    await user.type(screen.getByLabelText('Campo'), 'hola');
    expect(leavePrevented()).toBe(true);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: text.unsaved.title });
    expect(within(dialog).getByText(text.unsaved.body)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: text.unsaved.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.getByLabelText('Campo')).toHaveValue('hola');
    expect(screen.queryByText('Otra pantalla')).toBeNull();
  });

  it('salir sin guardar sí sale', async () => {
    const user = userEvent.setup();
    openAt(<Probe />);
    await user.type(screen.getByLabelText('Campo'), 'hola');
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: text.unsaved.title });
    await user.click(within(dialog).getByRole('button', { name: text.unsaved.leave }));
    expect(await screen.findByText('Otra pantalla')).toBeVisible();
    expect(leavePrevented()).toBe(false);
  });

  it('la descripción de una unidad a medio escribir avisa antes de salir, al crear y al editar', async () => {
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
        <Routes>
          <Route
            path={`${panelsNav.paths.instructor}/materias/:subjectId`}
            element={<SubjectEditorScreen api={api} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    // Al crear. El nombre solo no pregunta, la descripción sí
    await user.click(await screen.findByRole('button', { name: text.subject.newBlockButton }));
    await user.type(screen.getByLabelText(text.subject.newBlockTitle), 'Pelvis');
    expect(leave()).toBe(false);
    const fresh = screen.getByLabelText(text.subject.newBlockDescription);
    await user.type(fresh, 'Huesos');
    expect(leave()).toBe(true);
    await user.clear(fresh);
    expect(leave()).toBe(false);
    // Al editar
    await chooseFrom(user, text.subject.blockMenuFor('Tórax'), text.edit);
    expect(leave()).toBe(false);
    await user.type(screen.getByLabelText(text.subject.blockDescription), 'Corazón y pulmones');
    expect(leave()).toBe(true);
    // Cancelar la edición descarta lo escrito y deja de avisar
    const form = within(screen.getByRole('form', { name: text.subject.blockEdit('Tórax') }));
    await user.click(form.getByRole('button', { name: text.cancel }));
    expect(leave()).toBe(false);
  });

  it('cambiar solo el nombre de una unidad que ya existe también avisa antes de salir', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    openAt(
      <Routes>
        <Route path="*" element={<SubjectEditorScreen api={api} />} />
      </Routes>,
    );
    await chooseFrom(user, text.subject.blockMenuFor('Tórax'), text.edit);
    const name = screen.getByLabelText(text.subject.blockTitle);
    expect(leavePrevented()).toBe(false);
    await user.type(name, ' y mediastino');
    expect(leavePrevented()).toBe(true);
    // Dejarlo como estaba ya no pregunta
    await user.clear(name);
    await user.type(name, 'Tórax');
    expect(leavePrevented()).toBe(false);
    // Y al salir por un enlace de la página pregunta lo mismo
    await user.type(name, ' y mediastino');
    await user.click(screen.getByRole('link', { name: text.subject.back }));
    const dialog = await screen.findByRole('alertdialog', { name: text.unsaved.title });
    await user.click(within(dialog).getByRole('button', { name: text.unsaved.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(name).toHaveValue('Tórax y mediastino');
  });

  it('abrir otro panel de la misma pantalla no es salir', async () => {
    const user = userEvent.setup();
    const router = openAt(<Probe />);
    await user.type(screen.getByLabelText('Campo'), 'hola');
    await user.click(screen.getByRole('link', { name: 'Abrir otro panel' }));
    await waitFor(() => {
      expect(router.state.location.hash).toBe('#citas');
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText('Campo')).toHaveValue('hola');
  });

  it('la página de citas avisa con la dirección a medio escribir y deja de avisar al guardar', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    openAt(
      <>
        <BookingScreen api={api} />
        <Link to="/otra">Ir a otra</Link>
      </>,
    );
    await user.type(
      await screen.findByLabelText(text.booking.urlLabel),
      'https://cal.ejemplo.mx/dra',
    );
    expect(leavePrevented()).toBe(true);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: text.unsaved.title });
    await user.click(within(dialog).getByRole('button', { name: text.unsaved.stay }));
    await user.click(screen.getByRole('button', { name: text.booking.saveButton }));
    expect(await screen.findByText(text.booking.saved)).toBeVisible();
    expect(leavePrevented()).toBe(false);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    expect(await screen.findByText('Otra pantalla')).toBeVisible();
  });

  it('fuera del panel, sin el área, queda el aviso del navegador y nada se rompe', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText('Campo'), 'hola');
    expect(leavePrevented()).toBe(true);
  });
});

describe('Mis alumnos', () => {
  const student = (alias: string, subjectId = S1, done = 1) => ({
    alias,
    subjectId,
    subjectTitle: subjectId === S1 ? 'Anatomía' : 'Histología',
    accessUntil: AT,
    lessonsDone: done,
    lessonsTotal: 5,
  });
  const withStudents = (rows: ReturnType<typeof student>[], truncated = false) =>
    fakeApi({
      listSubjects: () =>
        Promise.resolve(
          ok([
            {
              id: S1,
              slug: 'anatomia',
              title: 'Anatomía',
              description: '',
              status: 'published',
              blockCount: 1,
              lessonCount: 5,
            },
          ]),
        ),
      listAllStudents: () => Promise.resolve(ok({ rows, truncated })),
    });
  // Sin matchMedia la tabla sale como tarjetas, una por alumno, con su alias de título
  const list = () => screen.getByRole('list', { name: text.students.listLabel });
  const names = () =>
    within(list())
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.break-all')?.textContent);

  it('dos alumnos sin alias salen como renglones distintos y numerados', async () => {
    render(<StudentsScreen api={withStudents([student('Alumno'), student('Alumno', S1, 4)])} />);
    expect(await screen.findByText('Alumno (1)')).toBeVisible();
    expect(screen.getByText('Alumno (2)')).toBeVisible();
    expect(screen.getByText(text.students.progress(4, 5))).toBeVisible();
    expect(screen.getByText(text.students.count(2, 2))).toBeVisible();
  });

  it('busca por alias sin importar acentos y dice cuántos quedaron', async () => {
    const user = userEvent.setup();
    render(
      <StudentsScreen api={withStudents([student('José'), student('Luna'), student('Sol')])} />,
    );
    await user.type(await screen.findByLabelText(text.students.searchLabel), 'jose');
    expect(names()).toEqual(['José']);
    expect(screen.getByText(text.students.count(1, 3))).toBeVisible();
    await user.clear(screen.getByLabelText(text.students.searchLabel));
    await user.type(screen.getByLabelText(text.students.searchLabel), 'zzz');
    expect(screen.getByText(text.students.noMatches)).toBeVisible();
    expect(screen.queryByRole('list', { name: text.students.listLabel })).toBeNull();
    expect(screen.getByRole('button', { name: text.students.exportButton })).toBeDisabled();
  });

  it('en el teléfono se ordena con un selector, y lo elegido vale también para el CSV', async () => {
    const user = userEvent.setup();
    render(
      <StudentsScreen
        api={withStudents([student('Ana', S1, 3), student('Beto', S1, 0), student('Caro', S1, 5)])}
      />,
    );
    const order = await screen.findByLabelText(text.students.sortLabel);
    expect(names()).toEqual(['Ana', 'Beto', 'Caro']);
    await user.selectOptions(order, text.students.sorts.lessDone);
    expect(names()).toEqual(['Beto', 'Ana', 'Caro']);
    vi.mocked(downloadTextFile).mockClear();
    await user.click(screen.getByRole('button', { name: text.students.exportButton }));
    expect(vi.mocked(downloadTextFile).mock.calls[0]?.[1]).toMatch(/Beto[\s\S]*Ana[\s\S]*Caro/);
    vi.mocked(downloadTextFile).mockClear();
    await user.selectOptions(order, text.students.sorts.moreDone);
    expect(names()).toEqual(['Caro', 'Ana', 'Beto']);
    await user.selectOptions(order, text.students.sorts.none);
    expect(names()).toEqual(['Ana', 'Beto', 'Caro']);
  });

  it('descarga en CSV lo que se ve, con alias y sin correos', async () => {
    const user = userEvent.setup();
    render(
      <StudentsScreen
        api={withStudents([student('Luna', S1, 2), student('Alumno'), student('Alumno')])}
      />,
    );
    await user.type(await screen.findByLabelText(text.students.searchLabel), 'alumno');
    await user.click(screen.getByRole('button', { name: text.students.exportButton }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [name, csv, type] = vi.mocked(downloadTextFile).mock.calls[0] ?? [];
    expect(name).toMatch(/^mis-alumnos-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(type).toBe('text/csv');
    const lines = (csv ?? '').trim().split('\r\n');
    expect(lines[0]).toBe('"Alias","Curso","Clases terminadas","Clases del curso","Acceso hasta"');
    // Solo los dos que dejó la búsqueda
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"Alumno (1)","Anatomía","1","5"');
    expect(csv).not.toContain('Luna');
    expect(csv).not.toContain('@');
    expect(csv).not.toContain(S1);
  });

  it('pide la lista completa del curso elegido y pagina en el navegador', async () => {
    const many = Array.from({ length: 60 }, (_, i) => student(`Alumno ${String(i + 1)}`));
    const api = withStudents(many);
    const user = userEvent.setup();
    render(<StudentsScreen api={api} />);
    await screen.findByText('Alumno 1');
    expect(names()).toHaveLength(50);
    await user.click(screen.getByRole('button', { name: text.next }));
    expect(names()).toHaveLength(10);
    expect(api.listAllStudents).toHaveBeenCalledTimes(1);
    expect(api.listAllStudents).toHaveBeenLastCalledWith(null);
    await user.selectOptions(screen.getByLabelText(text.students.subjectFilter), 'Anatomía');
    await waitFor(() => {
      expect(api.listAllStudents).toHaveBeenLastCalledWith(S1);
    });
  });

  it('avisa cuánto le queda solo al acceso que termina dentro de 30 días', async () => {
    const soon = new Date(Date.now() + 5.5 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 90 * 86_400_000).toISOString();
    render(
      <StudentsScreen
        api={withStudents([
          { ...student('Luna'), accessUntil: soon },
          { ...student('Sol'), accessUntil: later },
        ])}
      />,
    );
    expect(await screen.findByText(text.students.daysLeft(5))).toBeVisible();
    expect(screen.getAllByText(/Quedan? \d+ días?/)).toHaveLength(1);
  });

  it('avisa cuando la lista llegó cortada', async () => {
    render(<StudentsScreen api={withStudents([student('Luna')], true)} />);
    expect(await screen.findByText(/Se muestran los primeros/)).toBeVisible();
  });

  it.each([
    ['sin alumnos', ok({ rows: [], truncated: false }), text.students.empty],
    ['con falla', fail('network'), text.failed.network],
  ])('un curso %s deja el filtro en su lugar y con el foco', async (_, answer, says) => {
    const api = withStudents([student('Luna')]);
    const all = api.listAllStudents;
    api.listAllStudents = vi.fn((subject?: string | null) =>
      subject ? Promise.resolve(answer) : all(subject),
    );
    const user = userEvent.setup();
    render(<StudentsScreen api={api} />);
    await screen.findByText('Luna');
    const filter = screen.getByLabelText(text.students.subjectFilter);
    await user.selectOptions(filter, 'Anatomía');
    expect(await screen.findByText(says)).toBeVisible();
    expect(screen.getByLabelText(text.students.subjectFilter)).toBe(filter);
    expect(filter).toHaveFocus();
    await user.selectOptions(filter, text.students.allSubjects);
    expect(await screen.findByText('Luna')).toBeVisible();
  });
});

describe('Mis ventas', () => {
  const detail = (month: string) => {
    const region = screen.getByRole('region', { name: text.sales.detailLabel(month) });
    const values = within(region).getAllByRole('definition');
    return within(region)
      .getAllByRole('term')
      .map((term, i) => [term.textContent, values[i]?.textContent]);
  };

  it('muestra por mes lo cobrado, lo que se descuenta y lo que le toca', async () => {
    const api = fakeApi({
      earningsByMonth: () =>
        Promise.resolve(
          ok([
            {
              month: '2027-03-01',
              orders: 3,
              grossMxn: 1160,
              ivaMxn: 160,
              netOfIvaMxn: 1000,
              refundedMxn: 200,
              commissionMxn: 20,
              royaltyBaseMxn: 780,
              royaltyMxn: 78,
              balanceMxn: 702,
              ivaPct: 16,
              ivaSince: null,
              royaltyPcts: [10],
            },
          ]),
        ),
      royaltyNow: () => Promise.resolve(ok({ pct: 12.5 })),
    });
    render(<SalesScreen api={api} />);
    const table = await screen.findByRole('table', { name: text.sales.monthsLabel });
    const row = within(table).getByRole('row', { name: /marzo de 2027/ });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      text.sales.colMonth,
      royaltyTaxesText.steps.orders,
      royaltyTaxesText.steps.gross,
      royaltyTaxesText.instructor.balance,
    ]);
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['3', '$1,160.00', '$702.00']);
    // La cuenta completa del mes, en el orden en que se resta
    expect(detail('marzo de 2027')).toEqual([
      [royaltyTaxesText.steps.gross, '$1,160.00'],
      [royaltyTaxesText.steps.iva, '$160.00'],
      [royaltyTaxesText.steps.netOfIva, '$1,000.00'],
      [royaltyTaxesText.steps.refunded, '$200.00'],
      [royaltyTaxesText.steps.commission, '$20.00'],
      [royaltyTaxesText.steps.royaltyBase, '$780.00'],
      [royaltyTaxesText.instructor.royaltyPct, '10 %'],
      [royaltyTaxesText.steps.royalty, '$78.00'],
      [royaltyTaxesText.instructor.balance, '$702.00'],
    ]);
    expect(screen.getByText(/vigente hoy, 12\.5 %/)).toBeVisible();
    // Las reglas de la cuenta van plegadas junto a ella
    expect(screen.getByText(royaltyTaxesText.instructor.note)).not.toBeVisible();
    await userEvent.setup().click(screen.getByText(text.sales.howTitle));
    expect(screen.getByText(royaltyTaxesText.instructor.note)).toBeVisible();
    expect(screen.getByText(royaltyTaxesText.instructor.withholding)).toBeVisible();
    expect(
      screen.getByText(royaltyTaxesText.instructor.applied([{ iva: 16, month: null }])),
    ).toBeVisible();
    expect(screen.queryByText(text.sales.earningsUpdateNeeded)).toBeNull();
    // La cuenta la hizo el servidor. La pantalla no vuelve a pedir lo cobrado
    expect(api.salesByMonth).not.toHaveBeenCalled();
    expect(api.earningsByMonth).toHaveBeenCalledWith(12);
  });

  it('dice cada tasa de IVA con su fecha, y sin tasa guardada lo que le toca queda pendiente', async () => {
    const month = (patch: { month: string; ivaPct: number | null; ivaSince: string | null }) => ({
      orders: 1,
      grossMxn: 1000,
      ivaMxn: 0,
      netOfIvaMxn: 1000,
      refundedMxn: 0,
      commissionMxn: 0,
      royaltyBaseMxn: 1000,
      royaltyMxn: 100,
      balanceMxn: 900,
      royaltyPcts: [10, 12.5],
      ...patch,
    });
    const api = fakeApi({
      earningsByMonth: () =>
        Promise.resolve(
          ok([
            month({ month: '2027-03-01', ivaPct: 8, ivaSince: '2027-03-01' }),
            month({ month: '2027-02-01', ivaPct: 16, ivaSince: null }),
            month({ month: '2027-01-01', ivaPct: null, ivaSince: null }),
          ]),
        ),
    });
    render(<SalesScreen api={api} />);
    const table = await screen.findByRole('table', { name: text.sales.monthsLabel });
    const copy = royaltyTaxesText.instructor;
    // Lo que falta se dice a la vista, sin abrir nada
    expect(screen.getByText(copy.notConfigured)).toBeVisible();
    await userEvent.setup().click(screen.getByText(text.sales.howTitle));
    expect(
      screen.getByText(
        copy.applied([
          { iva: 16, month: null },
          { iva: 8, month: 'marzo de 2027' },
        ]),
      ),
    ).toBeVisible();
    const january = within(table).getByRole('row', { name: /enero de 2027/ });
    const cells = within(january).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual(['1', '$1,000.00', copy.pending]);
    await userEvent.setup().click(within(january).getByRole('button', { name: 'enero de 2027' }));
    expect(detail('enero de 2027').map(([, value]) => value)).toEqual([
      '$1,000.00',
      ...Array.from({ length: 5 }, () => copy.pending),
      '10 % y 12.5 %',
      copy.pending,
      copy.pending,
    ]);
  });

  it('las cifras de arriba son del mes más reciente y Compras lista sus órdenes', async () => {
    const api = fakeApi({
      earningsByMonth: () =>
        Promise.resolve(
          ok([
            {
              month: '2027-03-01',
              orders: 3,
              grossMxn: 1160,
              ivaMxn: 160,
              netOfIvaMxn: 1000,
              refundedMxn: 0,
              commissionMxn: 0,
              royaltyBaseMxn: 1000,
              royaltyMxn: 100,
              balanceMxn: 900,
              ivaPct: 16,
              ivaSince: null,
              royaltyPcts: [10],
            },
          ]),
        ),
      listSales: () =>
        Promise.resolve(
          ok([
            {
              paidAt: AT,
              kind: 'subject',
              title: 'Anatomía',
              subjectTitle: 'Anatomía',
              amountMxn: 500,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<SalesScreen api={api} />);
    await screen.findByRole('table', { name: text.sales.monthsLabel });
    const figures = screen.getByRole('region', { name: text.sales.figuresLabel });
    const balance = within(figures).getByText(text.sales.figureBalance('marzo de 2027'));
    expect(balance.closest('div')).toHaveTextContent('$900.00');
    // Sin meses cerrados no hay pendiente que decir
    expect(screen.queryByText(text.sales.figurePending)).toBeNull();
    await user.click(screen.getByRole('tab', { name: text.sales.tabPurchases }));
    const list = screen.getByRole('list', { name: text.sales.listLabel });
    expect(within(list).getByText('$500.00')).toBeVisible();
    // El curso completo no repite su nombre, y sin fechas puestas no hay filtro que quitar
    expect(within(list).getByText('Curso completo')).toBeVisible();
    expect(within(list).getAllByText('Anatomía')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: text.sales.clear })).toBeNull();
    await user.type(screen.getByLabelText(text.sales.fromLabel), '2027-03-01');
    await user.click(screen.getByRole('button', { name: text.sales.clear }));
    expect(screen.getByLabelText(text.sales.fromLabel)).toHaveValue('');
    expect(screen.getByText(text.sales.note)).toBeVisible();
  });

  it('sin ventas todavía también dice el porcentaje vigente', async () => {
    const api = fakeApi({ royaltyNow: () => Promise.resolve(ok({ pct: 10 })) });
    render(<SalesScreen api={api} />);
    expect(await screen.findByText(royaltyTaxesText.instructor.royaltyNow(10))).toBeVisible();
    expect(screen.getByText(text.sales.monthsEmpty)).toBeVisible();
    expect(screen.getByText(royaltyTaxesText.instructor.note)).toBeVisible();
    expect(screen.getByText(royaltyTaxesText.instructor.withholding)).toBeVisible();
  });

  it('en Pagos dice lo pendiente, cada mes cerrado con sus ajustes y cada pago, también una anulación', async () => {
    const api = fakeApi({
      myPayouts: () =>
        Promise.resolve(
          ok({
            closedThrough: '2027-03-01',
            owedMxn: 1163.79,
            paidMxn: 300,
            pendingMxn: 863.79,
            months: [
              { month: '2027-03-01', owedMxn: 0.01, adjustmentsMxn: -387.92, paidMxn: 0 },
              { month: '2027-02-01', owedMxn: 1163.78, adjustmentsMxn: 0, paidMxn: 300 },
            ],
            payouts: [
              {
                month: '2027-02-01',
                amountMxn: -100,
                paidOn: '2027-03-06',
                reference: 'SPEI 0001',
                voids: true,
              },
              {
                month: '2027-02-01',
                amountMxn: 400,
                paidOn: '2027-03-05',
                reference: 'SPEI 0001',
                voids: false,
              },
            ],
          }),
        ),
    });
    render(<SalesScreen api={api} />);
    const copy = royaltyTaxesText.payouts;
    await userEvent.setup().click(await screen.findByRole('tab', { name: text.sales.tabPayouts }));
    expect(screen.getByRole('heading', { name: copy.title })).toBeVisible();
    expect(screen.getByText(copy.pending('$863.79'))).toBeVisible();
    expect(screen.getByText(copy.totals('$1,163.79', '$300.00'))).toBeVisible();
    const months = screen.getByRole('table', { name: copy.monthsLabel });
    const march = within(months).getByRole('row', { name: /marzo de 2027/ });
    expect(
      within(march)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['$0.01', '-$387.92', '$0.00']);
    expect(screen.getByText(copy.adjustmentsNote)).toBeVisible();
    const payouts = screen.getByRole('table', { name: copy.payoutsLabel });
    expect(within(payouts).getAllByRole('row')).toHaveLength(3);
    expect(within(payouts).getByText(copy.voids)).toBeVisible();
    expect(within(payouts).getByText('-$100.00')).toBeVisible();
    expect(within(payouts).getAllByText(text.sales.reference('SPEI 0001'))).toHaveLength(2);
    // Al instructor no le llega la ruta del comprobante ni el motivo de una anulación
    expect(document.body.textContent).not.toContain('comprobantes');
  });

  it('sin meses cerrados o sin el libro en el servidor, Pagos no sale', async () => {
    render(<SalesScreen api={fakeApi()} />);
    await screen.findByText(text.sales.monthsEmpty);
    expect(screen.queryByRole('tab', { name: text.sales.tabPayouts })).toBeNull();
    cleanup();
    const api = fakeApi({
      myPayouts: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    render(<SalesScreen api={api} />);
    await screen.findByText(text.sales.monthsEmpty);
    await waitFor(() => {
      expect(api.myPayouts).toHaveBeenCalled();
    });
    expect(screen.queryByRole('tab', { name: text.sales.tabPayouts })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('al reintentar Pagos la pestaña se queda, y sin libro regresa a Por mes', async () => {
    const empty = {
      closedThrough: null,
      owedMxn: 0,
      paidMxn: 0,
      pendingMxn: 0,
      months: [],
      payouts: [],
    };
    let answer: () => void = () => undefined;
    const myPayouts = vi
      .fn<InstructorApi['myPayouts']>()
      .mockResolvedValueOnce(fail('network'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = () => {
              resolve(ok(empty));
            };
          }),
      );
    const user = userEvent.setup();
    render(<SalesScreen api={fakeApi({ myPayouts })} />);
    await user.click(await screen.findByRole('tab', { name: text.sales.tabPayouts }));
    await user.click(screen.getByRole('button', { name: text.retry }));
    const payouts = screen.getByRole('tab', { name: text.sales.tabPayouts });
    expect(payouts).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent(royaltyTaxesText.payouts.title);
    act(() => {
      answer();
    });
    await waitFor(() => {
      expect(screen.queryByRole('tab', { name: text.sales.tabPayouts })).toBeNull();
    });
    expect(screen.getByRole('tab', { name: text.sales.tabMonths })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent(text.sales.monthsEmpty);
  });

  it('la pestaña abierta va en la dirección', async () => {
    const router = createMemoryRouter(
      [{ path: '/instructor/ventas', element: <SalesScreen api={fakeApi()} /> }],
      { initialEntries: ['/instructor/ventas?tab=compras'] },
    );
    const user = userEvent.setup();
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('tab', { name: text.sales.tabPurchases })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByRole('tab', { name: text.sales.tabMonths }));
    expect(router.state.location.search).toBe('');
    await user.click(screen.getByRole('tab', { name: text.sales.tabPurchases }));
    expect(router.state.location.search).toBe('?tab=compras');
  });

  it('la tendencia de lo que le toca deja fuera el mes con IVA pendiente', async () => {
    const month = (patch: { month: string; ivaPct: number | null; balanceMxn: number }) => ({
      orders: 1,
      grossMxn: 1160,
      ivaMxn: 160,
      netOfIvaMxn: 1000,
      refundedMxn: 0,
      commissionMxn: 0,
      royaltyBaseMxn: 1000,
      royaltyMxn: 100,
      ivaSince: null,
      royaltyPcts: [10],
      ...patch,
    });
    const api = fakeApi({
      earningsByMonth: () =>
        Promise.resolve(
          ok([
            month({ month: '2027-04-01', ivaPct: 16, balanceMxn: 900 }),
            month({ month: '2027-03-01', ivaPct: null, balanceMxn: 1060 }),
            month({ month: '2027-01-01', ivaPct: 16, balanceMxn: 450 }),
          ]),
        ),
    });
    render(<SalesScreen api={api} />);
    const chart = await screen.findByRole('table', { name: text.sales.chartTitle });
    // Febrero no tuvo ventas y marzo está pendiente. Los dos quedan como hueco
    expect(
      within(chart)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.lastElementChild?.textContent),
    ).toEqual(['$450.00', uiText.chart.noValue, uiText.chart.noValue, '$900.00']);
    expect(screen.getByRole('img', { name: text.sales.chartTitle })).toBeInTheDocument();
  });

  it('si falla por otra cosa no cae a la tabla vieja, muestra la falla', async () => {
    const api = fakeApi({ earningsByMonth: () => Promise.resolve(fail('network')) });
    render(<SalesScreen api={api} />);
    expect(await screen.findByText(text.failed.network)).toBeVisible();
    expect(api.salesByMonth).not.toHaveBeenCalled();
  });
});

describe('Resultados de mis cuestionarios', () => {
  const quiz = (overrides: Record<string, unknown> = {}) => ({
    id: Q1,
    title: 'Quiz de epitelio',
    status: 'published',
    scope: 'lesson',
    questionCount: 3,
    subjectId: S1,
    subjectTitle: 'Histología',
    blockTitle: 'Epitelio',
    lessonTitle: 'Clase uno',
    attempts: 7,
    students: 4,
    lateAttempts: 1,
    calibrating: false,
    average: 58.3,
    ...overrides,
  });
  const question = (position: number, prompt: string, correctPct: number | null, open = false) => ({
    id: `00000000-0000-4000-8000-00000000000${String(position)}`,
    position,
    kind: open ? 'fill_blank' : 'single',
    prompt,
    open,
    graded: open ? 0 : 6,
    correct: correctPct === null ? 0 : Math.round((correctPct * 6) / 100),
    unanswered: position === 2 ? 1 : 0,
    correctPct,
  });
  const subjects = [S1, S2].map((id, index) => ({
    id,
    slug: `curso-${String(index)}`,
    title: index === 0 ? 'Histología' : 'Embriología',
    description: '',
    status: 'published',
    blockCount: 1,
    lessonCount: 1,
  }));

  it('lista cada cuestionario con intentos, alumnos distintos y promedio, sin nombrar a nadie', async () => {
    const api = fakeApi({
      listQuizResults: () => Promise.resolve(ok({ minAttempts: 5, quizzes: [quiz()] })),
    });
    render(<QuizResultsScreen api={api} />);
    const list = await screen.findByRole('list', { name: text.results.listLabel });
    const item = within(within(list).getByRole('listitem'));
    expect(item.getByText('Quiz de epitelio')).toBeVisible();
    expect(item.getByText(/Clase Clase uno, unidad Epitelio/)).toBeVisible();
    expect(item.getByText(text.results.average(58.3))).toHaveTextContent('58.3 de 100');
    expect(
      item.getByText(
        [text.results.attempts(7), text.results.students(4), text.results.late(1)].join(' · '),
      ),
    ).toBeVisible();
    expect(item.queryByText(text.results.calibrating)).toBeNull();
    expect(document.body.textContent).not.toContain('@');
    expect(api.listQuizResults).toHaveBeenCalledWith(null);
  });

  it('con pocos intentos dice calibrando, cuántos lleva, y no ofrece promedio ni preguntas', async () => {
    const api = fakeApi({
      listQuizResults: () =>
        Promise.resolve(
          ok({
            minAttempts: 5,
            quizzes: [
              quiz({ calibrating: true, average: null, attempts: 3, students: 2, lateAttempts: 1 }),
              quiz({
                id: Q2,
                title: 'Quiz sin intentos',
                calibrating: true,
                average: null,
                attempts: 0,
                students: 0,
                lateAttempts: 0,
              }),
            ],
          }),
        ),
    });
    render(<QuizResultsScreen api={api} />);
    expect(await screen.findAllByText(text.results.calibrating)).toHaveLength(2);
    // Lleva 2 dentro de tiempo de los 5 que pide el servidor
    expect(screen.getByText(text.results.calibratingHint(2, 5))).toBeVisible();
    expect(screen.getByText(text.results.noAttempts)).toBeVisible();
    expect(screen.queryByText(text.results.averageLabel)).toBeNull();
    expect(screen.queryByRole('button', { name: /Ver las preguntas/ })).toBeNull();
    expect(api.getQuizResult).not.toHaveBeenCalled();
  });

  it('abre las preguntas de la más fallada a la menos, con su porcentaje de acierto', async () => {
    const api = fakeApi({
      listQuizResults: () => Promise.resolve(ok({ minAttempts: 5, quizzes: [quiz()] })),
      getQuizResult: () =>
        Promise.resolve(
          ok({
            minAttempts: 5,
            attempts: 6,
            calibrating: false,
            questions: [
              question(1, 'La fácil', 83.3),
              question(2, 'La difícil', 33.3),
              question(3, 'La abierta', null, true),
              question(4, 'La nueva', null),
            ],
          }),
        ),
    });
    const user = userEvent.setup();
    render(<QuizResultsScreen api={api} />);
    await user.click(
      await screen.findByRole('button', { name: text.results.openFor('Quiz de epitelio') }),
    );
    expect(api.getQuizResult).toHaveBeenCalledWith(Q1);
    const table = await screen.findByRole('table', {
      name: text.results.detailLabel('Quiz de epitelio'),
    });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      'Pregunta 2 La difícil',
      'Pregunta 1 La fácil',
      'Pregunta 4 La nueva',
      'Pregunta 3 La abierta',
    ]);
    expect(within(rows[0] as HTMLElement).getByText('33.3 %')).toBeVisible();
    expect(
      within(rows[0] as HTMLElement).getByText(
        `${text.results.correctOf(2, 6)} · ${text.results.unanswered(1)}`,
      ),
    ).toBeVisible();
    expect(
      within(rows[2] as HTMLElement).getByText(text.results.questionCalibrating),
    ).toBeVisible();
    expect(within(rows[3] as HTMLElement).getByText(text.results.questionOpen)).toBeVisible();
    // Cerrar lo quita de la vista
    await user.click(screen.getByRole('button', { name: text.results.close }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('filtra por curso', async () => {
    const api = fakeApi({
      listSubjects: () => Promise.resolve(ok(subjects)),
      listQuizResults: () => Promise.resolve(ok({ minAttempts: 5, quizzes: [quiz()] })),
    });
    const user = userEvent.setup();
    render(<QuizResultsScreen api={api} />);
    await user.selectOptions(
      await screen.findByLabelText(text.results.subjectFilter),
      'Embriología',
    );
    await waitFor(() => {
      expect(api.listQuizResults).toHaveBeenLastCalledWith(S2);
    });
  });

  it('sin cuestionarios publicados lo dice', async () => {
    render(<QuizResultsScreen api={fakeApi()} />);
    expect(await screen.findByText(text.results.empty)).toBeVisible();
  });

  it('si el servidor todavía no trae los resultados, lo dice claro y sin botón de reintento', async () => {
    const api = fakeApi({
      listQuizResults: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    render(<QuizResultsScreen api={api} />);
    expect(await screen.findByText(text.results.updateNeeded)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: text.retry })).toBeNull();
  });

  it('otra falla sí ofrece reintentar', async () => {
    const api = fakeApi({ listQuizResults: () => Promise.resolve(fail('network')) });
    render(<QuizResultsScreen api={api} />);
    expect(await screen.findByText(text.failed.network)).toBeVisible();
    expect(screen.getByRole('button', { name: text.retry })).toBeVisible();
  });
});
