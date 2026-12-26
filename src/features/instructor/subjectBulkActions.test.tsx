// @vitest-environment jsdom
// Subir varias clases y mover varias clases desde la página del curso, con una API falsa. Los videos son archivos de
// relleno con los nombres reales de un curso grabado en Teams, y el curso es de prueba
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { sizeLabel, typesLabel } from '@/data/video/videoLimits';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { SubjectEditorScreen } from './SubjectEditorScreen';
import { resetVideoUploadAvailability } from './videoUploadAvailability';

vi.setConfig({ testTimeout: 30_000 });
// jsdom no lee videos. La duración sale del nombre: la clase 1 dura una hora y las demás no se pudieron leer
vi.mock('./videoFileDuration', () => ({
  readVideoDuration: (file: File) => Promise.resolve(file.name.startsWith('1.') ? 3600 : null),
}));

const text = panelsLaneText.instructor;
const bulk = text.bulkUpload;
const many = text.moveMany;

beforeEach(() => {
  usePreferences.setState({ role: 'instructor' });
});

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
  sessionStorage.clear();
  localStorage.clear();
  resetVideoUploadAvailability();
});

const S1 = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222222';
const B2 = '77777777-7777-4777-8777-777777777777';
const L1 = '33333333-3333-4333-8333-333333333333';
const L2 = '44444444-4444-4444-8444-444444444444';
const L3 = '55555555-5555-4555-8555-555555555555';
const L4 = '99999999-9999-4999-8999-999999999999';

const lesson = (id: string, title: string, status: string) => ({
  id,
  title,
  status,
  durationSeconds: null,
  assetCount: 0,
  quizCount: 0,
});

/** Un curso con cuatro clases en la primera unidad (dos en borrador, una publicada y una pendiente) y otra unidad vacía */
const TREE = {
  id: S1,
  title: 'Fisiología',
  description: '',
  status: 'published',
  blocks: [
    {
      id: B1,
      title: 'Celular',
      description: '',
      status: 'published',
      lessons: [
        lesson(L1, 'Membrana', 'draft'),
        lesson(L2, 'Potencial de acción', 'published'),
        lesson(L3, 'Sinapsis', 'pending'),
        lesson(L4, 'Músculo', 'draft'),
      ],
    },
    { id: B2, title: 'Renal', description: '', status: 'published', lessons: [] },
  ],
};

const PATH = `${panelsNav.paths.instructor}/materias/:subjectId`;
const open = (api: InstructorApi) =>
  render(
    <MemoryRouter initialEntries={[text.subjectPath(S1)]}>
      <Routes>
        <Route path={PATH} element={<SubjectEditorScreen api={api} />} />
        <Route path="*" element={<p>Otra página</p>} />
      </Routes>
    </MemoryRouter>,
  );
const LIMITS = { maxBytes: 1024 ** 3, extensions: ['mp4', 'mov'] };
const withTree = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    getSubject: () => Promise.resolve(ok(TREE)),
    lessonVideoLimits: () => Promise.resolve(LIMITS),
    ...overrides,
  });

/** Como los nombra Teams, en el desorden en que los entrega el explorador de archivos */
const TEAMS = [
  'Clase integradora 4 (gastro).mp4',
  '19. Endo_ Calcio y G.I_ Sistema nervioso y hormonas.mp4',
  '9. SNA.mp4',
  'Clase 1_clasificación bacteriana.mp4',
  '1. F. Celular_Distribución del agua corporal y equilibrio electrolítico.mp4',
];
const video = (name: string, size = 300 * 1024 ** 2) => {
  const file = new File(['x'], name, { type: 'video/mp4', lastModified: 1 });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

async function openBulk(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: bulk.buttonFor('Celular') }));
  const panel = within(screen.getByRole('region', { name: bulk.title }));
  // Los límites se leen al abrir. Mientras tanto no se puede empezar
  await waitFor(() => {
    expect(
      panel.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS)), {
        exact: false,
      }),
    ).toBeVisible();
  });
  return panel;
}
const choose = (files: File[]) => {
  fireEvent.change(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`), {
    target: { files },
  });
};
const titles = () =>
  screen
    .getAllByRole('textbox', { name: /^Nombre de la clase \d+$/ })
    .map((input) => (input as HTMLInputElement).value);

describe('Subir varias clases', () => {
  it('acomoda los videos por su número y propone el nombre de cada clase, que se puede corregir o quitar', async () => {
    const user = userEvent.setup();
    open(withTree());
    await openBulk(user);
    choose(TEAMS.map((name) => video(name)));
    expect(titles()).toEqual([
      'F. Celular Distribución del agua corporal y equilibrio electrolítico',
      'SNA',
      'Endo Calcio y G.I Sistema nervioso y hormonas',
      'Clase 1 clasificación bacteriana',
      'Clase integradora 4 (gastro)',
    ]);
    // Elegir otra vez los mismos no los repite
    choose([video(TEAMS[2] ?? '')]);
    expect(titles()).toHaveLength(5);

    const second = screen.getByRole('textbox', { name: bulk.rowLabel(2) });
    await user.clear(second);
    expect(screen.getByRole('button', { name: bulk.start(5) })).toBeDisabled();
    await user.type(second, 'Sistema nervioso autónomo');
    await user.click(screen.getByRole('button', { name: bulk.removeFor(TEAMS[0] ?? '') }));
    expect(titles()).toEqual([
      'F. Celular Distribución del agua corporal y equilibrio electrolítico',
      'Sistema nervioso autónomo',
      'Endo Calcio y G.I Sistema nervioso y hormonas',
      'Clase 1 clasificación bacteriana',
    ]);
    expect(screen.getByRole('button', { name: bulk.start(4) })).toBeEnabled();
  });

  it('crea cada clase antes de subir su video, en orden, y vuelve a leer el curso', async () => {
    let next = 0;
    const api = withTree({
      createLesson: () => {
        next += 1;
        return Promise.resolve(ok(`clase-${String(next)}`));
      },
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    const files = [video('2. Riñón.mp4'), video('1. Nefrona.mp4')];
    choose(files);
    await user.click(screen.getByRole('button', { name: bulk.start(2) }));
    expect(await screen.findByText(bulk.summary.done(2), { exact: false })).toBeVisible();
    expect(api.createLesson.mock.calls).toEqual([
      [B1, 'Nefrona', '', 3600],
      [B1, 'Riñón', '', null],
    ]);
    expect(api.uploadLessonVideo.mock.calls.map((call): unknown => call[0])).toEqual([
      expect.objectContaining({ lessonId: 'clase-1', part: 1, title: '', file: files[1] }),
      expect.objectContaining({ lessonId: 'clase-2', part: 1, title: '', file: files[0] }),
    ]);
    const [createFirst, createSecond] = api.createLesson.mock.invocationCallOrder;
    const [uploadFirst, uploadSecond] = api.uploadLessonVideo.mock.invocationCallOrder;
    expect(createFirst).toBeLessThan(uploadFirst ?? 0);
    expect(uploadFirst).toBeLessThan(createSecond ?? 0);
    expect(createSecond).toBeLessThan(uploadSecond ?? 0);
    // Se volvió a leer el curso después de crearlas, así aparecen en la unidad
    expect(api.getSubject.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(bulk.states.done)).toHaveLength(2);
  });

  it('marca el video que no se puede subir, lo salta y sube los demás', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([
      video('1. Riñón.mp4'),
      video('2. Nefrona.mp4', 2 * 1024 ** 3),
      video('3. Apuntes.pdf'),
    ]);
    expect(
      screen.getByText(
        bulk.rejected(
          text.lesson.videoTooLarge(sizeLabel(2 * 1024 ** 3), sizeLabel(LIMITS.maxBytes)),
        ),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(bulk.rejected(text.lesson.videoWrongType(typesLabel(LIMITS)))),
    ).toBeVisible();
    expect(screen.getByText(bulk.rejectedCount(2))).toBeVisible();
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(2) })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    expect(await screen.findByText(bulk.summary.done(1), { exact: false })).toBeVisible();
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.createLesson).toHaveBeenCalledWith(B1, 'Riñón', '', 3600);
  });

  it('si un video no sube, sigue con los demás y dice qué clase quedó sin video', async () => {
    let next = 0;
    const api = withTree({
      createLesson: () => {
        next += 1;
        return Promise.resolve(ok(next === 1 ? L1 : `clase-${String(next)}`));
      },
      uploadLessonVideo: (input: { lessonId: string }) =>
        Promise.resolve(
          input.lessonId === L1
            ? { ok: false, reason: 'failed', incomplete: true, videoId: 'V1' }
            : { ok: true },
        ),
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('1. Membrana.mp4'), video('2. Riñón.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(2) }));
    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent(bulk.summary.done(1));
    expect(note).toHaveTextContent(bulk.summary.withoutVideo(1));
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(2);
    expect(
      screen.getByText(
        `${bulk.states.uploadFailed(text.lesson.videoFailed.failed)} ${bulk.states.again}`,
      ),
    ).toBeVisible();
    // Abrir la clase que quedó sin video la abre en su renglón, para subirlo desde su editor
    await user.click(screen.getByRole('button', { name: bulk.openFor('Membrana') }));
    expect(screen.getByRole('button', { name: /^Membrana/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('Cancelar todo corta la subida en curso y ya no crea las que faltan', async () => {
    const reasons: unknown[] = [];
    let progress: ((sent: number, total: number) => void) | undefined;
    const api = withTree({
      uploadLessonVideo: (input: {
        signal?: AbortSignal;
        onProgress?: (sent: number, total: number) => void;
      }) =>
        new Promise((resolve) => {
          progress = input.onProgress;
          input.signal?.addEventListener('abort', () => {
            reasons.push(input.signal?.reason);
            resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
          });
        }),
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('1. Membrana.mp4'), video('2. Riñón.mp4'), video('3. Nefrona.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(3) }));
    expect(await screen.findByText(bulk.running(1, 3))).toBeVisible();
    await waitFor(() => {
      expect(progress).toBeDefined();
    });
    act(() => {
      progress?.(40, 100);
    });
    expect(screen.getByRole('progressbar', { name: bulk.states.uploading(40) })).toBeVisible();
    // A media subida la unidad no se puede borrar ni se esconde la lista
    expect(screen.getByRole('button', { name: bulk.buttonFor('Celular') })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: bulk.cancel }));
    expect(await screen.findByText(bulk.summary.cancelled, { exact: false })).toBeVisible();
    expect(reasons).toEqual(['keep-upload']);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(bulk.states.cancelled)).toHaveLength(2);
    expect(screen.getByRole('button', { name: bulk.buttonFor('Celular') })).toBeEnabled();
  });

  it('salir de la página a media subida la corta para seguirla después desde la clase', async () => {
    const reasons: unknown[] = [];
    const api = withTree({
      uploadLessonVideo: (input: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          input.signal?.addEventListener('abort', () => {
            reasons.push(input.signal?.reason);
            resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
          });
        }),
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('1. Membrana.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    });
    cleanup();
    await waitFor(() => {
      expect(reasons).toEqual(['keep-upload']);
    });
  });

  it('si la subida de videos no está disponible, lo explica en vez de dejar elegir', async () => {
    const api = withTree({
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('1. Membrana.mp4'), video('2. Riñón.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(2) }));
    expect(
      await screen.findByText(bulk.summary.stopped(text.lesson.videoFailed.not_configured), {
        exact: false,
      }),
    ).toBeVisible();
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(screen.getByText(bulk.states.skipped)).toBeVisible();
    await user.click(screen.getByRole('button', { name: bulk.again }));
    expect(screen.getByText(text.lesson.videoUnavailable)).toBeVisible();
    expect(screen.queryByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toBeNull();
  });
});

describe('Mover varias clases', () => {
  const group = () => within(screen.getByRole('form', { name: many.group('Celular') }));
  const pick = (title: string) => screen.getByRole('checkbox', { name: many.pick(title) });

  it('mueve las elegidas a otra unidad y dice cuáles no se movieron y por qué', async () => {
    const api = withTree({
      moveLesson: (lessonId: string) =>
        Promise.resolve(lessonId === L3 ? fail('invalid', 'published_move') : ok(true)),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    expect(group().getByText(many.count(0))).toBeVisible();
    expect(group().getByRole('button', { name: many.apply })).toBeDisabled();
    // La publicada no se puede elegir siendo instructor, y se explica por qué
    expect(pick('Potencial de acción')).toBeDisabled();
    expect(group().getByText(text.move.publishedNote)).toBeVisible();

    await user.click(pick('Membrana'));
    await user.click(pick('Sinapsis'));
    await user.click(pick('Músculo'));
    expect(group().getByText(many.count(3))).toBeVisible();
    expect(group().getByRole('combobox', { name: many.target })).toHaveValue(B2);
    await user.click(group().getByRole('button', { name: many.apply }));

    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent(
      many.partial(
        'Renal',
        ['Membrana', 'Músculo'],
        [{ title: 'Sinapsis', why: text.hints.published_move as string }],
      ),
    );
    expect(api.moveLesson.mock.calls).toEqual([
      [L1, B2],
      [L3, B2],
      [L4, B2],
    ]);
    // Se vuelve a leer el curso y se sale de elegir
    await waitFor(() => {
      expect(api.getSubject.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.queryByRole('form', { name: many.group('Celular') })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: many.pick('Membrana') })).toBeNull();
  });

  it('si todas pasan lo dice en un solo aviso', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(group().getByRole('button', { name: many.all }));
    expect(group().getByText(many.count(3))).toBeVisible();
    expect(group().getByRole('button', { name: many.none })).toBeVisible();
    await user.click(group().getByRole('button', { name: many.apply }));
    expect(
      await screen.findByText(many.done('Renal', ['Membrana', 'Sinapsis', 'Músculo'])),
    ).toBeVisible();
    expect(api.moveLesson).toHaveBeenCalledTimes(3);
  });

  it('si el servidor todavía no trae la función, lo dice y no intenta las demás', async () => {
    const api = withTree({
      moveLesson: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(pick('Membrana'));
    await user.click(pick('Músculo'));
    await user.click(group().getByRole('button', { name: many.apply }));
    expect(await screen.findByText(text.move.updateNeeded)).toBeVisible();
    expect(api.moveLesson).toHaveBeenCalledTimes(1);
    // Nada se movió, así que sigue eligiendo
    expect(group().getByText(many.count(2))).toBeVisible();
  });

  it('el administrador también elige las publicadas', async () => {
    usePreferences.setState({ role: 'admin' });
    const user = userEvent.setup();
    open(withTree());
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    expect(pick('Potencial de acción')).toBeEnabled();
    expect(screen.queryByText(text.move.publishedNote)).toBeNull();
  });

  it('con una sola unidad no se ofrece', async () => {
    open(
      withTree({ getSubject: () => Promise.resolve(ok({ ...TREE, blocks: [TREE.blocks[0]] })) }),
    );
    expect(await screen.findByRole('button', { name: bulk.buttonFor('Celular') })).toBeVisible();
    expect(screen.queryByRole('button', { name: many.buttonFor('Celular') })).toBeNull();
  });
});
