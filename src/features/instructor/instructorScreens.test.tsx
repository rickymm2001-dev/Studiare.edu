// @vitest-environment jsdom
// Panel del instructor (D1). Los paneles y la página de un curso con una API falsa: la lista de cursos, el contenido de
// un curso, alumnos, ventas y página de citas. Lo de adentro de una clase se prueba en LessonEditor.test.tsx y abrirla
// desde la dirección en lessonHash.test.tsx
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { BookingScreen } from './BookingScreen';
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

/** A dónde llegó la navegación */
function Here() {
  const { pathname, hash } = useLocation();
  return <output data-testid="aqui">{`${pathname}${hash}`}</output>;
}

const here = () => screen.getByTestId('aqui').textContent;

/** Abre un apartado plegado por su título, como lo hace quien usa la página */
async function unfold(user: UserEvent, title: string, inside: HTMLElement = document.body) {
  await user.click(await within(inside).findByText(title));
}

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
    const row = within(within(list).getByRole('listitem'));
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

describe('SubjectEditorScreen', () => {
  const PATH = `${panelsNav.paths.instructor}/materias/:subjectId`;
  const open = (api: InstructorApi) =>
    render(
      <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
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
  /** El renglón que abre una clase. Su nombre junta el título con lo que trae adentro */
  const lessonRow = (title: string) =>
    screen.findByRole('button', { name: new RegExp(`^${title}`) });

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
    const button = await screen.findByRole('button', { name: text.submitFor('Corazón') });
    expect(button).toHaveTextContent(text.submit);
    await user.click(button);
    expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    expect(await screen.findByText(text.submitted)).toBeVisible();
    expect(await screen.findByText(text.statuses.pending)).toBeVisible();
    // Ya no hay nada que enviar, y el foco pasa al renglón de la clase
    expect(screen.queryByRole('button', { name: text.submitFor('Corazón') })).toBeNull();
    expect(screen.queryByRole('button', { name: text.publishFor('Corazón') })).toBeNull();
    expect(await lessonRow('Corazón')).toHaveFocus();
  });

  it('envía el curso a aprobación, y el botón dice que es el curso', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', { name: text.submitFor('Anatomía') });
    expect(button).toHaveTextContent(text.submitNoun(text.subject.noun));
    await user.click(button);
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('subject', S1, 'published');
    });
  });

  it('lo que ya se aprobó se esconde y se vuelve a publicar sin enviarlo otra vez', async () => {
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('hidden'))) });
    const user = userEvent.setup();
    open(api);
    expect(screen.queryByRole('button', { name: text.submitFor('Corazón') })).toBeNull();
    await user.click(await screen.findByRole('button', { name: text.publishFor('Corazón') }));
    expect(await screen.findByText(text.published)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.hideFor('Pulmón') }));
    expect(await screen.findByText(text.hidden)).toBeVisible();
  });

  it('el admin publica directo, también lo que espera aprobación', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('pending'))) });
    const user = userEvent.setup();
    open(api);
    const button = await screen.findByRole('button', { name: text.publishFor('Anatomía') });
    expect(button).toHaveTextContent(`${text.publish} ${text.subject.noun}`);
    await user.click(screen.getByRole('button', { name: text.publishFor('Corazón') }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
    expect(await screen.findByText(text.published)).toBeVisible();
  });

  it('una clase que espera aprobación se puede borrar, y la pregunta lo dice', async () => {
    const api = withTree({ getSubject: () => Promise.resolve(ok(treeWith('pending'))) });
    const user = userEvent.setup();
    open(api);
    await user.click(await lessonRow('Corazón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.deleteFor('Corazón') }));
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
    await user.click(await screen.findByRole('button', { name: text.submitFor('Corazón') }));
    expect(await screen.findByText(text.hints.needs_content as string)).toBeVisible();
  });

  it('borra una clase en borrador desde adentro y solo después de confirmar', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    // En el renglón no hay borrar, vive con los datos de la clase
    const row = await lessonRow('Corazón');
    expect(screen.queryByRole('button', { name: text.deleteFor('Corazón') })).toBeNull();
    await user.click(row);
    await unfold(user, text.lesson.dataTitle);
    const remove = screen.getByRole('button', { name: text.deleteFor('Corazón') });
    expect(remove).toHaveTextContent(`${text.delete} ${text.lesson.noun}`);
    await user.click(remove);
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: text.deleteConfirm }),
    );
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    });
    expect(await screen.findByText(text.deleted)).toBeVisible();
    // Sus archivos salen del cubo y la dirección ya no apunta a una clase que no existe
    expect(api.sweepLessonFiles).toHaveBeenCalled();
    expect(here()).toBe(text.subjectPath(S1));
  });

  it('si la base no deja borrar, lo dice en la confirmación', async () => {
    const api = withTree({ deleteItem: () => Promise.resolve(fail('invalid', 'has_access')) });
    const user = userEvent.setup();
    open(api);
    await user.click(await lessonRow('Corazón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.deleteFor('Corazón') }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: text.deleteConfirm }));
    expect(await within(dialog).findByText(text.hints.has_access as string)).toBeVisible();
  });

  it('lo publicado ofrece esconder y, adentro, eliminar la clase en lugar de borrar', async () => {
    const user = userEvent.setup();
    open(withTree());
    expect(await screen.findByRole('button', { name: text.hideFor('Pulmón') })).toBeVisible();
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    expect(screen.getByLabelText(text.lesson.titleLabel)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.deleteFor('Pulmón') })).toBeNull();
    expect(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') })).toBeVisible();
  });

  it('eliminar una clase publicada pregunta al servidor, dice qué se pierde y qué se conserva', async () => {
    const api = withTree({
      lessonDeleteCheck: () => Promise.resolve(ok({ mode: 'archive', students: 2, blocked: null })),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') }));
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
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') }));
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
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') }));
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
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') }));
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
    await user.click(await lessonRow('Pulmón'));
    await unfold(user, text.lesson.dataTitle);
    await user.click(screen.getByRole('button', { name: text.lesson.removeFor('Pulmón') }));
    expect(await screen.findByText(text.hints.server_update_needed as string)).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('baja una clase y manda el orden nuevo', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.moveDown('Corazón') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1]);
    });
    expect(await screen.findByText(text.moved)).toBeVisible();
  });

  it('sube una unidad y manda el orden nuevo', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: text.moveUp('Abdomen') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('block', S1, [B2, B1]);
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
    await user.type(field, 'Pelvis');
    await user.click(screen.getByRole('button', { name: text.subject.newBlockButton }));
    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalledWith(S1, 'Pelvis', '');
    });
    expect(await screen.findByText(text.subject.blockAdded)).toBeVisible();
    expect(field).toHaveValue('');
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
  });

  it('cambia el nombre de una unidad sin tocar su descripción', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const edit = await screen.findByRole('button', { name: text.subject.blockEdit('Tórax') });
    expect(edit).toHaveAttribute('aria-expanded', 'false');
    await user.click(edit);
    expect(edit).toHaveAttribute('aria-expanded', 'true');
    const field = screen.getByLabelText(text.subject.blockTitle);
    await user.clear(field);
    await user.type(field, 'Tórax y mediastino{Enter}');
    await waitFor(() => {
      expect(api.updateBlock).toHaveBeenCalledWith(B1, 'Tórax y mediastino', 'Corazón y pulmones');
    });
    expect(await screen.findByText(text.saved)).toBeVisible();
  });

  it('guarda el nombre y la descripción del curso, que van plegados', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    const field = await screen.findByLabelText(text.subject.titleLabel);
    expect(field).not.toBeVisible();
    await unfold(user, text.subject.dataTitle);
    expect(field).toBeVisible();
    await user.clear(field);
    await user.type(field, 'Anatomía humana');
    await user.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => {
      expect(api.updateSubject).toHaveBeenCalledWith(S1, 'Anatomía humana', 'Todo el cuerpo');
    });
  });

  it('borrar el curso regresa a la lista de cursos', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await unfold(user, text.subject.dataTitle);
    await user.click(screen.getByRole('button', { name: text.deleteFor('Anatomía') }));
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
    await screen.findByText(text.subject.quizzesTitle);
    expect(api.listQuizzes).not.toHaveBeenCalled();
    await unfold(user, text.subject.quizzesTitle);
    await waitFor(() => {
      expect(api.listQuizzes).toHaveBeenCalledWith('subject', S1);
    });
    const label = text.subject.blockQuizzesFor('Tórax');
    const button = screen.getByRole('button', { name: label });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: label })).toBeVisible();
    await waitFor(() => {
      expect(api.listQuizzes).toHaveBeenCalledWith('block', B1);
    });
    // Cerrado se esconde, sin volver a pedirse al abrir
    await user.click(button);
    expect(screen.queryByRole('group', { name: label })).toBeNull();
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
    expect(await screen.findByText('$500.00')).toBeVisible();
    expect(screen.getByText('$1,500.00')).toBeVisible();
    expect(screen.getByText(text.sales.earningsUpdateNeeded)).toBeVisible();
    expect(screen.queryByText(text.sales.colBalance)).toBeNull();
    expect(screen.getAllByText(text.sales.note)).toHaveLength(1);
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
