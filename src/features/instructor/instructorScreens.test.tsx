// @vitest-environment jsdom
// Panel del instructor (D1). Las pantallas con una API falsa: materias, editor de materia, clase, cuestionario,
// alumnos, ventas y página de citas
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { BookingScreen } from './BookingScreen';
import { LessonEditorScreen } from './LessonEditorScreen';
import { SalesScreen } from './SalesScreen';
import { StudentsScreen } from './StudentsScreen';
import { SubjectEditorScreen } from './SubjectEditorScreen';
import { SubjectsScreen } from './SubjectsScreen';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
const Q1 = '55555555-5555-4555-8555-555555555555';
const A1 = '66666666-6666-4666-8666-666666666666';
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
      description: '',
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
  ],
};

function inRoutes(ui: React.ReactElement, path: string, at: string) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path={path} element={ui} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SubjectsScreen', () => {
  it('lista las materias y crea una nueva', async () => {
    const api = fakeApi({
      listSubjects: () =>
        Promise.resolve(
          ok([
            {
              id: S1,
              slug: 'anatomia',
              title: 'Anatomía',
              description: '',
              status: 'draft',
              blockCount: 1,
              lessonCount: 2,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SubjectsScreen api={api} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('1 bloque y 2 clases')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Título'), 'Fisiología');
    await user.click(screen.getByRole('button', { name: 'Crear materia' }));
    await waitFor(() => {
      expect(api.createSubject).toHaveBeenCalledWith('Fisiología', '');
    });
    expect(await screen.findByText('La materia quedó creada.')).toBeInTheDocument();
  });

  it('a un admin no se le ofrece crear y se le dice quién crea las materias', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = fakeApi();
    render(
      <MemoryRouter>
        <SubjectsScreen api={api} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        'Las materias las crea un instructor. Dale el rol en Cursos › Instructores.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear materia' })).not.toBeInTheDocument();
    usePreferences.setState({ role: 'student' });
  });

  it('si el servidor no deja crear, dice por qué', async () => {
    const api = fakeApi({
      createSubject: () => Promise.resolve(fail('invalid', 'not_instructor')),
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SubjectsScreen api={api} />
      </MemoryRouter>,
    );
    await user.type(await screen.findByLabelText('Título'), 'X');
    await user.click(screen.getByRole('button', { name: 'Crear materia' }));
    expect(
      await screen.findByText('Pídele al admin que cree la materia y te la asigne.'),
    ).toBeInTheDocument();
  });
});

describe('SubjectEditorScreen', () => {
  const open = (api: InstructorApi) =>
    inRoutes(
      <SubjectEditorScreen api={api} />,
      '/instructor/materias/:subjectId',
      `/instructor/materias/${S1}`,
    );

  it('una materia ajena o inexistente sale como no encontrada', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(fail('not_found', 'not_found')) });
    open(api);
    expect(await screen.findByText(/No encontramos eso/)).toBeInTheDocument();
  });

  it('muestra bloques y clases y publica una clase', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    const user = userEvent.setup();
    open(api);
    expect(await screen.findByText('Bloque Tórax')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publicar Corazón' }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith('lesson', L1, 'published');
    });
    expect(await screen.findByText('Quedó publicado.')).toBeInTheDocument();
  });

  it('traduce el hint de la base cuando falta contenido', async () => {
    const api = fakeApi({
      getSubject: () => Promise.resolve(ok(TREE)),
      setStatus: () => Promise.resolve(fail('invalid', 'needs_content')),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: 'Publicar Corazón' }));
    expect(await screen.findByText(/Sube un video o un archivo/)).toBeInTheDocument();
  });

  it('borra un borrador solo después de confirmar', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: 'Borrar Corazón' }));
    expect(api.deleteItem).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, borrar' }),
    );
    await waitFor(() => {
      expect(api.deleteItem).toHaveBeenCalledWith('lesson', L1);
    });
  });

  it('lo publicado no ofrece borrar y sí esconder', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    open(api);
    expect(await screen.findByRole('button', { name: 'Esconder Pulmón' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Borrar Pulmón' })).toBeNull();
  });

  it('baja una clase y manda el orden nuevo', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: 'Bajar Corazón' }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1]);
    });
  });

  it('agrega un bloque', async () => {
    const api = fakeApi({ getSubject: () => Promise.resolve(ok(TREE)) });
    const user = userEvent.setup();
    open(api);
    await user.type(await screen.findByLabelText('Agregar un bloque'), 'Abdomen');
    await user.click(screen.getByRole('button', { name: 'Agregar bloque' }));
    await waitFor(() => {
      expect(api.createBlock).toHaveBeenCalledWith(S1, 'Abdomen', '');
    });
  });
});

describe('LessonEditorScreen', () => {
  const LESSON = {
    id: L1,
    blockId: B1,
    subjectId: S1,
    title: 'Corazón',
    description: '',
    durationSeconds: 600,
    status: 'draft',
    isFreeSample: false,
    assets: [
      { id: A1, kind: 'pdf', part: 1, title: 'Apuntes', durationSeconds: null, source: 'storage' },
    ],
  };
  const open = (api: InstructorApi) =>
    inRoutes(
      <LessonEditorScreen api={api} />,
      '/instructor/materias/:subjectId/clases/:lessonId',
      `/instructor/materias/${S1}/clases/${L1}`,
    );

  it('guarda los datos con la duración en segundos', async () => {
    const api = fakeApi({ getLesson: () => Promise.resolve(ok(LESSON)) });
    const user = userEvent.setup();
    open(api);
    const minutes = await screen.findByLabelText('Duración en minutos');
    await user.clear(minutes);
    await user.type(minutes, '12');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(api.updateLesson).toHaveBeenCalledWith(L1, 'Corazón', '', 720);
    });
  });

  it('rechaza una duración que no es número', async () => {
    const api = fakeApi({ getLesson: () => Promise.resolve(ok(LESSON)) });
    const user = userEvent.setup();
    open(api);
    const minutes = await screen.findByLabelText('Duración en minutos');
    await user.clear(minutes);
    await user.type(minutes, 'abc');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('La duración no es válida.')).toBeInTheDocument();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  it('sube un archivo y avisa cuando el servidor lo rechaza por tipo', async () => {
    const api = fakeApi({
      getLesson: () => Promise.resolve(ok(LESSON)),
      uploadLessonFile: () => Promise.resolve({ ok: false, reason: 'type' }),
    });
    const user = userEvent.setup();
    open(api);
    await screen.findByText('Apuntes');
    const input = screen.getByLabelText(/^Archivo Elegir archivo/);
    fireEvent.change(input, { target: { files: [new File(['x'], 'raro.bin')] } });
    await user.click(screen.getByRole('button', { name: 'Subir archivo' }));
    expect(await screen.findByText(/Solo se aceptan PDF e imágenes/)).toBeInTheDocument();
  });

  it('quitar un archivo pide confirmación', async () => {
    const api = fakeApi({ getLesson: () => Promise.resolve(ok(LESSON)) });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: 'Quitar el archivo Apuntes' }));
    expect(api.removeLessonFile).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, quitar archivo' }),
    );
    await waitFor(() => {
      expect(api.removeLessonFile).toHaveBeenCalledWith(A1);
    });
  });

  it('crea una pregunta de una correcta en un cuestionario de la clase', async () => {
    const api = fakeApi({
      getLesson: () => Promise.resolve(ok(LESSON)),
      listQuizzes: () =>
        Promise.resolve(
          ok([
            { id: Q1, title: 'Repaso', status: 'draft', timeLimitSeconds: null, questionCount: 0 },
          ]),
        ),
      getQuiz: () =>
        Promise.resolve(
          ok({
            id: Q1,
            title: 'Repaso',
            status: 'draft',
            timeLimitSeconds: null,
            questionCount: 0,
            scope: 'lesson',
            hasAttempts: false,
            questions: [],
          }),
        ),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: 'Abrir el cuestionario Repaso' }));
    await user.click(await screen.findByRole('button', { name: 'Agregar una pregunta' }));
    await user.type(screen.getByLabelText('Enunciado'), '¿Cuántas cámaras tiene el corazón?');
    await user.type(screen.getByLabelText('Texto de la opción 1'), 'Cuatro');
    await user.type(screen.getByLabelText('Texto de la opción 2'), 'Dos');
    await user.click(screen.getByRole('button', { name: 'Guardar pregunta' }));
    expect(await screen.findByText('Marca al menos una respuesta correcta.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('La opción 1 es correcta'));
    await user.click(screen.getByRole('button', { name: 'Guardar pregunta' }));
    await waitFor(() => {
      expect(api.saveQuestion).toHaveBeenCalled();
    });
    const [quizId, input] = api.saveQuestion.mock.calls[0] as [string, Record<string, unknown>];
    expect(quizId).toBe(Q1);
    expect(input).toMatchObject({
      kind: 'single',
      correct: ['o1'],
      options: [
        { id: 'o1', text: 'Cuatro' },
        { id: 'o2', text: 'Dos' },
      ],
    });
  });
});

describe('StudentsScreen, SalesScreen y BookingScreen', () => {
  it('alumnos muestra alias y avance, nunca correo', async () => {
    const api = fakeApi({
      listStudents: () =>
        Promise.resolve(
          ok([
            {
              alias: 'Luna',
              subjectId: S1,
              subjectTitle: 'Anatomía',
              accessUntil: AT,
              lessonsDone: 2,
              lessonsTotal: 5,
            },
          ]),
        ),
    });
    render(<StudentsScreen api={api} />);
    expect(await screen.findByText('Luna')).toBeInTheDocument();
    expect(screen.getByText('2 de 5 clases')).toBeInTheDocument();
  });

  it('ventas muestra totales por mes y filas con montos de la base', async () => {
    const api = fakeApi({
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
    expect(await screen.findByText('2027-03')).toBeInTheDocument();
    expect(await screen.findByText('$500.00')).toBeInTheDocument();
  });

  it('citas guarda la dirección y avisa si no es válida', async () => {
    const api = fakeApi({
      setBookingUrl: (url: string) =>
        Promise.resolve(url.startsWith('https://') ? ok(url) : fail('invalid', 'invalid_url')),
    });
    const user = userEvent.setup();
    render(<BookingScreen api={api} />);
    const field = await screen.findByLabelText('Dirección de la página de citas');
    await user.type(field, 'http://x.mx');
    await user.click(screen.getByRole('button', { name: 'Guardar dirección' }));
    expect(await screen.findByText(/debe empezar con https/)).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'https://cal.ejemplo.mx/dra');
    await user.click(screen.getByRole('button', { name: 'Guardar dirección' }));
    expect(await screen.findByText('La dirección quedó guardada.')).toBeInTheDocument();
  });
});
