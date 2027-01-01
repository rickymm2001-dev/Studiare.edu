// @vitest-environment jsdom
// Panel del instructor (D1). Los paneles y la página de un curso con una API falsa: la lista de cursos, el contenido de
// un curso, alumnos, ventas y página de citas. Lo de adentro de una clase se prueba en lesson/LessonEditorScreen.test.tsx
// y lesson/LessonMedia.test.tsx, y abrirla desde la dirección en lessonHash.test.tsx
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import { SERVER_UPDATE_NEEDED } from '@/data/instructor/instructorApi';
import type { InstructorApi } from '@/data/instructor/api';
import { coursePath } from '@/features/store/paths';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { BookingScreen } from './BookingScreen';
import { chooseFrom } from './course/chooseFrom';
import { openCourseForm } from './courseList';
import { courseOriginOf, fromAdmin, fromInstructor } from './courseOrigin';
import { CoursesListPanel } from './CoursesListPanel';
import { SalesScreen } from './SalesScreen';
import { StudentsScreen } from './StudentsScreen';
import { SubjectEditorScreen } from './SubjectEditorScreen';

vi.setConfig({ testTimeout: 30_000 });

const text = panelsLaneText.instructor;

beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const B2 = '77777777-7777-4777-8777-777777777777';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
/** El id que devuelve la API falsa al crear algo */
const CREATED = '00000000-0000-4000-8000-000000000001';
const AT = '2027-03-10T12:00:00.000Z';

const TREE = {
  id: S1,
  title: 'Anatomía',
  description: 'Todo el cuerpo',
  status: 'draft',
  blocks: [
    {
      id: B1,
      title: 'Tórax',
      description: 'Corazón y pulmones',
      status: 'draft',
      lessons: [
        {
          id: L1,
          title: 'Corazón',
          status: 'draft',
          durationSeconds: 600,
          assetCount: 1,
          quizCount: 0,
        },
        {
          id: L2,
          title: 'Pulmón',
          status: 'published',
          durationSeconds: null,
          assetCount: 0,
          quizCount: 1,
        },
      ],
    },
    { id: B2, title: 'Abdomen', description: '', status: 'published', lessons: [] },
  ],
};

/** A dónde llegó la navegación, y de qué panel dice que viene */
function Here() {
  const location = useLocation();
  const { pathname, search, hash } = location;
  const state: unknown = location.state;
  return (
    <output data-testid="aqui" data-from={courseOriginOf(state) ?? ''}>
      {`${pathname}${search}${hash}`}
    </output>
  );
}

const here = () => screen.getByTestId('aqui').textContent;
const cameFrom = () => screen.getByTestId('aqui').dataset.from;

describe('CoursesListPanel', () => {
  const COURSE = {
    id: S1,
    slug: 'anatomia',
    title: 'Anatomía',
    description: '',
    status: 'published',
    blockCount: 1,
    lessonCount: 2,
  };
  const open = (api: InstructorApi) =>
    render(
      <MemoryRouter initialEntries={[panelsNav.paths.instructor]}>
        <Routes>
          <Route path={panelsNav.paths.instructor} element={<CoursesListPanel api={api} />} />
          <Route path="*" element={null} />
        </Routes>
        <Here />
      </MemoryRouter>,
    );

  it('lista los cursos con lo que tienen y cada uno abre su página', async () => {
    open(fakeApi({ listSubjects: () => Promise.resolve(ok([COURSE])) }));
    const list = await screen.findByRole('list', { name: text.subjects.listLabel });
    const row = within(within(list).getAllByRole('listitem')[0] as HTMLElement);
    expect(row.getByText(text.subjects.counts(1, 2))).toBeVisible();
    // Un curso concuerda en masculino
    expect(row.getByText(text.statusesMasculine.published)).toBeVisible();
    expect(row.getByRole('link', { name: 'Anatomía' })).toHaveAttribute(
      'href',
      text.subjectPath(S1),
    );
  });

  it('con cursos ya hechos el formulario espera detrás de su botón', async () => {
    const user = userEvent.setup();
    open(fakeApi({ listSubjects: () => Promise.resolve(ok([COURSE])) }));
    const button = await screen.findByRole('button', { name: text.subjects.newButton });
    expect(screen.queryByLabelText(text.subjects.createTitle)).toBeNull();
    await user.click(button);
    expect(screen.getByLabelText(text.subjects.createTitle)).toHaveFocus();
    expect(screen.queryByRole('button', { name: text.subjects.newButton })).toBeNull();
  });

  it('crear un curso pide solo el nombre y lleva a su página', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    open(api);
    expect(await screen.findByText(text.subjects.empty)).toBeVisible();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    const create = screen.getByRole('button', { name: text.subjects.createButton });
    expect(create).toBeDisabled();
    await user.type(screen.getByLabelText(text.subjects.createTitle), '  Fisiología ');
    await user.click(create);
    await waitFor(() => {
      expect(here()).toBe(text.subjectPath(CREATED));
    });
    expect(api.createSubject).toHaveBeenCalledExactlyOnceWith('Fisiología', '');
  });

  it.each(['admin', 'owner'] as const)('un %s también crea cursos a su nombre', async (role) => {
    usePreferences.setState({ role });
    const api = fakeApi();
    const user = userEvent.setup();
    open(api);
    expect(await screen.findByText(text.subjects.empty)).toBeVisible();
    await user.type(screen.getByLabelText(text.subjects.createTitle), 'Fisiología');
    await user.click(screen.getByRole('button', { name: text.subjects.createButton }));
    await waitFor(() => {
      expect(here()).toBe(text.subjectPath(CREATED));
    });
    expect(api.createSubject).toHaveBeenCalledExactlyOnceWith('Fisiología', '');
    // Llega a su curso diciendo que viene de Mis cursos, para que Volver regrese aquí y no a su panel
    expect(cameFrom()).toBe('instructor');
  });

  it('abrir un curso de la lista dice que se viene de Mis cursos', async () => {
    usePreferences.setState({ role: 'admin' });
    const user = userEvent.setup();
    open(fakeApi({ listSubjects: () => Promise.resolve(ok([COURSE])) }));
    await user.click(await screen.findByRole('link', { name: 'Anatomía' }));
    expect(here()).toBe(text.subjectPath(S1));
    expect(cameFrom()).toBe('instructor');
  });

  it('si el servidor no deja crear, dice por qué, se queda en la lista y conserva el nombre', async () => {
    const api = fakeApi({
      createSubject: () => Promise.resolve(fail('invalid', 'not_instructor')),
    });
    const user = userEvent.setup();
    open(api);
    await user.type(await screen.findByLabelText(text.subjects.createTitle), 'X');
    await user.click(screen.getByRole('button', { name: text.subjects.createButton }));
    expect(await screen.findByText(text.hints.not_instructor as string)).toBeVisible();
    expect(here()).toBe(panelsNav.paths.instructor);
    expect(screen.getByLabelText(text.subjects.createTitle)).toHaveValue('X');
  });

  it('al volver a abrir el panel lee otra vez la lista sin perder el nombre a medias', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const at = (visit: number) => (
      <MemoryRouter>
        <CardNestingContext value={{ title: 'Mis cursos', visit }}>
          <CoursesListPanel api={api} />
        </CardNestingContext>
      </MemoryRouter>
    );
    const { rerender } = render(at(1));
    await user.type(await screen.findByLabelText(text.subjects.createTitle), 'Fisio');
    expect(api.listSubjects).toHaveBeenCalledTimes(1);
    rerender(at(2));
    await waitFor(() => {
      expect(api.listSubjects).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByLabelText(text.subjects.createTitle)).toHaveValue('Fisio');
  });
});

describe('CoursesListPanel, las tarjetas', () => {
  const course = (id: string, title: string, status: string) => ({
    id,
    slug: `${id}-slug`,
    title,
    description: '',
    status,
    blockCount: 1,
    lessonCount: 2,
  });
  const COURSES = [
    course('a', 'Anatomía', 'published'),
    course('b', 'Biología', 'draft'),
    course('c', 'Fisiología', 'hidden'),
  ];
  const lesson = (status: string, assetCount: number) => ({ id: 'l', status, assetCount });
  const copy = text.subjects;
  const open = (
    overrides: Parameters<typeof fakeApi>[0] = {},
    props: Partial<ComponentProps<typeof CoursesListPanel>> = {},
    state?: unknown,
  ) => {
    const api = fakeApi({
      listSubjects: vi.fn(() => Promise.resolve(ok(COURSES))),
      getSubject: vi.fn((id: string) =>
        Promise.resolve(
          id === 'a'
            ? ok({ blocks: [{ lessons: [lesson('published', 1), lesson('draft', 0)] }] })
            : ok({ blocks: [] }),
        ),
      ),
      listAllStudents: vi.fn(() =>
        Promise.resolve(
          ok({ rows: [{ subjectId: 'a', subjectTitle: 'Anatomía' }], truncated: false }),
        ),
      ),
      ...overrides,
    });
    render(
      <MemoryRouter initialEntries={[{ pathname: panelsNav.paths.instructor, state }]}>
        <CoursesListPanel
          api={api}
          deletionEnabled={false}
          loadCatalog={() => Promise.resolve({ ok: false, reason: 'failed' })}
          {...props}
        />
        <Arrived />
      </MemoryRouter>,
    );
    return api;
  };
  /** Con qué llega la navegación a la página siguiente */
  function Arrived() {
    return <output data-testid="llega">{JSON.stringify(useLocation().state)}</output>;
  }
  const cards = async () =>
    within(await screen.findByRole('list', { name: copy.listLabel }))
      .getAllByRole('listitem')
      .filter((item) => within(item).queryAllByRole('link').length > 0);
  const filter = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

  it('cada una dice lo publicado, sus accesos y lo que falta, con un solo botón lleno', async () => {
    open();
    const fill = await screen.findByRole('link', { name: copy.addMaterialFor('Anatomía') });
    expect(fill).toHaveAttribute('href', text.subjectPath('a'));
    const [first] = await cards();
    const inside = within(first as HTMLElement);
    expect(inside.getByText(copy.publishedLessons(1))).toBeVisible();
    expect(inside.getByText(copy.unpublishedLessons(1))).toBeVisible();
    expect(inside.getByText(copy.noMaterial(1))).toBeVisible();
    expect(
      await inside.findByText(copy.countsWithAccess(copy.counts(1, 2), 1, false)),
    ).toBeVisible();
    // Biología tampoco tiene clases, pero el botón es solo del primero
    expect(screen.getByText(copy.noLessons)).toBeVisible();
    expect(screen.queryByRole('link', { name: copy.addLessonsFor('Biología') })).toBeNull();
    // Sin botón ni menú no queda un pie vacío
    const [, draft] = await cards();
    expect(draft?.querySelector('[data-actions]')).toBeNull();
    expect(first?.querySelector('[data-actions]')).not.toBeNull();
  });

  it('sus enlaces llevan la dirección del curso, para que su página pinte la portada desde el principio', async () => {
    const user = userEvent.setup();
    for (const name of ['Anatomía', copy.addMaterialFor('Anatomía')]) {
      open();
      await user.click(await screen.findByRole('link', { name }));
      expect(JSON.parse(screen.getByTestId('llega').textContent)).toEqual({
        from: 'instructor',
        slug: 'a-slug',
      });
      cleanup();
    }
  });

  it('al esconder un curso solo se vuelve a leer ese, sin pedir otra vez los accesos', async () => {
    const user = userEvent.setup();
    let status = 'published';
    const api = open({
      listSubjects: vi.fn(() =>
        Promise.resolve(ok(COURSES.map((one) => (one.id === 'a' ? { ...one, status } : one)))),
      ),
      setStatus: vi.fn(() => {
        status = 'hidden';
        return Promise.resolve(ok('hidden'));
      }),
    });
    await screen.findByRole('link', { name: copy.addMaterialFor('Anatomía') });
    await screen.findByText(copy.countsWithAccess(copy.counts(1, 2), 1, false));
    expect(api.getSubject).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole('button', { name: copy.menuFor('Anatomía') }));
    await user.click(await screen.findByRole('menuitem', { name: text.hide }));
    await user.click(await screen.findByRole('button', { name: text.hideConfirm }));
    await waitFor(() => {
      expect(api.getSubject).toHaveBeenCalledTimes(4);
    });
    expect(api.getSubject).toHaveBeenLastCalledWith('a');
    // Escondido ya no pide nada, y conserva su cuenta de accesos
    await waitFor(() => {
      expect(screen.queryByText(copy.noMaterial(1))).toBeNull();
    });
    expect(screen.getByText(copy.countsWithAccess(copy.counts(1, 2), 1, false))).toBeVisible();
    expect(api.listAllStudents).toHaveBeenCalledTimes(1);
  });

  it('filtra por estado con su cuenta y busca sin acentos, y sin resultados ofrece ver todos', async () => {
    const user = userEvent.setup();
    open();
    expect(await cards()).toHaveLength(3);
    expect(filter(copy.filters.all)).toHaveTextContent('3');
    expect(screen.queryByRole('button', { name: new RegExp(copy.filters.pending) })).toBeNull();
    await user.click(filter(copy.filters.draft));
    expect(await cards()).toHaveLength(1);
    await user.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'anatomia');
    expect(screen.getByText(copy.noResults)).toBeVisible();
    await user.click(screen.getByRole('button', { name: copy.clear }));
    expect(await cards()).toHaveLength(3);
    await user.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'fisiologia');
    expect(await cards()).toHaveLength(1);
  });

  it('esconder pregunta antes, y una falla se dice sin cerrar', async () => {
    const user = userEvent.setup();
    let answer: unknown = fail('network');
    const setStatus = vi.fn(() => Promise.resolve(answer));
    const api = open({ setStatus });
    await user.click(await screen.findByRole('button', { name: copy.menuFor('Anatomía') }));
    await user.click(await screen.findByRole('menuitem', { name: text.hide }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(text.hideConfirmBody('Anatomía'))).toBeVisible();
    expect(setStatus).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: text.hideConfirm }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(text.failed.network);
    answer = ok('hidden');
    await user.click(dialog.getByRole('button', { name: text.hideConfirm }));
    expect(await screen.findByText(text.hidden)).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(setStatus).toHaveBeenLastCalledWith('subject', 'a', 'hidden');
    await waitFor(() => {
      expect(api.listSubjects).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: copy.menuFor('Anatomía') })).toHaveFocus();
    });
  });

  it('uno escondido se vuelve a publicar, y un borrador no trae menú', async () => {
    const user = userEvent.setup();
    const api = open();
    await user.click(await screen.findByRole('button', { name: copy.menuFor('Fisiología') }));
    expect(screen.queryByRole('button', { name: copy.menuFor('Biología') })).toBeNull();
    await user.click(await screen.findByRole('menuitem', { name: copy.publishAgain }));
    await user.click(await screen.findByRole('button', { name: copy.publishConfirm }));
    expect(await screen.findByText(text.published)).toBeVisible();
    expect(api.setStatus).toHaveBeenCalledExactlyOnceWith('subject', 'c', 'published');
  });

  it('solicitar que se elimine pide el motivo y se puede cancelar, y al administrador no le sale', async () => {
    const user = userEvent.setup();
    const pending: { id: string; subjectId: string; reason: string; createdAt: string }[] = [];
    const mocks = {
      mine: vi.fn(() =>
        Promise.resolve({ ok: true, value: { pending: [...pending], removed: [], notices: [] } }),
      ),
      request: vi.fn((subjectId: string, reason: string) => {
        pending.push({ id: 'r1', subjectId, reason, createdAt: AT });
        return Promise.resolve({ ok: true, value: 'r1' });
      }),
      cancel: vi.fn(() => {
        pending.length = 0;
        return Promise.resolve({ ok: true, value: true });
      }),
    };
    const deletion = mocks as unknown as CourseDeletionApi;
    const { instructor, reasonLabel, hints } = courseDeletionText;
    open({}, { deletion, deletionEnabled: true });
    const menu = async () =>
      user.click(await screen.findByRole('button', { name: copy.menuFor('Anatomía') }));
    await menu();
    await user.click(await screen.findByRole('menuitem', { name: instructor.button }));
    await user.click(await screen.findByRole('button', { name: instructor.confirm }));
    expect(screen.getByText(hints.reason_required as string)).toBeVisible();
    expect(mocks.request).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: reasonLabel }), 'Se junta con otro');
    await user.click(screen.getByRole('button', { name: instructor.confirm }));
    expect(await screen.findByText(instructor.sent)).toBeVisible();
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('a', 'Se junta con otro');
    expect(await screen.findByText(instructor.badgePending)).toBeVisible();
    await menu();
    await user.click(await screen.findByRole('menuitem', { name: instructor.withdraw }));
    await user.click(await screen.findByRole('button', { name: instructor.withdraw }));
    expect(await screen.findByText(instructor.withdrawn)).toBeVisible();
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith('r1');

    cleanup();
    usePreferences.setState({ role: 'admin' });
    open({}, { deletion, deletionEnabled: true });
    await menu();
    expect(await screen.findByRole('menuitem', { name: text.hide })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: instructor.button })).toBeNull();
  });

  it('desde Resumen llega con el formulario abierto, y Cancelar lo cierra', async () => {
    const user = userEvent.setup();
    open({}, {}, openCourseForm);
    expect(await screen.findByLabelText(copy.createTitle)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: copy.createCancel }));
    expect(screen.queryByLabelText(copy.createTitle)).toBeNull();
    expect(screen.getByRole('button', { name: copy.newButton })).toBeVisible();
  });

  it('si no se leen sus clases ni sus accesos, la lista sale igual y lo dice', async () => {
    open({
      getSubject: () => Promise.resolve(fail('network')),
      listAllStudents: () => Promise.reject(new Error('sin red')),
    });
    expect(await cards()).toHaveLength(3);
    expect((await screen.findAllByText(copy.unread)).length).toBe(2);
    expect(screen.queryByText(copy.complete)).toBeNull();
  });
});

describe('SubjectEditorScreen', () => {
  const PATH = `${panelsNav.paths.instructor}/materias/:subjectId`;
  const open = (api: InstructorApi, state?: unknown) =>
    render(
      <MemoryRouter initialEntries={[{ pathname: text.subjectPath(S1), state }]}>
        <Routes>
          <Route path={PATH} element={<SubjectEditorScreen api={api} />} />
          <Route path="*" element={null} />
        </Routes>
        <Here />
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
            title: id === L1 ? 'Corazón' : 'Pulmón',
            description: '',
            durationSeconds: null,
            status: id === L1 ? 'draft' : 'published',
            isFreeSample: false,
            assets: [],
          }),
        ),
      ...overrides,
    });
  const courseMenu = text.subjects.menuFor('Anatomía');
  const unitMenu = (title: string) => text.subject.blockMenuFor(title);
  const lessonMenu = (title: string) => text.subject.lessonMenuFor(title);
  /** El renglón que abre una clase. Su nombre junta el título con lo que trae adentro */
  const lessonRow = async (title: string) =>
    within(await screen.findByRole('region', { name: text.subject.structureTitle })).findByRole(
      'link',
      { name: new RegExp(`^${title}`) },
    );

  it('un curso ajeno o inexistente sale como no encontrado', async () => {
    open(fakeApi({ getSubject: () => Promise.resolve(fail('not_found', 'not_found')) }));
    expect(await screen.findByText(text.failed.not_found)).toBeVisible();
    expect(screen.getByRole('button', { name: text.retry })).toBeVisible();
  });

  it('muestra el curso con sus unidades y sus clases, todo en una página', async () => {
    open(withTree());
    expect(await screen.findByRole('heading', { level: 1, name: 'Anatomía' })).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 2, name: text.subject.structureTitle }),
    ).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Tórax' })).toBeVisible();
    const lessons = screen.getByRole('list', { name: text.subject.lessonsLabel('Tórax') });
    expect(within(lessons).getByText(text.subject.lessonMeta(1, 0))).toBeVisible();
    expect(within(lessons).getByText(text.subject.lessonMeta(0, 1))).toBeVisible();
    // La unidad sin clases lo dice
    expect(screen.getByText(text.subject.lessonsEmpty)).toBeVisible();
  });

  it.each([
    ['instructor', text.subject.back, panelsNav.paths.instructorCourses],
    ['admin', text.subject.backToAdmin, panelsNav.paths.adminCourses],
    ['owner', text.subject.backToAdmin, panelsNav.paths.adminCourses],
  ] as const)('%s regresa a su propio panel', async (role, label, to) => {
    usePreferences.setState({ role });
    open(withTree());
    expect(await screen.findByRole('link', { name: label })).toHaveAttribute('href', to);
  });

  it.each([
    ['admin', fromInstructor, text.subject.back, panelsNav.paths.instructorCourses],
    ['owner', fromInstructor, text.subject.back, panelsNav.paths.instructorCourses],
    ['admin', fromAdmin, text.subject.backToAdmin, panelsNav.paths.adminCourses],
    // Desde la cola regresa a la misma parte de ella
    [
      'admin',
      { ...fromAdmin, search: '?tab=aprobar&renglon=lesson%3Al1' },
      text.subject.backToApprovals,
      `${panelsNav.paths.adminApprovals}&renglon=lesson%3Al1`,
    ],
    // Lo que no es una búsqueda no cuenta
    [
      'admin',
      { ...fromAdmin, search: '//otro.sitio' },
      text.subject.backToAdmin,
      panelsNav.paths.adminCourses,
    ],
    // Un instructor nunca regresa al panel de administración
    ['instructor', fromAdmin, text.subject.back, panelsNav.paths.instructorCourses],
    [
      'instructor',
      { ...fromAdmin, search: '?tab=aprobar' },
      text.subject.back,
      panelsNav.paths.instructorCourses,
    ],
  ] as const)(
    '%s que llegó desde %o regresa al panel de donde vino',
    async (role, state, label, to) => {
      usePreferences.setState({ role });
      open(withTree(), state);
      expect(await screen.findByRole('link', { name: label })).toHaveAttribute('href', to);
    },
  );

  it('el admin que llegó desde Mis cursos borra el curso y regresa a Mis cursos', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree();
    const user = userEvent.setup();
    open(api, fromInstructor);
    // El enlace de una clase lleva a su pantalla
    expect(await lessonRow('Corazón')).toHaveAttribute('href', text.lessonScreenPath(S1, L1));
    expect(screen.getByRole('link', { name: text.subject.back })).toHaveAttribute(
      'href',
      panelsNav.paths.instructorCourses,
    );
    await chooseFrom(user, courseMenu, `${text.delete} ${text.subject.noun}`);
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.deleteConfirm }),
    );
    await waitFor(() => {
      expect(here()).toBe(panelsNav.paths.instructorCourses);
    });
  });

  const sendOne = text.sendOne;
  /** El botón de arriba, que dice qué se envía y cómo se llama */
  const sendTop = (kind: 'subject' | 'block' | 'lesson', title: string) =>
    sendOne.named(sendOne[kind].send, title);

  /** El curso con el estado de Corazón que se pida */
  const treeWith = (status: string) => ({
    ...TREE,
    blocks: TREE.blocks.map((block) => ({
      ...block,
      lessons: block.lessons.map((lesson) => (lesson.id === L1 ? { ...lesson, status } : lesson)),
    })),
  });

  it('el instructor envía su clase a aprobación y se lo dice el aviso, la insignia y el foco', async () => {
    const getSubject = vi
      .fn()
      .mockResolvedValueOnce(ok(TREE))
      .mockResolvedValue(ok(treeWith('pending')));
    const api = withTree({ getSubject, setStatus: () => Promise.resolve(ok('pending')) });
    const user = userEvent.setup();
    open(api);
    // La opción dice que es la clase. En el renglón no hay otro botón que envíe
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
    expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    expect(await screen.findByText(text.statusSaid.lesson.pending)).toBeVisible();
    const list = screen.getByRole('list', { name: text.subject.lessonsLabel('Tórax') });
    expect(await within(list).findByText(text.statuses.pending)).toBeVisible();
    // El foco se queda en el menú desde donde se envió
    expect(screen.getByRole('button', { name: lessonMenu('Corazón') })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: lessonMenu('Corazón') }));
    expect(screen.queryByRole('menuitem', { name: sendOne.lesson.send })).toBeNull();
  });

  it('lo enviado a aprobación se puede retirar y vuelve a borrador', async () => {
    const getSubject = vi
      .fn()
      .mockResolvedValueOnce(ok(treeWith('pending')))
      .mockResolvedValue(ok(TREE));
    const api = withTree({ getSubject });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.withdraw);
    await waitFor(() => {
      expect(api.withdrawFromApproval).toHaveBeenCalledWith('lesson', L1);
    });
    expect(await screen.findByText(text.statusSaid.lesson.withdrawn)).toBeVisible();
    // Otra vez borrador, y se puede enviar
    await user.click(screen.getByRole('button', { name: lessonMenu('Corazón') }));
    expect(screen.getByRole('menuitem', { name: sendOne.lesson.send })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: text.withdraw })).toBeNull();
    expect(api.setStatus).not.toHaveBeenCalled();
  });

  it('una unidad y el curso pendientes también ofrecen retirarse', async () => {
    const pending = {
      ...TREE,
      status: 'pending',
      blocks: TREE.blocks.map((block) =>
        block.id === B1 ? { ...block, status: 'pending' } : block,
      ),
    };
    const api = withTree({ getSubject: () => Promise.resolve(ok(pending)) });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, unitMenu('Tórax'), text.withdraw);
    await waitFor(() => {
      expect(api.withdrawFromApproval).toHaveBeenCalledWith('block', B1);
    });
    // El servidor regresa también lo que la unidad tenía dentro en espera, y el aviso lo dice
    expect(await screen.findByText(text.statusSaid.block.withdrawn)).toBeVisible();
    await chooseFrom(user, courseMenu, text.withdrawNoun(text.subject.noun));
    await waitFor(() => {
      expect(api.withdrawFromApproval).toHaveBeenCalledWith('subject', S1);
    });
    expect(await screen.findByText(text.statusSaid.subject.withdrawn)).toBeVisible();
  });

  it('si el servidor todavía no deja retirar, lo dice claro y no cambia nada', async () => {
    const api = withTree({
      getSubject: () => Promise.resolve(ok(treeWith('pending'))),
      withdrawFromApproval: () => Promise.resolve(fail('unknown', SERVER_UPDATE_NEEDED)),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.withdraw);
    expect(await screen.findByText(text.withdrawUpdateNeeded)).toBeVisible();
    // No el texto de eliminar una clase, que es de otra función
    expect(screen.queryByText(text.hints.server_update_needed as string)).toBeNull();
    expect(api.getSubject).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: lessonMenu('Corazón') }));
    expect(screen.getByRole('menuitem', { name: text.withdraw })).toBeVisible();
  });

  it('si ya no estaba pendiente, retirar lo explica con el hint de la base', async () => {
    const api = withTree({
      getSubject: () => Promise.resolve(ok(treeWith('pending'))),
      withdrawFromApproval: () => Promise.resolve(fail('invalid', 'not_pending')),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.withdraw);
    expect(await screen.findByText(text.hints.not_pending as string)).toBeVisible();
  });

  it('el administrador no ve Retirar, porque publica directo', async () => {
    usePreferences.setState({ role: 'admin' });
    const user = userEvent.setup();
    open(withTree({ getSubject: () => Promise.resolve(ok(treeWith('pending'))) }));
    await user.click(await screen.findByRole('button', { name: lessonMenu('Corazón') }));
    expect(screen.getByRole('menuitem', { name: sendOne.lesson.publish })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: text.withdraw })).toBeNull();
  });

  describe('Enviar todo a aprobación', () => {
    const L3 = '99999999-9999-4999-8999-999999999999';
    /** Un curso en borrador con una unidad en borrador (una clase borrador, una pendiente) y otra publicada con un borrador */
    const DRAFTS = {
      ...TREE,
      blocks: [
        {
          ...TREE.blocks[0],
          lessons: [
            { ...TREE.blocks[0]?.lessons[0], status: 'draft' },
            { ...TREE.blocks[0]?.lessons[1], status: 'pending' },
          ],
        },
        {
          ...TREE.blocks[1],
          lessons: [
            {
              id: L3,
              title: 'Hígado',
              status: 'draft',
              durationSeconds: null,
              assetCount: 1,
              quizCount: 0,
            },
          ],
        },
      ],
    };
    const all = () => screen.findByRole('button', { name: text.submitAll.button });

    it('pregunta antes, diciendo cuánto se va a enviar, y cancelar no envía nada', async () => {
      const api = withTree({ getSubject: () => Promise.resolve(ok(DRAFTS)) });
      const user = userEvent.setup();
      open(api);
      await user.click(await all());
      const ask = within(screen.getByRole('alertdialog'));
      expect(ask.getByText(text.submitAll.title)).toBeVisible();
      // Dos clases, la unidad Tórax y el curso. Abdomen ya está publicada y Pulmón ya está pendiente
      expect(ask.getByText(text.submitAll.body(2, 1, true))).toBeVisible();
      await user.click(ask.getByRole('button', { name: text.cancel }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(api.setStatus).not.toHaveBeenCalled();
    });

    it('envía de abajo hacia arriba, se salta lo pendiente y lo publicado, y vuelve a leer el curso', async () => {
      const api = withTree({
        getSubject: () => Promise.resolve(ok(DRAFTS)),
        setStatus: () => Promise.resolve(ok('pending')),
      });
      const user = userEvent.setup();
      open(api);
      await user.click(await all());
      await user.click(screen.getByRole('button', { name: text.submitAll.confirm }));
      expect(await screen.findByText(text.submitAll.done(4))).toBeVisible();
      expect(api.setStatus.mock.calls).toEqual([
        ['lesson', L1, 'published'],
        ['block', B1, 'published'],
        ['lesson', L3, 'published'],
        ['subject', S1, 'published'],
      ]);
      expect(api.getSubject).toHaveBeenCalledTimes(2);
    });

    it('si una clase no se puede enviar, salta solo su unidad y el curso, sigue con lo demás y lo dice en un solo aviso', async () => {
      // Corazón, la primera clase de Tórax, se rechaza. Hígado, de la otra unidad, sí se envía
      const setStatus = vi
        .fn()
        .mockResolvedValueOnce(fail('invalid', 'needs_content'))
        .mockResolvedValue(ok('pending'));
      const api = withTree({ getSubject: () => Promise.resolve(ok(DRAFTS)), setStatus });
      const user = userEvent.setup();
      open(api);
      await user.click(await all());
      await user.click(screen.getByRole('button', { name: text.submitAll.confirm }));
      const partial = text.submitAll.partial(
        1,
        [{ what: text.submitAll.lesson('Corazón'), why: text.hints.needs_content as string }],
        [text.submitAll.unit('Tórax'), text.submitAll.course('Anatomía')],
      );
      expect(await screen.findByText(partial)).toBeVisible();
      // Un solo aviso, que nombra lo que no se envió y lo que se saltó por eso
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.getByRole('alert')).toHaveTextContent('Corazón');
      expect(screen.getByRole('alert')).toHaveTextContent('Tórax');
      // Ni la unidad Tórax ni el curso se intentan. La clase de la otra unidad sí
      expect(api.setStatus.mock.calls).toEqual([
        ['lesson', L1, 'published'],
        ['lesson', L3, 'published'],
      ]);
      expect(api.getSubject).toHaveBeenCalledTimes(2);
    });

    it('el aviso final cuenta lo enviado y junta cada rechazo con su motivo', () => {
      expect(text.submitAll.partial(0, [{ what: 'la clase A', why: 'Le falta video.' }], [])).toBe(
        'No se envió nada a aprobación. No se pudo enviar la clase A. Le falta video.',
      );
      expect(
        text.submitAll.partial(
          3,
          [
            { what: 'la clase A', why: 'Le falta video.' },
            { what: 'la clase B', why: 'Le falta nombre.' },
          ],
          ['la unidad Uno', 'la unidad Dos', 'el curso Anatomía'],
        ),
      ).toBe(
        'Se enviaron 3 elementos a aprobación. No se pudo enviar la clase A. Le falta video. No se pudo enviar la clase B. Le falta nombre. Por eso tampoco se enviaron la unidad Uno, la unidad Dos y el curso Anatomía.',
      );
      expect(text.submitAll.partial(1, [{ what: 'la unidad Uno', why: 'No.' }], ['el curso'])).toBe(
        'Se envió 1 elemento a aprobación. No se pudo enviar la unidad Uno. No. Por eso tampoco se envió el curso.',
      );
      // La pregunta de antes ya no promete detenerse
      expect(text.submitAll.body(2, 1, true)).not.toMatch(/se detiene/);
    });

    it('con un solo borrador el botón de arriba dice cuál es, y pregunta antes con su nombre', async () => {
      // El curso de siempre trae en borrador el curso, Tórax y Corazón. Aquí solo queda Corazón
      const one = {
        ...TREE,
        status: 'published',
        blocks: TREE.blocks.map((block) => ({ ...block, status: 'published' })),
      };
      const api = withTree({
        getSubject: () => Promise.resolve(ok(one)),
        setStatus: () => Promise.resolve(ok('pending')),
      });
      const user = userEvent.setup();
      open(api);
      await user.click(await screen.findByRole('button', { name: sendTop('lesson', 'Corazón') }));
      expect(screen.queryByRole('button', { name: text.submitAll.button })).toBeNull();
      const ask = within(screen.getByRole('alertdialog'));
      expect(ask.getByText(sendOne.onlyOne(text.submitAll.lesson('Corazón')))).toBeVisible();
      expect(api.setStatus).not.toHaveBeenCalled();
      await user.click(ask.getByRole('button', { name: sendOne.lesson.short }));
      expect(await screen.findByText(text.statusSaid.lesson.pending)).toBeVisible();
      expect(api.setStatus).toHaveBeenCalledExactlyOnceWith('lesson', L1, 'published');
    });

    it('si el servidor no acepta lo único que quedaba, el foco regresa al botón de arriba', async () => {
      const one = {
        ...TREE,
        status: 'published',
        blocks: TREE.blocks.map((block) => ({ ...block, status: 'published' })),
      };
      let answer: (value: unknown) => void = () => undefined;
      const api = withTree({
        getSubject: () => Promise.resolve(ok(one)),
        setStatus: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      });
      const user = userEvent.setup();
      open(api);
      const send = await screen.findByRole('button', { name: sendTop('lesson', 'Corazón') });
      await user.click(send);
      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: sendOne.lesson.short }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });
      // Mientras se envía no se apaga, así que la pregunta le regresa el foco, y otro toque no lo manda dos veces
      expect(send).toHaveFocus();
      expect(send).toHaveAttribute('aria-disabled', 'true');
      await user.click(send);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      act(() => {
        answer(fail('invalid', 'needs_content'));
      });
      expect(await screen.findByText(text.hints.needs_content as string)).toBeVisible();
      expect(send).toHaveFocus();
      expect(send).not.toHaveAttribute('aria-disabled');
      expect(api.setStatus).toHaveBeenCalledTimes(1);
    });

    it('avisa cuáles clases van sin un video listo ni archivos, y deja enviar', async () => {
      const bare = {
        ...DRAFTS,
        blocks: DRAFTS.blocks.map((block) => ({
          ...block,
          lessons: block.lessons.map((one) =>
            'id' in one && one.id === L3 ? { ...one, assetCount: 0 } : one,
          ),
        })),
      };
      const api = withTree({
        getSubject: () => Promise.resolve(ok(bare)),
        setStatus: () => Promise.resolve(ok('pending')),
      });
      const user = userEvent.setup();
      open(api);
      await user.click(await all());
      // Corazón sí lleva algo y no se nombra. Pulmón ya está pendiente y no se envía
      expect(screen.getByText(text.submitAll.bare(['Hígado']))).toBeVisible();
      await user.click(screen.getByRole('button', { name: text.submitAll.confirm }));
      await waitFor(() => {
        expect(api.setStatus).toHaveBeenCalledWith('lesson', L3, 'published');
      });
    });

    it('el administrador no lo ve', async () => {
      usePreferences.setState({ role: 'admin' });
      open(withTree({ getSubject: () => Promise.resolve(ok(DRAFTS)) }));
      await screen.findByRole('button', {
        name: sendOne.named(sendOne.subject.publish, 'Anatomía'),
      });
      expect(screen.queryByRole('button', { name: text.submitAll.button })).toBeNull();
    });
  });

  it('envía el curso a aprobación, y el botón dice que es el curso', async () => {
    // Con todo lo de adentro ya publicado solo falta el curso, y su botón queda a la vista
    const api = withTree({
      getSubject: () =>
        Promise.resolve(
          ok({
            ...treeWith('published'),
            blocks: treeWith('published').blocks.map((block) => ({
              ...block,
              status: 'published',
            })),
          }),
        ),
    });
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', { name: sendTop('subject', 'Anatomía') });
    expect(button).toHaveTextContent(sendOne.subject.send);
    // Su menú no lo repite
    await user.click(screen.getByRole('button', { name: courseMenu }));
    const items = within(await screen.findByRole('menu')).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([`${text.delete} ${text.subject.noun}`]);
    await user.keyboard('{Escape}');
    await user.click(button);
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('subject', S1, 'published');
    });
  });

  it('con más cosas en borrador el botón de arriba es Enviar todo, y el curso solo se envía desde su menú', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    expect(await screen.findByRole('button', { name: text.submitAll.button })).toBeVisible();
    // Un solo botón envía. Lo demás va en los menús, y cada opción dice qué es y qué no incluye
    expect(screen.getAllByRole('button', { name: /^(Enviar|Publicar)/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: unitMenu('Tórax') }));
    expect(
      await screen.findByRole('menuitem', { name: new RegExp(`^${sendOne.block.send}`) }),
    ).toHaveTextContent(sendOne.blockLeaves(1));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: courseMenu }));
    expect(
      await screen.findByRole('menuitem', { name: new RegExp(`^${sendOne.subjectOnly}`) }),
    ).toHaveTextContent(sendOne.subjectLeaves);
    await user.keyboard('{Escape}');
    await chooseFrom(user, courseMenu, new RegExp(`^${sendOne.subjectOnly}`));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('subject', S1, 'published');
    });
  });

  it('lo que ya se aprobó se esconde y se vuelve a publicar sin enviarlo otra vez', async () => {
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('hidden'))) });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.publish);
    expect(await screen.findByText(text.statusSaid.lesson.published)).toBeVisible();
    await chooseFrom(user, lessonMenu('Pulmón'), text.hide);
    // Esconder una clase publicada pregunta antes
    await user.click(screen.getByRole('button', { name: text.hideConfirm }));
    expect(await screen.findByText(text.statusSaid.lesson.hidden)).toBeVisible();
  });

  it('esconder una clase con video recuerda que también se puede cambiar', async () => {
    const withVideo = {
      ...TREE,
      blocks: TREE.blocks.map((block) => ({
        ...block,
        lessons: block.lessons.map((one) =>
          one.id === L2 ? { ...one, assetCount: 1, hasVideo: true, videoPending: false } : one,
        ),
      })),
    };
    const user = userEvent.setup();
    open(withTree({ getSubject: () => Promise.resolve(ok(withVideo)) }));
    await chooseFrom(user, lessonMenu('Pulmón'), text.hide);
    expect(screen.getByText(text.hideLessonInstead)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.cancel }));
    cleanup();
    // Sin video no hay nada que cambiar
    open(withTree());
    await chooseFrom(user, lessonMenu('Pulmón'), text.hide);
    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(screen.queryByText(text.hideLessonInstead)).toBeNull();
  });

  it('una clase sin video listo ni archivos avisa antes de enviarse, y de todos modos se puede', async () => {
    const bare = (extra: Record<string, unknown>) => ({
      ...TREE,
      blocks: TREE.blocks.map((block) => ({
        ...block,
        lessons: block.lessons.map((one) =>
          one.id === L1 ? { ...one, assetCount: 0, hasVideo: false, ...extra } : one,
        ),
      })),
    });
    const said = text.bareLesson;
    const api = withTree({
      getSubject: () => Promise.resolve(ok(bare({ videoPending: false }))),
      setStatus: () => Promise.resolve(fail('invalid', 'needs_content')),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(said.title(true))).toBeVisible();
    expect(ask.getByText(`${said.missing('Corazón')} ${said.rule(true)}`)).toBeVisible();
    expect(api.setStatus).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: said.confirm(true) }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
    // Si el servidor no la recibe, lo dice como siempre
    expect(await screen.findByText(text.hints.needs_content as string)).toBeVisible();
    cleanup();
    // Con su video procesándose dice eso, y no que le falta
    open(withTree({ getSubject: () => Promise.resolve(ok(bare({ videoPending: true }))) }));
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
    expect(screen.getByText(`${said.onWay('Corazón')} ${said.rule(true)}`)).toBeVisible();
  });

  it('el admin publica directo, también lo que espera aprobación', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('pending'))) });
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', {
      name: sendOne.named(sendOne.subject.publish, 'Anatomía'),
    });
    expect(button).toHaveTextContent(sendOne.subject.publish);
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.publish);
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
    expect(await screen.findByText(text.statusSaid.lesson.published)).toBeVisible();
  });

  it('una clase que espera aprobación se puede borrar, y la pregunta lo dice', async () => {
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('pending'))) });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.subject.lessonDelete);
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(text.deletePendingTitle)).toBeVisible();
    await user.click(ask.getByRole('button', { name: text.deleteConfirm }));
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    });
  });

  it('traduce el hint de la base cuando falta contenido', async () => {
    const api = withTree({
      setStatus: () => Promise.resolve(fail('invalid', 'needs_content')),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
    expect(await screen.findByText(text.hints.needs_content as string)).toBeVisible();
  });

  it('borra una clase en borrador solo después de confirmar, y sus archivos salen del cubo', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    // En el renglón no hay un botón de borrar. Está en su menú
    expect(await lessonRow('Corazón')).toBeVisible();
    expect(screen.queryByRole('button', { name: new RegExp(`^${text.delete}`) })).toBeNull();
    await chooseFrom(user, lessonMenu('Corazón'), text.subject.lessonDelete);
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.deleteConfirm }),
    );
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    });
    expect(await screen.findByText(text.deleted)).toBeVisible();
    expect(api.sweepLessonFiles).toHaveBeenCalled();
  });

  it('si la base no deja borrar, lo dice en la confirmación', async () => {
    const api = withTree({ deleteItem: () => Promise.resolve(fail('invalid', 'has_access')) });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.subject.lessonDelete);
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: text.deleteConfirm }));
    expect(await within(dialog).findByText(text.hints.has_access as string)).toBeVisible();
  });

  it('también se borra desde el menú de su renglón, sin abrirla, y el foco pasa a su unidad', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Corazón'), text.subject.lessonDelete);
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(text.deleteConfirmBody('Corazón'))).toBeVisible();
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: text.deleteConfirm }));
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    });
    expect(await screen.findByText(text.deleted)).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Tórax' })).toHaveFocus();
    });
    expect(api.getLesson).not.toHaveBeenCalled();
  });

  it('eliminar una publicada desde su menú le pregunta al servidor igual que desde adentro', async () => {
    const api = withTree({
      lessonDeleteCheck: () => Promise.resolve(ok({ mode: 'archive', students: 2, blocked: null })),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    await waitFor(() => {
      expect(dialog).toHaveTextContent(text.lesson.removeStudents(2));
    });
    expect(api.lessonDeleteCheck).toHaveBeenCalledWith(L2);
    expect(dialog).toHaveTextContent(text.lesson.removeKeeps);
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: text.lesson.removeConfirm }));
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L2);
    });
    expect(await screen.findByText(text.deleted)).toBeVisible();
  });

  it('desde el menú, una publicada con alumnos tampoco se elimina y se ofrece esconderla', async () => {
    const api = withTree({
      lessonDeleteCheck: () =>
        Promise.resolve(ok({ mode: 'archive', students: 3, blocked: 'has_students' })),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(await within(dialog).findByRole('button', { name: text.lesson.removeHide }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L2, 'hidden');
    });
    expect(api.deleteItem).not.toHaveBeenCalled();
  });

  it('lo publicado ofrece esconder y eliminar en lugar de borrar', async () => {
    const user = userEvent.setup();
    open(withTree());
    await user.click(await screen.findByRole('button', { name: lessonMenu('Pulmón') }));
    expect(screen.getByRole('menuitem', { name: text.hide })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: text.subject.lessonDelete })).toBeNull();
    expect(screen.getByRole('menuitem', { name: text.lesson.remove })).toBeVisible();
  });

  it('eliminar una clase publicada pregunta al servidor, dice qué se pierde y qué se conserva', async () => {
    const api = withTree({
      lessonDeleteCheck: () => Promise.resolve(ok({ mode: 'archive', students: 2, blocked: null })),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    expect(api.lessonDeleteCheck).toHaveBeenCalledWith(L2);
    expect(dialog).toHaveTextContent(text.lesson.removeStudents(2));
    expect(dialog).toHaveTextContent(text.lesson.removeKeeps);
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: text.lesson.removeConfirm }));
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L2);
    });
    expect(await screen.findByText(text.deleted)).toBeVisible();
  });

  it('la confirmación dice que los alumnos dejan de verla, que su historial queda y que no se deshace', async () => {
    // Sin alumnos con acceso vigente, que es como la ve un instructor. El aviso no depende del conteo
    const user = userEvent.setup();
    open(withTree());
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(text.lesson.removeBody('Pulmón'));
    expect(dialog).toHaveTextContent(text.lesson.removeKeeps);
    expect(dialog).toHaveTextContent('Los alumnos dejan de verla, también quienes ya la tenían');
    expect(dialog).toHaveTextContent(/historial de los alumnos queda guardado/);
    expect(dialog).toHaveTextContent(/intentos de cuestionario/);
    expect(dialog).toHaveTextContent(/su avance/);
    expect(dialog).toHaveTextContent('No se puede deshacer desde el panel');
    // Con cero alumnos no inventa un número
    expect(dialog).not.toHaveTextContent(text.lesson.removeStudents(1));
  });

  it('con alumnos con acceso el instructor no la elimina, se le explica y se le ofrece esconderla', async () => {
    const api = withTree({
      lessonDeleteCheck: () =>
        Promise.resolve(ok({ mode: 'archive', students: 3, blocked: 'has_students' })),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(text.hints.has_students as string);
    expect(dialog).toHaveTextContent(text.lesson.removeStudentsNow(3));
    expect(within(dialog).queryByRole('button', { name: text.lesson.removeConfirm })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: text.lesson.removeHide }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L2, 'hidden');
    });
    expect(api.deleteItem).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza al eliminar, el motivo sale en la confirmación', async () => {
    const api = withTree({
      deleteItem: () => Promise.resolve(fail('invalid', 'has_open_order')),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: text.lesson.removeConfirm }));
    expect(await within(dialog).findByText(text.hints.has_open_order as string)).toBeVisible();
  });

  it('si el servidor todavía no trae la función, lo dice en lugar de fallar en silencio', async () => {
    const api = withTree({
      lessonDeleteCheck: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, lessonMenu('Pulmón'), text.lesson.remove);
    expect(await screen.findByText(text.hints.server_update_needed as string)).toBeVisible();
    // La pregunta no deja eliminar mientras tanto
    expect(screen.queryByRole('button', { name: text.lesson.removeConfirm })).toBeNull();
  });

  /** Empieza a ordenar desde Organizar */
  const sort = (user: UserEvent) => chooseFrom(user, text.subject.organize, text.subject.sort);

  it('baja una clase y manda el orden nuevo, con el foco en la misma flecha o en la otra', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await sort(user);
    await user.click(await screen.findByRole('button', { name: text.moveDown('Corazón') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1]);
    });
    expect(await screen.findByText(text.subject.placed('Corazón', 2, 2))).toBeVisible();
    // Corazón ya quedó al final, así que el foco pasa a su flecha de regreso
    expect(screen.getByRole('button', { name: text.moveDown('Corazón') })).toBeDisabled();
    expect(screen.getByRole('button', { name: text.moveUp('Corazón') })).toHaveFocus();
  });

  it('sube una unidad y manda el orden nuevo', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await sort(user);
    await user.click(await screen.findByRole('button', { name: text.moveUp('Abdomen') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('block', S1, [B2, B1]);
    });
    // El foco se queda en la unidad que se movió, y no en las flechas de sus clases
    expect(screen.getByRole('button', { name: text.moveDown('Abdomen') })).toHaveFocus();
  });

  it('el asa también acomoda con las flechas del teclado', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await sort(user);
    const handle = screen.getByRole('button', { name: text.subject.handleFor('Corazón') });
    handle.focus();
    await user.keyboard('{ArrowUp}');
    expect(api.reorder).not.toHaveBeenCalled();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1]);
    });
  });

  it('si el orden no se guarda, la lista regresa como estaba y dice por qué', async () => {
    const api = withTree({ reorder: () => Promise.resolve(fail('network')) });
    const user = userEvent.setup();
    open(api);
    await sort(user);
    await user.click(await screen.findByRole('button', { name: text.moveDown('Corazón') }));
    expect(await screen.findByText(text.failed.network)).toBeVisible();
    const lessons = screen.getByRole('list', { name: text.subject.lessonsLabel('Tórax') });
    const rows = within(lessons).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Corazón');
    expect(rows[1]).toHaveTextContent('Pulmón');
  });

  it('al ordenar los renglones no se abren ni llevan menú, y Listo regresa todo', async () => {
    const user = userEvent.setup();
    open(withTree());
    await sort(user);
    const done = await screen.findByRole('button', { name: text.subject.sortDone });
    expect(done).toHaveFocus();
    expect(screen.queryByRole('button', { name: lessonMenu('Corazón') })).toBeNull();
    const units = within(screen.getByRole('region', { name: text.subject.structureTitle }));
    expect(units.queryByRole('button', { name: /^Corazón/ })).toBeNull();
    await user.click(done);
    expect(await lessonRow('Corazón')).toBeVisible();
    expect(screen.queryByRole('button', { name: text.moveDown('Corazón') })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.subject.organize })).toHaveFocus();
    });
  });

  it('agrega una unidad y deja el campo listo para la siguiente', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', { name: text.subject.newBlockButton });
    expect(screen.queryByLabelText(text.subject.newBlockTitle)).toBeNull();
    await user.click(button);
    const field = screen.getByLabelText(text.subject.newBlockTitle);
    expect(field).toHaveFocus();
    // El de arriba se quita mientras el formulario está abierto, así que nunca hay dos a la vez
    expect(screen.getAllByRole('button', { name: text.subject.newBlockButton })).toHaveLength(1);
    await user.type(field, 'Pelvis');
    await user.click(screen.getByRole('button', { name: text.subject.newBlockButton }));
    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalledWith(S1, 'Pelvis', '');
    });
    expect(await screen.findByText(text.subject.blockAdded)).toBeVisible();
    expect(field).toHaveValue('');
    // Se guardó con el botón, y el foco regresa al campo para la siguiente
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
  });

  it('cancelar la unidad nueva regresa el foco al botón que la abrió', async () => {
    const user = userEvent.setup();
    open(withTree());
    await user.click(await screen.findByRole('button', { name: text.subject.newBlockButton }));
    await user.click(
      within(screen.getByRole('form', { name: text.subject.newBlockForm })).getByRole('button', {
        name: text.cancel,
      }),
    );
    expect(screen.queryByRole('form', { name: text.subject.newBlockForm })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.subject.newBlockButton })).toHaveFocus();
    });
  });

  it.each([
    ['Ordenar', text.subject.sort, text.subject.sortDone],
    ['Mover varias clases', text.moveMany.button, text.moveMany.finish],
  ])(
    'lo escrito a medias sigue ahí después de entrar a %s y tocar Listo',
    async (_, item, done) => {
      const user = userEvent.setup();
      open(withTree());
      await user.click(await screen.findByRole('button', { name: text.subject.newBlockButton }));
      await user.type(screen.getByLabelText(text.subject.newBlockTitle), 'Pelvis');
      await user.type(screen.getByLabelText(text.subject.newBlockDescription), 'Huesos');
      await user.click(screen.getByRole('button', { name: text.subject.newLessonFor('Tórax') }));
      await user.type(screen.getByLabelText(text.subject.newLessonLabel('Tórax')), 'Pleura');
      await user.type(screen.getByLabelText(text.subject.newLessonLabel('Abdomen')), 'Hígado');

      await chooseFrom(user, text.subject.organize, item);
      // Mientras dura no estorban
      expect(screen.queryByRole('form', { name: text.subject.newBlockForm })).toBeNull();
      expect(screen.getByLabelText(text.subject.newLessonLabel('Tórax'))).not.toBeVisible();

      await user.click(await screen.findByRole('button', { name: done }));
      expect(screen.getByLabelText(text.subject.newBlockTitle)).toBeVisible();
      expect(screen.getByLabelText(text.subject.newBlockTitle)).toHaveValue('Pelvis');
      expect(screen.getByLabelText(text.subject.newBlockDescription)).toHaveValue('Huesos');
      expect(screen.getByLabelText(text.subject.newLessonLabel('Tórax'))).toHaveValue('Pleura');
      expect(screen.getByLabelText(text.subject.newLessonLabel('Abdomen'))).toHaveValue('Hígado');
    },
  );

  it('un aviso de falla se cierra con su botón y el foco regresa a donde estaba', async () => {
    const user = userEvent.setup();
    open(withTree({ setStatus: () => Promise.resolve(fail('network')) }));
    const row = await lessonRow('Corazón');
    await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed.network);
    row.focus();
    await user.click(screen.getByRole('button', { name: text.subject.closeNote }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(row).toHaveFocus();
  });

  it('entrar a ordenar o a mover varias quita el aviso de antes, que taparía la barra', async () => {
    const user = userEvent.setup();
    open(withTree({ setStatus: () => Promise.resolve(fail('network')) }));
    await lessonRow('Corazón');
    for (const item of [text.subject.sort, text.moveMany.button]) {
      await chooseFrom(user, lessonMenu('Corazón'), sendOne.lesson.send);
      expect(await screen.findByRole('alert')).toBeVisible();
      await chooseFrom(user, text.subject.organize, item);
      expect(screen.queryByRole('alert')).toBeNull();
      await user.click(screen.getByRole('button', { name: text.subject.sortDone }));
    }
  });

  it('una unidad sin clases ya pide la primera, con un campo que dice a cuál va', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const field = await screen.findByLabelText(text.subject.newLessonLabel('Abdomen'));
    await user.type(field, 'Hígado{Enter}');
    await waitFor(() => {
      expect(api.createLesson).toHaveBeenCalledWith(B2, 'Hígado', '', null);
    });
    expect(await screen.findByText(text.subject.lessonAdded)).toBeVisible();
  });

  it('una unidad con clases pide la siguiente detrás de su botón', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', { name: text.subject.newLessonFor('Tórax') });
    expect(screen.queryByLabelText(text.subject.newLessonLabel('Tórax'))).toBeNull();
    await user.click(button);
    const field = screen.getByLabelText(text.subject.newLessonLabel('Tórax'));
    expect(field).toHaveFocus();
    await user.type(field, 'Pleura{Enter}');
    await waitFor(() => {
      expect(api.createLesson).toHaveBeenCalledWith(B1, 'Pleura', '', null);
    });
    await waitFor(() => {
      expect(field).toHaveValue('');
    });
    expect(field).toHaveFocus();
  });

  it('una unidad nueva se puede crear con su descripción', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.subject.newBlockButton }));
    await user.type(screen.getByLabelText(text.subject.newBlockTitle), 'Pelvis');
    const details = screen.getByLabelText(text.subject.newBlockDescription);
    await user.type(details, '  Huesos y órganos de la pelvis  ');
    await user.click(screen.getByRole('button', { name: text.subject.newBlockButton }));
    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalledWith(S1, 'Pelvis', 'Huesos y órganos de la pelvis');
    });
    // Los dos campos quedan listos para la siguiente
    await waitFor(() => {
      expect(details).toHaveValue('');
    });
    expect(screen.getByLabelText(text.subject.newBlockTitle)).toHaveValue('');
  });

  it('la clase nueva sigue pidiendo solo el nombre', async () => {
    open(withTree());
    await screen.findByLabelText(text.subject.newLessonLabel('Abdomen'));
    expect(screen.queryByLabelText(text.subject.newBlockDescription)).toBeNull();
  });

  it('la descripción de una unidad se ve al editarla y se puede cambiar', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, unitMenu('Tórax'), text.edit);
    const details = screen.getByLabelText(text.subject.blockDescription);
    expect(details).toHaveValue('Corazón y pulmones');
    await user.clear(details);
    await user.type(details, 'Corazón, pulmones y mediastino');
    await user.click(
      within(details.closest('form') as HTMLElement).getByRole('button', { name: text.save }),
    );
    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalledWith(B1, 'Tórax', 'Corazón, pulmones y mediastino');
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
  });

  it('cancelar la edición de una unidad descarta la descripción a medias', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, unitMenu('Tórax'), text.edit);
    await user.type(screen.getByLabelText(text.subject.blockDescription), ' y algo más');
    const form = within(screen.getByRole('form', { name: text.subject.blockEdit('Tórax') }));
    await user.click(form.getByRole('button', { name: text.cancel }));
    expect(screen.queryByLabelText(text.subject.blockDescription)).toBeNull();
    // El formulario se fue con su botón, y el foco pasa al título de la unidad
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Tórax' })).toHaveFocus();
    });
    await chooseFrom(user, unitMenu('Tórax'), text.edit);
    expect(screen.getByLabelText(text.subject.blockDescription)).toHaveValue('Corazón y pulmones');
    expect(api.updateBlock).not.toHaveBeenCalled();
  });

  it('abrir los cuestionarios de la unidad con el nombre de una clase escrito no crea la clase', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    // Abdomen no tiene clases, así que su formulario de clase nueva ya está abierto con el botón adentro
    await user.type(await screen.findByLabelText(text.subject.newLessonLabel('Abdomen')), 'Hígado');
    await chooseFrom(user, unitMenu('Abdomen'), text.subject.blockQuizzes);
    expect(
      await screen.findByRole('group', { name: text.subject.blockQuizzesFor('Abdomen') }),
    ).toBeVisible();
    await waitFor(() => {
      expect(api.listQuizzes).toHaveBeenCalledWith('block', B2);
    });
    expect(api.createLesson).not.toHaveBeenCalled();
    // Lo escrito sigue ahí
    await user.click(screen.getByRole('button', { name: text.subject.closeQuizzes }));
    expect(screen.getByLabelText(text.subject.newLessonLabel('Abdomen'))).toHaveValue('Hígado');
  });

  it('cambia el nombre de una unidad sin tocar su descripción', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, unitMenu('Tórax'), text.edit);
    const field = screen.getByLabelText(text.subject.blockTitle);
    await user.clear(field);
    await user.type(field, 'Tórax y mediastino{Enter}');
    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalledWith(B1, 'Tórax y mediastino', 'Corazón y pulmones');
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
  });

  const tab = (name: RegExp) => screen.findByRole('tab', { name });

  it('guarda el nombre y la descripción del curso, que van en su pestaña', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await tab(/^Datos/));
    const field = screen.getByLabelText(text.subject.titleLabel);
    const save = screen.getByRole('button', { name: text.subject.data.save });
    // Sin cambios no hay nada que guardar. Se queda en la página para no perder el foco, y tocarlo no hace nada
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);
    expect(api.updateSubject).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, 'Anatomía humana');
    expect(save).not.toHaveAttribute('aria-disabled');
    await user.click(save);
    await waitFor(() => {
      expect(api.updateSubject).toHaveBeenCalledWith(S1, 'Anatomía humana', 'Todo el cuerpo');
    });
    // Con lo guardado avisa y el foco sigue en el botón
    expect(await screen.findByText(text.saved)).toBeVisible();
    expect(save).toHaveFocus();
  });

  it('mientras se escribe se ve cómo lo lee el alumno, y Descartar lo deja como estaba', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await tab(/^Datos/));
    const preview = within(screen.getByRole('region', { name: text.subject.data.preview }));
    expect(preview.getByText('Todo el cuerpo')).toBeVisible();
    const field = screen.getByLabelText(text.subject.titleLabel);
    await user.type(field, ' humana');
    expect(preview.getByText('Anatomía humana')).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.subject.data.discard }));
    // Descartar se va con los cambios, y el foco pasa a Guardar
    expect(screen.getByRole('button', { name: text.subject.data.save })).toHaveFocus();
    expect(field).toHaveValue('Anatomía');
    expect(api.updateSubject).not.toHaveBeenCalled();
  });

  it('la pestaña va en la dirección, sin perder de dónde se vino', async () => {
    const user = userEvent.setup();
    open(withTree(), fromInstructor);
    await user.click(await tab(/^Datos/));
    expect(here()).toBe(`${text.subjectPath(S1)}?vista=datos`);
    expect(cameFrom()).toBe('instructor');
    // El contenido se esconde y no se desmonta, para no perder lo que se estaba escribiendo
    expect(screen.queryByRole('heading', { level: 3, name: 'Tórax' })).toBeNull();
    await user.click(await tab(/^Contenido/));
    expect(here()).toBe(text.subjectPath(S1));
    expect(await lessonRow('Corazón')).toBeVisible();
  });

  it('en Datos y en Cuestionarios no salen Organizar ni Agregar unidad', async () => {
    const user = userEvent.setup();
    open(withTree());
    expect(await screen.findByRole('button', { name: text.subject.organize })).toBeVisible();
    await user.click(await tab(/^Datos/));
    expect(screen.queryByRole('button', { name: text.subject.organize })).toBeNull();
    expect(screen.queryByRole('button', { name: text.subject.newBlockButton })).toBeNull();
  });

  it('borrar el curso regresa a la lista de cursos', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(user, courseMenu, `${text.delete} ${text.subject.noun}`);
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.deleteConfirm }),
    );
    await waitFor(() => {
      expect(here()).toBe(panelsNav.paths.instructorCourses);
    });
    expect(api.deleteItem).toHaveBeenCalledWith('subject', S1);
  });

  it('los cuestionarios del curso y de una unidad se piden hasta que se abren', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await lessonRow('Corazón');
    expect(api.listQuizzes).not.toHaveBeenCalled();
    await user.click(await tab(/^Cuestionarios/));
    expect(screen.getByRole('heading', { name: text.subject.quizzesTitle })).toBeVisible();
    await waitFor(() => {
      expect(api.listQuizzes).toHaveBeenCalledWith('subject', S1);
    });
    await user.click(await tab(/^Contenido/));
    await chooseFrom(user, unitMenu('Tórax'), text.subject.blockQuizzes);
    const label = text.subject.blockQuizzesFor('Tórax');
    expect(await screen.findByRole('group', { name: label })).toBeVisible();
    await waitFor(() => {
      expect(api.listQuizzes).toHaveBeenCalledWith('block', B1);
    });
    await user.click(screen.getByRole('button', { name: text.subject.closeQuizzes }));
    expect(screen.queryByRole('group', { name: label })).toBeNull();
  });

  describe('lo que el servidor dice de cada clase', () => {
    /** El curso con los campos de video de cada clase */
    const withVideo = (
      corazon: Record<string, unknown>,
      pulmon: Record<string, unknown> = {},
      status = 'draft',
    ) => ({
      ...TREE,
      blocks: TREE.blocks.map((block) => ({
        ...block,
        lessons: block.lessons.map((lesson) =>
          lesson.id === L1 ? { ...lesson, status, ...corazon } : { ...lesson, ...pulmon },
        ),
      })),
    });
    const FULL = { hasVideo: true, videoPending: false, fileCount: 1 };
    const rows = async () => {
      const list = await screen.findByRole('list', { name: text.subject.lessonsLabel('Tórax') });
      return within(list)
        .getAllByRole('listitem')
        .map((row) => within(row));
    };

    it('avisa a cuál le falta video, también en el resumen, y desde ahí se llega a ella', async () => {
      const user = userEvent.setup();
      const tree = withVideo({ hasVideo: false, videoPending: false, fileCount: 1 }, FULL);
      open(withTree({ getSubject: () => Promise.resolve(ok(tree)) }));
      const [corazon, pulmon] = await rows();
      expect(corazon?.getByText(text.subject.missingVideo)).toBeVisible();
      expect(pulmon?.queryByText(text.subject.missingVideo)).toBeNull();
      const aside = within(
        screen.getByRole('complementary', { name: text.subject.progress.title }),
      );
      expect(aside.getByText(text.subject.progress.why.missing)).toBeVisible();
      await user.click(aside.getByRole('button', { name: /^Corazón/ }));
      await waitFor(() => {
        expect(corazon?.getByRole('link', { name: /^Corazón/ })).toHaveFocus();
      });
    });

    it('una vacía no trae un botón de enviar en su renglón, solo su menú', async () => {
      const tree = withVideo({
        hasVideo: false,
        videoPending: false,
        fileCount: 0,
        assetCount: 0,
      });
      open(withTree({ getSubject: () => Promise.resolve(ok(tree)) }));
      const [corazon] = await rows();
      expect(corazon?.queryByRole('button', { name: /^(Enviar|Publicar)/ })).toBeNull();
      expect(corazon?.getByRole('button', { name: lessonMenu('Corazón') })).toBeVisible();
    });

    it('un video que ya subió y todavía no está listo no cuenta como que falta', async () => {
      const tree = withVideo({ hasVideo: false, videoPending: true, fileCount: 0 }, FULL);
      open(withTree({ getSubject: () => Promise.resolve(ok(tree)) }));
      const [corazon] = await rows();
      expect(corazon?.getByText(text.subject.videoPending)).toBeVisible();
      expect(screen.queryByText(text.subject.missingVideo)).toBeNull();
    });

    it('si el servidor no manda esos campos no avisa nada, y dice lo que lleva con palabras', async () => {
      open(withTree());
      const [corazon, pulmon] = await rows();
      expect(corazon?.getByText(text.subject.lessonMeta(1, 0))).toBeVisible();
      expect(pulmon?.getByText(text.subject.lessonMeta(0, 1))).toBeVisible();
      expect(screen.queryByText(text.subject.missingVideo)).toBeNull();
      expect(screen.queryByText(text.subject.videoPending)).toBeNull();
      expect(screen.queryByText(text.subject.progress.why.missing)).toBeNull();
      expect(screen.queryByText(text.subject.progress.missing)).toBeNull();
    });

    it('la leyenda suma las clases del curso, y las que no tienen video van aparte', async () => {
      const bare = { hasVideo: false, videoPending: false, fileCount: 0 };
      open(withTree({ getSubject: () => Promise.resolve(ok(withVideo(bare, bare))) }));
      const aside = within(
        await screen.findByRole('complementary', { name: text.subject.progress.title }),
      );
      const counts = text.subject.progress.counts;
      const numberOf = (label: string) =>
        Number(/\d+$/.exec(aside.getByText(label).parentElement?.textContent ?? '')?.[0]);
      const legend = aside.getByText(counts.published).closest('ul') as HTMLElement;
      const total = within(legend)
        .getAllByRole('listitem')
        .reduce((sum, row) => sum + Number(/\d+$/.exec(row.textContent)?.[0]), 0);
      expect(total).toBe(2);
      expect(aside.getByText(text.subject.progress.lessons(2))).toBeVisible();
      expect(numberOf(text.subject.progress.missing)).toBe(2);
      expect(legend).not.toHaveTextContent(text.subject.progress.missing);
    });
  });

  describe('Ver como alumno', () => {
    const COURSE = {
      id: S1,
      slug: 'anatomia',
      title: 'Anatomía',
      description: '',
      status: 'published',
      blockCount: 2,
      lessonCount: 2,
    };
    it('abre la página del curso en la tienda cuando está publicado', async () => {
      open(
        withTree({
          getSubject: () => Promise.resolve(ok({ ...TREE, status: 'published' })),
          listSubjects: () => Promise.resolve(ok([COURSE])),
        }),
      );
      expect(await screen.findByRole('link', { name: text.subject.viewAsStudent })).toHaveAttribute(
        'href',
        coursePath('anatomia'),
      );
    });

    it('el administrador también la tiene en un curso ajeno si la lista de donde vino manda su dirección', async () => {
      usePreferences.setState({ role: 'admin' });
      const published = { getSubject: () => Promise.resolve(ok({ ...TREE, status: 'published' })) };
      // El curso no está entre los suyos
      open(withTree(published), { from: 'admin', slug: 'anatomia' });
      expect(await screen.findByRole('link', { name: text.subject.viewAsStudent })).toHaveAttribute(
        'href',
        coursePath('anatomia'),
      );
      cleanup();
      // Algo que no sirve para una dirección no se usa
      open(withTree(published), { from: 'admin', slug: '../otra' });
      await lessonRow('Corazón');
      expect(screen.queryByRole('link', { name: text.subject.viewAsStudent })).toBeNull();
    });

    it('en borrador no sale, porque todavía no hay página que ver', async () => {
      const api = withTree({ listSubjects: () => Promise.resolve(ok([COURSE])) });
      open(api);
      await lessonRow('Corazón');
      await waitFor(() => {
        expect(api.listSubjects).toHaveBeenCalled();
      });
      expect(screen.queryByRole('link', { name: text.subject.viewAsStudent })).toBeNull();
    });
  });
});

describe('StudentsScreen, SalesScreen y BookingScreen', () => {
  it('alumnos muestra alias y avance, nunca correo', async () => {
    const api = fakeApi({
      listAllStudents: () =>
        Promise.resolve(
          ok({
            rows: [
              {
                alias: 'Luna',
                subjectId: S1,
                subjectTitle: 'Anatomía',
                accessUntil: AT,
                lessonsDone: 2,
                lessonsTotal: 5,
              },
            ],
            truncated: false,
          }),
        ),
    });
    render(<StudentsScreen api={api} />);
    expect(await screen.findByText('Luna')).toBeVisible();
    expect(screen.getByText(text.students.progress(2, 5))).toBeVisible();
    expect(document.body.textContent).not.toContain('@');
  });

  it('ventas muestra totales por mes, con el mes en letra, y filas con montos de la base', async () => {
    const api = fakeApi({
      // El servidor todavía no trae lo que le toca al instructor. La tabla muestra lo cobrado, como antes
      earningsByMonth: () => Promise.resolve(fail('unknown', 'server_update_needed')),
      salesByMonth: () => Promise.resolve(ok([{ month: '2027-03', orders: 3, totalMxn: 1500 }])),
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
    render(<SalesScreen api={api} />);
    expect(await screen.findByRole('rowheader', { name: 'marzo de 2027' })).toBeVisible();
    expect(screen.getByText('$1,500.00')).toBeVisible();
    expect(screen.getByText(text.sales.earningsUpdateNeeded)).toBeVisible();
    expect(screen.queryByText(text.sales.colBalance)).toBeNull();
    expect(screen.getAllByText(text.sales.note)).toHaveLength(1);
    // Cada compra va en su pestaña
    await userEvent.setup().click(screen.getByRole('tab', { name: text.sales.tabPurchases }));
    expect(screen.getByText('$500.00')).toBeVisible();
  });

  it('citas guarda la dirección y avisa si no es válida', async () => {
    const api = fakeApi({
      setBookingUrl: (url: string) =>
        Promise.resolve(url.startsWith('https://') ? ok(url) : fail('invalid', 'invalid_url')),
    });
    const user = userEvent.setup();
    render(<BookingScreen api={api} />);
    const field = await screen.findByLabelText(text.booking.urlLabel);
    const save = screen.getByRole('button', { name: text.booking.saveButton });
    await user.type(field, 'http://x.mx');
    await user.click(save);
    expect(await screen.findByText(text.hints.invalid_url as string)).toBeVisible();
    await user.clear(field);
    await user.type(field, 'https://cal.ejemplo.mx/dra');
    await user.click(save);
    expect(await screen.findByText(text.booking.saved)).toBeVisible();
  });
});
