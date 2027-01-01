// @vitest-environment jsdom
// Subir varias clases en su propia pantalla y mover varias clases desde la página del curso, con una API falsa. Los videos son
// archivos de relleno con los nombres reales de un curso grabado en Teams, y el curso es de prueba
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  Outlet,
  Route,
  RouterProvider,
  Routes,
} from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { forgetUpload, keepUpload } from '@/data/video/uploadMemory';
import { sizeLabel, typesLabel } from '@/data/video/videoLimits';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { BulkLessonUpload } from './BulkLessonUpload';
import { BulkUploadScreen } from './BulkUploadScreen';
import { chooseFrom } from './course/chooseFrom';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { SubjectEditorScreen } from './SubjectEditorScreen';
import { UnsavedChangesArea } from './unsavedChanges';
import { useUnsavedChanges } from './useUnsavedChanges';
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
const NEW = 'abababab-abab-4bab-8bab-abababababab';
const B3 = '88888888-8888-4888-8888-888888888888';

const lesson = (id: string, title: string, status: string) => ({
  id,
  title,
  status,
  durationSeconds: null,
  assetCount: 0,
  quizCount: 0,
});

const CELULAR = {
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
};
const RENAL = { id: B2, title: 'Renal', description: '', status: 'published', lessons: [] };
const OSEO = { id: B3, title: 'Óseo', description: '', status: 'published', lessons: [] };
/** Un curso con cuatro clases en la primera unidad (dos en borrador, una publicada y una pendiente) y otra unidad vacía */
const TREE = {
  id: S1,
  title: 'Fisiología',
  description: '',
  status: 'published',
  blocks: [CELULAR, RENAL],
};

const PATH = `${panelsNav.paths.instructor}/materias/:subjectId`;
const UPLOAD_PATH = `${PATH}/unidades/:blockId/subir`;
const openAt = (address: string, api: InstructorApi) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path={PATH} element={<SubjectEditorScreen api={api} />} />
        <Route path={UPLOAD_PATH} element={<BulkUploadScreen api={api} />} />
        <Route path="*" element={<p>Otra página</p>} />
      </Routes>
    </MemoryRouter>,
  );
const open = (api: InstructorApi) => openAt(text.subjectPath(S1), api);
/** El renglón de una clase en la página del curso. El resumen de al lado también la nombra */
const lessonRow = async (title: string) =>
  within(await screen.findByRole('region', { name: text.subject.structureTitle })).findByRole(
    'button',
    { name: new RegExp(`^${title}`) },
  );
const LIMITS = { maxBytes: 1024 ** 3, extensions: ['mp4', 'mov'] };
const withTree = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    getSubject: () => Promise.resolve(ok(TREE)),
    lessonVideoLimits: () => Promise.resolve(LIMITS),
    getLesson: (id: string) =>
      Promise.resolve(
        ok({
          id,
          blockId: B1,
          subjectId: S1,
          title: 'Membrana',
          description: '',
          durationSeconds: null,
          status: 'draft',
          isFreeSample: false,
          assets: [],
        }),
      ),
    ...overrides,
  });

/** Una subida de video que no termina hasta que la prueba la suelta. Cancelar la corta como la de verdad */
function heldUpload() {
  let release: ((value: unknown) => void) | undefined;
  let progress: ((sent: number, total: number) => void) | undefined;
  let retry: ((waitMs: number) => void) | undefined;
  const reasons: unknown[] = [];
  const upload = vi.fn(
    (input: {
      signal?: AbortSignal;
      onProgress?: (sent: number, total: number) => void;
      onRetry?: (waitMs: number) => void;
    }) =>
      new Promise((resolve) => {
        release = resolve;
        progress = input.onProgress;
        retry = input.onRetry;
        input.signal?.addEventListener('abort', () => {
          reasons.push(input.signal?.reason);
          resolve({ ok: false, reason: 'aborted', incomplete: true, videoId: 'V1' });
        });
      }),
  );
  return {
    upload,
    reasons,
    release: () => {
      release?.({ ok: true });
    },
    progress: (sent: number, total: number) => {
      progress?.(sent, total);
    },
    retry: (waitMs: number) => {
      retry?.(waitMs);
    },
  };
}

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

/** La parte de subir, cuando ya leyó los límites. Mientras tanto no se puede empezar */
async function uploadPanel() {
  const panel = within(await screen.findByRole('region', { name: bulk.title }));
  await waitFor(() => {
    expect(
      panel.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS)), {
        exact: false,
      }),
    ).toBeVisible();
  });
  return panel;
}
/** La pantalla de subir varias clases en Celular */
async function openBulk(api: InstructorApi) {
  openAt(bulk.path(S1, B1), api);
  return uploadPanel();
}
/** Lo que pide la parte de subir cuando se monta sin su pantalla */
const uploadProps = (api: InstructorApi) => ({
  api,
  subjectId: S1,
  blockId: B1,
  blockTitle: 'Celular',
  onSettled: vi.fn(),
  onActive: vi.fn(),
  onOpenLesson: vi.fn(),
});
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
    const api = withTree();
    await openBulk(api);
    choose(TEAMS.map((name) => video(name)));
    expect(titles()).toEqual([
      'F. Celular. Distribución del agua corporal y equilibrio electrolítico',
      'SNA',
      'Endo. Calcio y G.I. Sistema nervioso y hormonas',
      'Clase 1. Clasificación bacteriana',
      'Clase integradora 4 (gastro)',
    ]);
    // Elegir otra vez los mismos no los repite
    choose([video(TEAMS[2] ?? '')]);
    expect(titles()).toHaveLength(5);

    // Un nombre de archivo largo no se sale de la tarjeta en el teléfono, y solo se parte donde no cabe
    expect(screen.getByText(bulk.rowFile(TEAMS[2] ?? '', sizeLabel(300 * 1024 ** 2)))).toHaveClass(
      'wrap-anywhere',
    );
    // Con un nombre vacío el botón dice qué falta y lleva a ese nombre, en vez de quedarse gris sin decir por qué
    const second = screen.getByRole('textbox', { name: bulk.rowLabel(2) });
    await user.clear(second);
    expect(screen.getByText(bulk.missingTitleAt(2))).toBeVisible();
    await user.click(screen.getByRole('button', { name: bulk.start(5) }));
    expect(second).toHaveFocus();
    expect(api.createLesson).not.toHaveBeenCalled();
    await user.type(second, 'Sistema nervioso autónomo');
    expect(screen.queryByText(bulk.missingTitleAt(2))).toBeNull();
    await user.click(screen.getByRole('button', { name: bulk.removeFor(TEAMS[0] ?? '') }));
    expect(titles()).toEqual([
      'F. Celular. Distribución del agua corporal y equilibrio electrolítico',
      'Sistema nervioso autónomo',
      'Endo. Calcio y G.I. Sistema nervioso y hormonas',
      'Clase 1. Clasificación bacteriana',
    ]);
    expect(screen.getByRole('button', { name: bulk.start(4) })).toBeEnabled();
  });

  it('señala la copia de un archivo y dos que empiezan con el mismo número, y Quitar todos vacía la lista', async () => {
    const user = userEvent.setup();
    await openBulk(withTree());
    choose([
      video('1. F. Celular.mp4'),
      video('1. Farmacocinética.mp4'),
      video('2. Osmolaridad.mp4'),
      video('2. Osmolaridad (1).mp4'),
      video('3. Membrana basal.mp4'),
    ]);
    expect(screen.getAllByText(bulk.sameNumber(1))).toHaveLength(2);
    expect(screen.getAllByText(bulk.sameNumber(2))).toHaveLength(2);
    expect(screen.getAllByText(bulk.looksCopy)).toHaveLength(1);
    // Solo avisan. Nada se salta por eso
    expect(screen.getByRole('button', { name: bulk.start(5) })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: bulk.removeAll }));
    expect(screen.queryAllByRole('textbox', { name: /^Nombre de la clase \d+$/ })).toHaveLength(0);
    expect(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toHaveFocus();
    choose([video('3. Membrana basal.mp4')]);
    expect(titles()).toEqual(['Membrana basal']);
    expect(screen.queryByText(bulk.looksCopy)).toBeNull();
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
    await openBulk(api);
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
    await openBulk(api);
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
    await openBulk(api);
    choose([video('1. Membrana plasmática.mp4'), video('2. Riñón.mp4')]);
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
    // Abrir la clase que quedó sin video lleva a la página del curso con su renglón abierto, para subirlo desde su editor
    await user.click(screen.getByRole('button', { name: bulk.openFor('Membrana plasmática') }));
    expect(await lessonRow('Membrana')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('region', { name: bulk.title })).toBeNull();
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
    await openBulk(api);
    choose([video('1. Membrana plasmática.mp4'), video('2. Riñón.mp4'), video('3. Nefrona.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(3) }));
    expect(await screen.findByText(bulk.running(1, 3))).toBeVisible();
    await waitFor(() => {
      expect(progress).toBeDefined();
    });
    act(() => {
      progress?.(40, 100);
    });
    expect(screen.getByRole('progressbar', { name: bulk.states.uploading(40) })).toBeVisible();

    // Antes de cortar pregunta, y dice lo que se pierde y lo que se queda
    await user.click(screen.getByRole('button', { name: bulk.cancel }));
    const asked = await screen.findByRole('alertdialog', { name: bulk.cancelAsk.title });
    expect(within(asked).getByText(bulk.cancelAsk.body)).toBeVisible();
    expect(reasons).toEqual([]);
    await user.click(within(asked).getByRole('button', { name: bulk.cancelAsk.confirm }));
    const cancelled = await screen.findByText(bulk.summary.cancelled);
    expect(cancelled).toBeVisible();
    // Lo pidió quien sube, así que no sale como error, y cada cosa va en su renglón
    expect(cancelled.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(bulk.summary.withoutVideo(1))).toBeVisible();
    expect(reasons).toEqual(['keep-upload']);
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(bulk.states.cancelled)).toHaveLength(2);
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
    await openBulk(api);
    choose([video('1. Membrana plasmática.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    });
    cleanup();
    await waitFor(() => {
      expect(reasons).toEqual(['keep-upload']);
    });
  });

  it('vuelve a leer el curso en cuanto crea la clase, y la nueva sale a un lado diciendo que sube y luego que se procesa', async () => {
    let created = false;
    let uploaded = false;
    const held = heldUpload();
    const withNew = () => ({
      ...TREE,
      blocks: [
        {
          ...CELULAR,
          lessons: [
            ...CELULAR.lessons,
            { ...lesson(NEW, 'SNA', 'draft'), hasVideo: false, videoPending: uploaded },
          ],
        },
        RENAL,
      ],
    });
    const api = withTree({
      getSubject: () => Promise.resolve(ok(created ? withNew() : TREE)),
      createLesson: () => {
        created = true;
        return Promise.resolve(ok(NEW));
      },
      uploadLessonVideo: held.upload,
    });
    const user = userEvent.setup();
    await openBulk(api);
    const unit = within(screen.getByRole('complementary', { name: 'Celular' }));
    expect(unit.getByText(bulk.index.count(4))).toBeVisible();
    expect(unit.queryByText(bulk.index.isNew)).toBeNull();
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    // La clase ya está en la unidad aunque su video siga subiendo. No dice que le falta, porque va en camino
    const fresh = (await unit.findByText('SNA')).closest('li');
    expect(held.upload).toHaveBeenCalledTimes(1);
    expect(unit.getByText(bulk.index.count(5))).toBeVisible();
    expect(fresh).toHaveTextContent(bulk.index.isNew);
    expect(fresh).toHaveTextContent(bulk.index.uploading);
    expect(fresh).not.toHaveTextContent(text.subject.missingVideo);
    expect(unit.getAllByText(bulk.index.isNew)).toHaveLength(1);

    uploaded = true;
    act(() => {
      held.release();
    });
    expect(await screen.findByText(bulk.summary.done(1), { exact: false })).toBeVisible();
    // La base cuenta el video hasta que se procesa. Mientras tanto no dice que le falta
    await waitFor(() => {
      expect(fresh).toHaveTextContent(bulk.index.processing);
    });
    expect(fresh).not.toHaveTextContent(bulk.index.uploading);
    expect(fresh).not.toHaveTextContent(text.subject.missingVideo);

    // De regreso en el curso la clase se abre y se puede enviar, porque ya no hay subida que cortar
    const region = within(screen.getByRole('region', { name: bulk.title }));
    await user.click(region.getByRole('link', { name: bulk.backToCourse }));
    const row = await lessonRow('SNA');
    expect(row).toHaveTextContent(text.subject.videoPending);
    await user.click(row);
    expect(await screen.findByLabelText(text.lesson.titleLabel)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.submitFor('SNA') })).toBeEnabled();
    // Reordenar la unidad manda la lista completa, con la clase nueva, que es la única que acepta la base
    await chooseFrom(user, text.subject.organize, text.subject.sort);
    await user.click(screen.getByRole('button', { name: text.moveDown('Membrana') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1, L3, L4, NEW]);
    });
  });

  it('un video cuyo nombre ya tiene una clase de la unidad se salta, salvo que se le cambie el nombre', async () => {
    const api = withTree();
    const user = userEvent.setup();
    await openBulk(api);
    // Sin distinguir mayúsculas
    choose([video('1. membrana.mp4'), video('2. Riñón.mp4')]);
    expect(screen.getByText(bulk.titleTaken)).toBeVisible();
    expect(screen.getByText(bulk.rejectedCount(1))).toBeVisible();
    expect(screen.getByRole('button', { name: bulk.start(1) })).toBeEnabled();
    await user.type(screen.getByRole('textbox', { name: bulk.rowLabel(1) }), ' plasmática');
    expect(screen.queryByText(bulk.titleTaken)).toBeNull();
    await user.click(screen.getByRole('button', { name: bulk.start(2) }));
    expect(await screen.findByText(bulk.summary.done(2), { exact: false })).toBeVisible();
    expect(api.createLesson.mock.calls.map((call): unknown => call[1])).toEqual([
      'membrana plasmática',
      'Riñón',
    ]);
  });

  it('al volver a elegir el video de una clase que quedó a medias en este navegador, sigue su subida en esa clase', async () => {
    const half = video('1. Membrana.mp4', 10);
    keepUpload(L1, 1, {
      job: 'job-1',
      uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
      name: half.name,
      size: half.size,
      lastModified: half.lastModified,
      sent: 5,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const api = withTree();
    const user = userEvent.setup();
    await openBulk(api);
    choose([half, video('2. Riñón.mp4')]);
    // No se toma por un nombre repetido ni invita a cambiarle el nombre, que crearía otra clase
    expect(screen.queryByText(bulk.titleTaken)).toBeNull();
    expect(screen.getByText(bulk.resumes)).toBeVisible();
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toHaveValue('Membrana');
    await user.click(screen.getByRole('button', { name: bulk.startResume(2) }));
    expect(await screen.findByText(bulk.summary.done(2), { exact: false })).toBeVisible();
    expect(api.createLesson.mock.calls.map((call): unknown => call[1])).toEqual(['Riñón']);
    expect(api.uploadLessonVideo.mock.calls[0]?.[0]).toMatchObject({ lessonId: L1, file: half });
  });

  it('el aviso al salir pide volver a elegir solo el que iba a medias y los que faltan, porque uno que ya subió con otro nombre se crearía otra vez', async () => {
    await openBulk(withTree());
    // Músculo ya subió desde una lista anterior, donde se le cambió el nombre que proponía su archivo. Elegir ese archivo
    // otra vez no lo reconoce y crearía otra clase con su video
    choose([video('4. Contracción muscular.mp4')]);
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toHaveValue(
      'Contracción muscular',
    );
    expect(screen.queryByText(bulk.titleTaken)).toBeNull();
    expect(screen.getByRole('button', { name: bulk.start(1) })).toBeEnabled();
    // Por eso el aviso no pide volver a elegir los mismos videos
    for (const remaining of [1, 2]) {
      const said = bulk.leaveRunning(remaining).body;
      expect(said).toContain('vuelve a elegir aquí solo el video que iba a medias');
      expect(said).not.toContain('los mismos videos');
      expect(said).not.toContain(':');
    }
  });

  it('dos renglones con el mismo nombre de clase se señalan, aunque no empiecen con el mismo número', async () => {
    const user = userEvent.setup();
    await openBulk(withTree());
    choose([
      video('Fisiología-20260114_080312-Grabación de la reunión.mp4'),
      video('Fisiología-20260114_093044-Grabación de la reunión.mp4'),
      video('3. Riñón.mp4'),
    ]);
    expect(titles()).toEqual([
      'Riñón',
      'Fisiología del 14 de enero de 2026',
      'Fisiología del 14 de enero de 2026',
    ]);
    expect(screen.getAllByText(bulk.sameTitle)).toHaveLength(2);
    // También al escribir a mano el mismo nombre, sin distinguir mayúsculas
    await user.clear(screen.getByRole('textbox', { name: bulk.rowLabel(2) }));
    await user.type(screen.getByRole('textbox', { name: bulk.rowLabel(2) }), 'riñón');
    expect(screen.getAllByText(bulk.sameTitle)).toHaveLength(2);
    // El que quedó solo ya no se señala
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(3) })).toHaveAccessibleDescription(
      bulk.rowFile('Fisiología-20260114_093044-Grabación de la reunión.mp4', '300 MB'),
    );
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(2) })).toHaveAccessibleDescription(
      `${bulk.rowFile('Fisiología-20260114_080312-Grabación de la reunión.mp4', '300 MB')} ${bulk.sameTitle}`,
    );
    // Solo avisa. Se puede empezar igual
    expect(screen.getByRole('button', { name: bulk.start(3) })).toBeEnabled();
  });

  it('un video vacío se salta con su motivo, y no dice que pesa 1 MB', async () => {
    await openBulk(withTree());
    choose([video('7. Clase vacía.mp4', 0), video('8. Clase buena.mp4')]);
    expect(screen.getByText(bulk.rowFile('7. Clase vacía.mp4', '0 MB'))).toBeVisible();
    expect(screen.getByText(bulk.rejected(bulk.emptyFile))).toBeVisible();
    expect(screen.getByRole('button', { name: bulk.start(1) })).toBeEnabled();
  });

  it('los avisos de cada renglón describen su nombre y su botón de quitar, y al elegir se anuncia cuántos quedaron', async () => {
    const panel = await openBulk(withTree());
    choose([video('Apuntes clase 3.pdf'), video('4. Bomba.mp4'), video('4. Bomba sodio.mp4')]);
    // El que se salta tiene el nombre apagado. Con el teclado se llega a Quitar, que dice por qué
    const pdf = screen.getByRole('button', { name: bulk.removeFor('Apuntes clase 3.pdf') });
    expect(pdf).toHaveAccessibleDescription(
      bulk.rejected(text.lesson.videoWrongType(typesLabel(LIMITS))),
    );
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toHaveAccessibleDescription(
      `${bulk.rowFile('4. Bomba sodio.mp4', sizeLabel(300 * 1024 ** 2))} ${bulk.sameNumber(4)}`,
    );
    expect(
      panel.getAllByRole('status').some((region) => region.textContent === bulk.listReady(3, 1)),
    ).toBe(true);
  });

  it('lo que no se creó se reintenta con los mismos archivos, y lo que ya es clase no se repite', async () => {
    let calls = 0;
    const api = withTree({
      createLesson: () => {
        calls += 1;
        return Promise.resolve(calls === 2 ? fail('no_session') : ok(`clase-${String(calls)}`));
      },
    });
    const user = userEvent.setup();
    await openBulk(api);
    const files = [video('1. Nefrona.mp4'), video('2. Riñón.mp4'), video('3. Asa de Henle.mp4')];
    choose(files);
    const third = screen.getByRole('textbox', { name: bulk.rowLabel(3) });
    await user.clear(third);
    await user.type(third, 'Asa de Henle y túbulo distal');
    await user.click(screen.getByRole('button', { name: bulk.start(3) }));
    expect(
      await screen.findByText(bulk.summary.stopped(text.failed.no_session), { exact: false }),
    ).toBeVisible();
    // La 2 no se creó y la 3 se saltó. Reintentar regresa solo esas, con el nombre que se corrigió
    await user.click(screen.getByRole('button', { name: bulk.retry(2) }));
    expect(titles()).toEqual(['Riñón', 'Asa de Henle y túbulo distal']);
    expect(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: bulk.start(2) }));
    expect(await screen.findByText(bulk.summary.done(2), { exact: false })).toBeVisible();
    expect(api.createLesson.mock.calls.map((call): unknown => call[1])).toEqual([
      'Nefrona',
      'Riñón',
      'Riñón',
      'Asa de Henle y túbulo distal',
    ]);
    expect(screen.queryByRole('button', { name: /^Reintentar/ })).toBeNull();
    // Volver a elegir la carpeta completa no repite las clases que ya se crearon desde esta lista
    await user.click(screen.getByRole('button', { name: bulk.again }));
    choose(files);
    expect(screen.getAllByText(bulk.alreadyCreated)).toHaveLength(3);
    expect(screen.getByText(bulk.rejectedCount(3))).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Crear \d/ })).toBeNull();
  });

  it('el foco no se pierde al quitar, al empezar, al terminar ni al volver a empezar', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    await openBulk(api);
    choose([video('1. Nefrona.mp4'), video('2. Riñón.mp4'), video('3. Asa de Henle.mp4')]);
    // Al quitar, el foco pasa al Quitar que queda en su lugar, al de antes si era el último y al selector si ya no hay
    await user.click(screen.getByRole('button', { name: bulk.removeFor('2. Riñón.mp4') }));
    expect(
      screen.getByRole('button', { name: bulk.removeFor('3. Asa de Henle.mp4') }),
    ).toHaveFocus();
    await user.click(screen.getByRole('button', { name: bulk.removeFor('3. Asa de Henle.mp4') }));
    expect(screen.getByRole('button', { name: bulk.removeFor('1. Nefrona.mp4') })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: bulk.removeFor('1. Nefrona.mp4') }));
    expect(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toHaveFocus();

    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    expect(await screen.findByRole('button', { name: bulk.cancel })).toHaveFocus();
    // En su renglón se ve cuánto lleva, sin repetirlo en voz alta
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    act(() => {
      held.progress(40, 100);
    });
    expect(screen.getByText(bulk.percent(40))).toBeVisible();
    const now = screen.getByRole('progressbar', { name: bulk.states.uploading(40) });
    expect(now.closest('[role="status"], [aria-live]')).toBeNull();

    act(() => {
      held.release();
    });
    // El resumen queda arriba, antes de la lista, y recibe el foco
    const summary = await screen.findByText(bulk.summary.done(1), { exact: false });
    expect(summary.closest('[tabindex="-1"]')).toHaveFocus();
    const list = screen.getByRole('list', { name: bulk.listLabel('Celular') });
    expect(list.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: bulk.again }));
    expect(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toHaveFocus();
  });

  it('si se corta la conexión a media subida lo dice, en vez de dejar el avance congelado', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    await openBulk(api);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    act(() => {
      held.progress(41, 100);
    });
    act(() => {
      held.retry(20_000);
    });
    // En el renglón, con su insignia
    expect(screen.getByText(bulk.states.reconnecting(41, 20))).toBeVisible();
    expect(screen.getByText(bulk.badges.paused)).toBeVisible();
    act(() => {
      held.progress(41, 100);
    });
    expect(screen.getByText(bulk.states.uploading(41))).toBeVisible();
    // Sin internet lo dice en cuanto el navegador lo sabe, antes de que la subida note el corte
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(bulk.states.uploadOffline(41))).toBeVisible();
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText(bulk.states.uploading(41))).toBeVisible();
    onLine.mockRestore();
    act(() => {
      held.release();
    });
    await screen.findByText(bulk.summary.done(1), { exact: false });
  });

  it('una clase con su video a medias en este navegador no dice que está vacía', async () => {
    keepUpload(L1, 1, {
      job: 'job-1',
      uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
      name: '1. Membrana.mp4',
      size: 10,
      lastModified: 1,
      sent: 5,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    open(withTree());
    expect(await lessonRow('Membrana')).toHaveTextContent(bulk.rowKept);
    expect(await lessonRow('Músculo')).toHaveTextContent(text.subject.lessonMeta(0, 0));
  });

  it('una clase cuyo video sube desde su editor no dice que quedó a medias, aunque se vuelva a leer el curso', async () => {
    let finish: ((value: unknown) => void) | undefined;
    const api = withTree({
      uploadLessonVideo: (input: { lessonId: string; file: File }) =>
        new Promise((resolve) => {
          // La subida de verdad guarda desde que empieza lo necesario para seguirla si se corta
          keepUpload(input.lessonId, 1, {
            job: 'job-1',
            uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
            name: input.file.name,
            size: input.file.size,
            lastModified: input.file.lastModified,
            sent: 0,
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          });
          finish = resolve;
        }),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await lessonRow('Membrana'));
    fireEvent.change(
      await screen.findByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
      { target: { files: [video('1. Membrana.mp4')] } },
    );
    await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    await waitFor(() => {
      expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
    });
    // El curso se vuelve a leer, por ejemplo al agregar una clase en otra unidad
    const reads = api.getSubject.mock.calls.length;
    await user.type(screen.getByLabelText(text.subject.newLessonLabel('Renal')), 'Riñón{Enter}');
    await waitFor(() => {
      expect(api.getSubject.mock.calls.length).toBeGreaterThan(reads);
    });
    const row = await lessonRow('Membrana');
    expect(row).not.toHaveTextContent(bulk.rowKept);
    expect(row).toHaveTextContent(text.subject.videoUploading);
    // Si se corta y queda guardada para seguirla, ahora sí lo dice
    act(() => {
      finish?.({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
    });
    await waitFor(() => {
      expect(row).toHaveTextContent(bulk.rowKept);
    });
  });

  it('mientras el video sube desde su editor, ni el renglón ni el resumen dicen que le falta', async () => {
    const bare = (one: ReturnType<typeof lesson>, over = {}) => ({
      ...one,
      hasVideo: false,
      videoPending: false,
      fileCount: 0,
      ...over,
    });
    const treeWith = (over = {}) => ({
      ...TREE,
      blocks: [
        {
          ...CELULAR,
          lessons: [
            bare(lesson(L1, 'Membrana', 'draft'), over),
            bare(lesson(L4, 'Músculo', 'draft')),
          ],
        },
        RENAL,
      ],
    });
    let now = treeWith();
    const held = heldUpload();
    const api = withTree({
      getSubject: () => Promise.resolve(ok(now)),
      uploadLessonVideo: held.upload,
    });
    const user = userEvent.setup();
    open(api);
    const why = text.subject.progress.why;
    const aside = within(
      await screen.findByRole('complementary', { name: text.subject.progress.title }),
    );
    expect(aside.getByText(text.subject.progress.missing).parentElement).toHaveTextContent(/2$/);
    const item = (await lessonRow('Membrana')).closest('li') as HTMLElement;
    expect(within(item).getByText(text.subject.missingVideo)).toBeVisible();

    await user.click(await lessonRow('Membrana'));
    const upload = async () => {
      fireEvent.change(
        await screen.findByLabelText(`${text.lesson.videoFileLabel} ${text.lesson.videoChoose}`),
        { target: { files: [video('1. Membrana.mp4')] } },
      );
      await user.click(screen.getByRole('button', { name: text.lesson.videoUpload }));
    };
    await upload();
    expect(await within(item).findByText(text.subject.videoUploading)).toBeVisible();
    expect(within(item).queryByText(text.subject.missingVideo)).toBeNull();
    expect(aside.getByText(why.uploading)).toBeVisible();
    expect(aside.getByText(text.subject.progress.missing).parentElement).toHaveTextContent(/1$/);
    // Todavía no hay nada que revisar, así que no se ofrece enviarla desde el renglón
    expect(
      within(item.firstElementChild as HTMLElement).queryByRole('button', {
        name: text.submitFor('Membrana'),
      }),
    ).toBeNull();

    // Al llegar completo, y hasta que el curso se vuelve a leer, tampoco dice que le falta
    now = treeWith({ videoPending: true });
    act(() => {
      held.release();
    });
    expect(await within(item).findByText(text.subject.videoPending)).toBeInTheDocument();
    expect(within(item).queryByText(text.subject.missingVideo)).toBeNull();
    expect(within(item).queryByText(text.subject.videoUploading)).toBeNull();
  });

  it('al terminar no le quita el foco a quien está escribiendo en otra parte de la página', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    render(
      <>
        <BulkLessonUpload {...uploadProps(api)} existing={[]} />
        <input aria-label="Otro campo" />
      </>,
    );
    await uploadPanel();
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    const other = screen.getByLabelText('Otro campo');
    await user.click(other);
    act(() => {
      held.release();
    });
    await screen.findByText(bulk.summary.done(1), { exact: false });
    expect(other).toHaveFocus();
  });

  it('a media subida nada de la unidad se puede borrar desde aquí, Seguir subiendo no la corta, y al cancelar y volver sí se borra', async () => {
    const held = heldUpload();
    const draft = { ...TREE, blocks: [{ ...CELULAR, status: 'draft' }, RENAL] };
    const api = withTree({
      getSubject: () => Promise.resolve(ok(draft)),
      uploadLessonVideo: held.upload,
    });
    const user = userEvent.setup();
    await openBulk(api);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('button', { name: text.subject.blockMenuFor('Celular') })).toBeNull();
    expect(screen.queryByRole('button', { name: text.deleteFor('Celular') })).toBeNull();
    await user.click(screen.getByRole('button', { name: bulk.cancel }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: bulk.cancelAsk.keep,
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(held.reasons).toEqual([]);
    expect(screen.getByText(bulk.running(1, 1))).toBeVisible();
    await user.click(screen.getByRole('button', { name: bulk.cancel }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: bulk.cancelAsk.confirm,
      }),
    );
    expect(await screen.findByText(bulk.summary.cancelled, { exact: false })).toBeVisible();
    expect(held.reasons).toEqual(['keep-upload']);
    const region = within(screen.getByRole('region', { name: bulk.title }));
    await user.click(region.getByRole('link', { name: bulk.backToCourse }));
    await chooseFrom(user, text.subject.blockMenuFor('Celular'), text.subject.blockDelete);
    expect(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: text.deleteConfirm,
      }),
    ).toBeEnabled();
  });

  it('si la subida de videos no está disponible, lo explica en vez de dejar elegir', async () => {
    const api = withTree({
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    await openBulk(api);
    choose([video('1. Membrana plasmática.mp4'), video('2. Riñón.mp4')]);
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

/** Entra a Mover varias clases desde Organizar */
const startMoving = (user: UserEvent) => chooseFrom(user, text.subject.organize, many.button);
/** La barra de arriba, con lo elegido y a dónde va */
const bar = () => within(screen.getByRole('form', { name: many.button }));
/** Lo que hay que saber antes de mover. Va debajo de la barra, que lo nombra para el lector de pantalla */
const notes = () => {
  const form = screen.getByRole('form', { name: many.button });
  const box = document.getElementById(form.getAttribute('aria-describedby') ?? '');
  if (!box) throw new Error('La barra no dice dónde están sus notas');
  expect(form).not.toContainElement(box);
  return within(box);
};
const pick = (title: string) => screen.getByRole('checkbox', { name: many.pick(title) });
const sendTo = (user: UserEvent, unitId: string) =>
  user.selectOptions(bar().getByRole('combobox', { name: many.target }), unitId);
const apply = (user: UserEvent) => user.click(bar().getByRole('button', { name: many.apply }));
/** Responde la confirmación y espera a que se vaya, porque mientras está tapa lo demás */
const answer = async (user: UserEvent, name: string) => {
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));
  await waitFor(() => {
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
};

describe('Mover varias clases', () => {
  it('mueve las elegidas a otra unidad y dice cuáles no se movieron y por qué', async () => {
    const api = withTree({
      moveLesson: (lessonId: string) =>
        Promise.resolve(lessonId === L3 ? fail('invalid', 'published_move') : ok(true)),
    });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    expect(bar().getByText(many.count(0))).toBeVisible();
    expect(bar().getByRole('button', { name: many.apply })).toBeDisabled();
    // La publicada no se puede elegir siendo instructor, y se explica por qué
    expect(pick('Potencial de acción')).toBeDisabled();
    expect(notes().getByText(text.move.publishedNote)).toBeVisible();

    await user.click(pick('Membrana'));
    await user.click(pick('Sinapsis'));
    await user.click(pick('Músculo'));
    expect(bar().getByText(many.count(3))).toBeVisible();
    // La unidad se elige siempre, para no mandarlas sin querer a la primera de la lista
    expect(bar().getByRole('combobox', { name: many.target })).toHaveValue('');
    expect(bar().getByRole('button', { name: many.apply })).toBeDisabled();
    await sendTo(user, B2);
    await apply(user);

    const said = many.partial(
      'Renal',
      ['Membrana', 'Músculo'],
      [{ title: 'Sinapsis', why: text.hints.published_move as string }],
    );
    await waitFor(() => {
      expect(bar().getByRole('status')).toHaveTextContent(said);
    });
    expect(api.moveLesson.mock.calls).toEqual([
      [L1, B2],
      [L3, B2],
      [L4, B2],
    ]);
    // Se vuelve a leer el curso y se sigue eligiendo para la siguiente tanda, sin nada marcado y sin perder el foco. El
    // estado de la barra, que recibe el foco, dice lo que pasó y no pide marcar clases como si nada hubiera pasado
    await waitFor(() => {
      expect(api.getSubject.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await waitFor(() => {
      expect(bar().getByRole('status')).toHaveFocus();
    });
    expect(screen.getAllByText(said)).toHaveLength(1);
    expect(bar().queryByText(many.count(0))).toBeNull();
    expect(pick('Sinapsis')).not.toBeChecked();
    // Al marcar otra clase ya dice cuántas van
    await user.click(pick('Sinapsis'));
    expect(bar().getByRole('status')).toHaveTextContent(many.count(1));
  });

  it('al abrir lleva el foco a la primera casilla que se puede marcar', async () => {
    const user = userEvent.setup();
    open(withTree());
    await startMoving(user);
    expect(pick('Membrana')).toHaveFocus();
    // Sin ninguna que se pueda elegir en ese momento, al estado de la barra, que dice que ahora no hay ninguna
    cleanup();
    const busyOnly = {
      ...TREE,
      blocks: [
        {
          ...CELULAR,
          lessons: [
            lesson(L1, 'Membrana', 'draft'),
            lesson(L2, 'Potencial de acción', 'published'),
          ],
        },
        RENAL,
      ],
    };
    open(withTree({ getSubject: () => Promise.resolve(ok(busyOnly)) }));
    await user.click(await lessonRow('Membrana'));
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' plasmática');
    await startMoving(user);
    expect(bar().getByText(many.noneChoosable)).toHaveFocus();
    expect(bar().queryByText(many.count(0))).toBeNull();
    expect(notes().getByText(many.busyNote)).toBeVisible();
  });

  it('al instructor no se le ofrece en un curso donde todas las clases ya están publicadas', async () => {
    const published = {
      ...TREE,
      blocks: [{ ...CELULAR, lessons: [lesson(L2, 'Potencial de acción', 'published')] }, RENAL],
    };
    const user = userEvent.setup();
    open(withTree({ getSubject: () => Promise.resolve(ok(published)) }));
    await user.click(await screen.findByRole('button', { name: text.subject.organize }));
    expect(await screen.findByRole('menuitem', { name: text.subject.sort })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: many.button })).toBeNull();
    // El administrador sí la puede mover
    cleanup();
    usePreferences.setState({ role: 'admin' });
    open(withTree({ getSubject: () => Promise.resolve(ok(published)) }));
    await user.click(await screen.findByRole('button', { name: text.subject.organize }));
    expect(await screen.findByRole('menuitem', { name: many.button })).toBeVisible();
  });

  it('si todas pasan lo dice en un solo aviso', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    // La casilla de la unidad elige todas las suyas que se pueden mover, y otra vez las quita
    const all = screen.getByRole('checkbox', { name: many.allOf('Celular') });
    await user.click(all);
    expect(bar().getByText(many.count(3))).toBeVisible();
    expect(all).toBeChecked();
    await user.click(all);
    expect(bar().getByText(many.count(0))).toBeVisible();
    await user.click(all);
    await sendTo(user, B2);
    await apply(user);
    const said = many.done('Renal', ['Membrana', 'Sinapsis', 'Músculo']);
    expect(await screen.findAllByText(said)).toHaveLength(1);
    expect(api.moveLesson).toHaveBeenCalledTimes(3);
    // Con más de tres dice cuántas y no cuáles, para que la barra no tape la lista
    expect(many.done('Renal', ['A', 'B', 'C', 'D'])).toBe(
      '4 clases pasaron a Renal y quedaron al final.',
    );
    expect(many.partial('Renal', ['A', 'B', 'C', 'D'], [])).toBe(
      '4 clases pasaron a Renal y quedaron al final.',
    );
  });

  it('si el servidor todavía no trae la función, lo dice y no intenta las demás', async () => {
    const api = withTree({
      moveLesson: () => Promise.resolve(fail('unknown', 'server_update_needed')),
    });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(pick('Membrana'));
    await user.click(pick('Músculo'));
    await sendTo(user, B2);
    await apply(user);
    expect(await bar().findByText(text.move.updateNeeded)).toBeVisible();
    expect(api.moveLesson).toHaveBeenCalledTimes(1);
    // Nada se movió, así que siguen elegidas
    await waitFor(() => {
      expect(pick('Membrana')).toBeChecked();
    });
    expect(pick('Músculo')).toBeChecked();
  });

  it('el administrador también elige las publicadas, y confirma antes de moverlas', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    expect(pick('Potencial de acción')).toBeEnabled();
    expect(screen.queryByText(text.move.publishedNote)).toBeNull();
    await user.click(pick('Membrana'));
    await user.click(pick('Potencial de acción'));
    await sendTo(user, B2);
    await apply(user);
    // Dice cuántas ya ven los alumnos y qué cambia para quien compró cada unidad. Celular se queda sin ninguna clase que
    // vean los alumnos y sigue a la venta, y también lo dice
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(said.body).toContain('sigue publicada y a la venta');
    const dialog = screen.getByRole('alertdialog', { name: said.title });
    expect(within(dialog).getByText(said.body)).toBeVisible();
    // Empieza en Cancelar, que no cambia nada
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: text.cancel })).toHaveFocus();
    });
    await answer(user, text.cancel);
    expect(api.moveLesson).not.toHaveBeenCalled();
    await apply(user);
    await answer(user, said.confirm);
    await waitFor(() => {
      expect(api.moveLesson.mock.calls).toEqual([
        [L1, B2],
        [L2, B2],
      ]);
    });
  });

  it('el administrador confirma antes de pasar a otra unidad una sola clase publicada, y no una en borrador', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await chooseFrom(
      user,
      text.subject.lessonMenuFor('Potencial de acción'),
      text.subject.lessonMove,
    );
    const form = within(
      screen.getByRole('form', { name: text.move.lessonGroup('Potencial de acción') }),
    );
    await user.selectOptions(form.getByRole('combobox', { name: text.move.unitLabel }), B2);
    await user.click(form.getByRole('button', { name: text.move.apply }));
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(screen.getByRole('alertdialog', { name: said.title })).toBeVisible();
    await answer(user, said.confirm);
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L2, B2);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    // Una en borrador no la ve ningún alumno, así que pasa sin preguntar
    await chooseFrom(user, text.subject.lessonMenuFor('Membrana'), text.subject.lessonMove);
    const draft = within(screen.getByRole('form', { name: text.move.lessonGroup('Membrana') }));
    await user.selectOptions(draft.getByRole('combobox', { name: text.move.unitLabel }), B2);
    await user.click(draft.getByRole('button', { name: text.move.apply }));
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L1, B2);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('si la unidad se queda sin clases la barra sigue para las demás, y al tocar Listo la unidad vacía ya pide su clase nueva, sin casillas', async () => {
    const drafts = [lesson(L1, 'Membrana', 'draft'), lesson(L4, 'Músculo', 'draft')];
    let now = { ...TREE, blocks: [{ ...CELULAR, lessons: drafts }, RENAL] };
    const api = withTree({
      getSubject: () => Promise.resolve(ok(now)),
      moveLesson: () => {
        now = {
          ...TREE,
          blocks: [
            { ...CELULAR, lessons: [] },
            { ...RENAL, lessons: drafts },
          ],
        };
        return Promise.resolve(ok(true));
      },
      createLesson: () => {
        now = {
          ...TREE,
          blocks: [
            { ...CELULAR, lessons: [lesson(NEW, 'Nefrona', 'draft')] },
            { ...RENAL, lessons: drafts },
          ],
        };
        return Promise.resolve(ok(NEW));
      },
    });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(screen.getByRole('checkbox', { name: many.allOf('Celular') }));
    await sendTo(user, B2);
    await apply(user);
    expect(await bar().findByText(many.done('Renal', ['Membrana', 'Músculo']))).toBeVisible();
    // Ya no hay nada que elegir en Celular, y lo que se movió se puede volver a elegir en Renal
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: many.allOf('Celular') })).toBeDisabled();
    });
    expect(screen.getByRole('checkbox', { name: many.allOf('Renal') })).toBeEnabled();
    await user.click(bar().getByRole('button', { name: many.finish }));
    expect(screen.queryByRole('form', { name: many.button })).toBeNull();
    // Llega una clase nueva a la unidad vacía
    await user.type(
      screen.getByLabelText(text.subject.newLessonLabel('Celular')),
      'Nefrona{Enter}',
    );
    expect(await lessonRow('Nefrona')).toBeVisible();
    expect(screen.queryByRole('form', { name: many.button })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('la confirmación del administrador mueve lo que dice, y vuelve a preguntar si cambió la unidad o lo elegido', async () => {
    usePreferences.setState({ role: 'admin' });
    const three = { ...TREE, blocks: [CELULAR, RENAL, OSEO] };
    const api = withTree({ getSubject: () => Promise.resolve(ok(three)) });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(pick('Potencial de acción'));
    await sendTo(user, B2);
    await apply(user);
    const toRenal = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toRenal.body)).toBeVisible();
    // Se cancela y se cambia la unidad. La pregunta nueva dice a dónde irían ahora
    await answer(user, text.cancel);
    await sendTo(user, B3);
    await apply(user);
    const toOseo = text.move.publishedConfirm(1, 'Celular', 'Óseo', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toOseo.body)).toBeVisible();
    // Y si cambia lo elegido, también
    await answer(user, text.cancel);
    await user.click(pick('Membrana'));
    expect(api.moveLesson).not.toHaveBeenCalled();
    await apply(user);
    await answer(user, toOseo.confirm);
    await waitFor(() => {
      expect(api.moveLesson.mock.calls).toEqual([
        [L1, B3],
        [L2, B3],
      ]);
    });
  });

  it('al mover una sola clase publicada, la confirmación dice la unidad elegida y mueve a esa', async () => {
    usePreferences.setState({ role: 'admin' });
    const three = { ...TREE, blocks: [CELULAR, RENAL, OSEO] };
    const api = withTree({ getSubject: () => Promise.resolve(ok(three)) });
    const user = userEvent.setup();
    open(api);
    await chooseFrom(
      user,
      text.subject.lessonMenuFor('Potencial de acción'),
      text.subject.lessonMove,
    );
    const form = () =>
      within(screen.getByRole('form', { name: text.move.lessonGroup('Potencial de acción') }));
    const moveTo = async (unitId: string) => {
      await user.selectOptions(form().getByRole('combobox', { name: text.move.unitLabel }), unitId);
      await user.click(form().getByRole('button', { name: text.move.apply }));
    };
    await moveTo(B2);
    const toRenal = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toRenal.body)).toBeVisible();
    await answer(user, text.cancel);
    await moveTo(B3);
    const toOseo = text.move.publishedConfirm(1, 'Celular', 'Óseo', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toOseo.body)).toBeVisible();
    await answer(user, toOseo.confirm);
    await waitFor(() => {
      expect(api.moveLesson.mock.calls).toEqual([[L2, B3]]);
    });
  });

  it('a una unidad sin publicar, la lista lo dice y la confirmación avisa que nadie las va a ver', async () => {
    usePreferences.setState({ role: 'admin' });
    const otherPublished = lesson(NEW, 'Excitabilidad', 'published');
    const three = {
      ...TREE,
      blocks: [
        { ...CELULAR, lessons: [...CELULAR.lessons, otherPublished] },
        RENAL,
        { ...OSEO, status: 'draft' },
      ],
    };
    const api = withTree({ getSubject: () => Promise.resolve(ok(three)) });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    const target = bar().getByRole('combobox', { name: many.target });
    expect(
      within(target).getByRole('option', { name: text.move.unitOption('Óseo', 'borrador') }),
    ).toBeInTheDocument();
    expect(within(target).getByRole('option', { name: 'Renal' })).toBeInTheDocument();
    await user.click(pick('Potencial de acción'));
    await sendTo(user, B3);
    await apply(user);
    // Queda otra clase publicada en Celular, así que no se dice que se vacía
    const said = text.move.publishedConfirm(1, 'Celular', 'Óseo', { toUnseen: true });
    const dialog = screen.getByRole('alertdialog', { name: said.title });
    expect(within(dialog).getByText(said.body)).toBeVisible();
    expect(said.body).toContain('nadie la ve');
    expect(said.body).not.toContain('no nota el cambio');
    expect(said.body).not.toContain('sigue publicada');
  });

  it('con el curso escondido la unidad que se vacía ya no se vende, y la confirmación no dice que sigue a la venta', async () => {
    usePreferences.setState({ role: 'admin' });
    const hiddenCourse = { ...TREE, status: 'hidden' };
    const api = withTree({ getSubject: () => Promise.resolve(ok(hiddenCourse)) });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    // Potencial de acción es la única de Celular que ven los alumnos
    await user.click(pick('Potencial de acción'));
    await sendTo(user, B2);
    await apply(user);
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'hidden' });
    const dialog = screen.getByRole('alertdialog', { name: said.title });
    expect(within(dialog).getByText(said.body)).toBeVisible();
    expect(said.body).toContain('la va a ver vacía');
    expect(said.body).not.toContain('a la venta');
    // El editor tampoco dice que se vende
    expect(screen.queryByText(text.subject.unitOnSaleEmpty)).toBeNull();
  });

  it('elegidas de dos unidades pasan juntas, y la confirmación nombra las dos', async () => {
    usePreferences.setState({ role: 'admin' });
    const two = {
      ...TREE,
      blocks: [CELULAR, { ...RENAL, lessons: [lesson(NEW, 'Nefrona', 'published')] }, OSEO],
    };
    const api = withTree({ getSubject: () => Promise.resolve(ok(two)) });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(pick('Potencial de acción'));
    await user.click(pick('Nefrona'));
    await sendTo(user, B3);
    await apply(user);
    const said = text.move.publishedConfirmMany(2, ['Celular', 'Renal'], 'Óseo', {
      emptied: [
        { title: 'Celular', onSale: true },
        { title: 'Renal', onSale: true },
      ],
    });
    expect(within(screen.getByRole('alertdialog')).getByText(said.body)).toBeVisible();
    await answer(user, said.confirm);
    await waitFor(() => {
      expect(api.moveLesson.mock.calls).toEqual([
        [L2, B3],
        [NEW, B3],
      ]);
    });
  });

  it('si lo elegido ya está en esa unidad lo dice y no deja mover', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(pick('Membrana'));
    await sendTo(user, B1);
    expect(bar().getByRole('status')).toHaveTextContent(many.alreadyThere);
    expect(bar().getByRole('button', { name: many.apply })).toBeDisabled();
    expect(api.moveLesson).not.toHaveBeenCalled();
    // Con otra unidad vuelve a decir cuántas van
    await sendTo(user, B2);
    expect(bar().getByRole('status')).toHaveTextContent(many.count(1));
  });

  it('dónde quedan las clases se dice desde el principio, para que la lista no se recorra al marcar', async () => {
    const user = userEvent.setup();
    open(withTree());
    await startMoving(user);
    const before = notes().getAllByText(/./).length;
    expect(notes().getByText(many.toEndNote)).toBeVisible();
    await user.click(pick('Membrana'));
    await sendTo(user, B2);
    expect(notes().getAllByText(/./)).toHaveLength(before);
  });

  it('una unidad publicada sin clases publicadas avisa que se sigue vendiendo', async () => {
    open(withTree());
    // Renal está publicada y vacía. Celular tiene una clase publicada
    expect(await screen.findByText(text.subject.unitOnSaleEmpty)).toBeVisible();
    expect(screen.getAllByText(text.subject.unitOnSaleEmpty)).toHaveLength(1);
    const renal = screen.getByRole('heading', { name: 'Renal' }).closest('li');
    expect(renal).toHaveTextContent(text.subject.unitOnSaleEmpty);
    // Con el curso sin publicar no se vende nada, así que no avisa
    cleanup();
    open(withTree({ getSubject: () => Promise.resolve(ok({ ...TREE, status: 'draft' })) }));
    expect(await screen.findByRole('heading', { name: 'Renal' })).toBeVisible();
    expect(screen.queryByText(text.subject.unitOnSaleEmpty)).toBeNull();
  });

  it('al tocar Listo, el foco regresa a Organizar, que abrió la elección', async () => {
    const user = userEvent.setup();
    open(withTree());
    await startMoving(user);
    await user.click(bar().getByRole('button', { name: many.finish }));
    expect(screen.queryByRole('form', { name: many.button })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.subject.organize })).toHaveFocus();
    });
  });

  it('si la unidad se queda vacía después de mover, el foco se queda en lo que pasó y no vuelve al inicio de la página', async () => {
    const drafts = [lesson(L1, 'Membrana', 'draft'), lesson(L4, 'Músculo', 'draft')];
    let moved = false;
    const api = withTree({
      // El curso tarda en volver a leerse, así los renglones siguen ahí cuando termina de mover
      getSubject: () =>
        moved
          ? new Promise((resolve) => {
              setTimeout(() => {
                resolve(
                  ok({
                    ...TREE,
                    blocks: [
                      { ...CELULAR, lessons: [] },
                      { ...RENAL, lessons: drafts },
                    ],
                  }),
                );
              }, 100);
            })
          : Promise.resolve(ok({ ...TREE, blocks: [{ ...CELULAR, lessons: drafts }, RENAL] })),
      moveLesson: () => {
        moved = true;
        return Promise.resolve(ok(true));
      },
    });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(screen.getByRole('checkbox', { name: many.allOf('Celular') }));
    await sendTo(user, B2);
    await apply(user);
    await waitFor(() => {
      expect(bar().getByRole('status')).toHaveFocus();
    });
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: many.allOf('Renal') })).toBeEnabled();
    });
    expect(bar().getByRole('status')).toHaveFocus();
    expect(bar().getByRole('status')).toHaveTextContent(
      many.done('Renal', ['Membrana', 'Músculo']),
    );
  });

  it('las flechas de reordenar no se llaman subir, que es subir videos', async () => {
    const user = userEvent.setup();
    open(withTree());
    await screen.findByRole('link', { name: bulk.buttonFor('Celular') });
    const named = (role: 'button' | 'link') =>
      screen
        .getAllByRole(role)
        .map((item) => item.getAttribute('aria-label') ?? item.textContent)
        .filter((name) => name.startsWith('Subir'))
        .sort();
    expect(named('link')).toEqual([bulk.buttonFor('Celular'), bulk.buttonFor('Renal')].sort());
    expect(named('button')).toEqual([]);
    await chooseFrom(user, text.subject.organize, text.subject.sort);
    expect(named('button')).toEqual([]);
    expect(screen.getByRole('button', { name: text.moveDown('Membrana') })).toBeVisible();
  });

  it('con una sola unidad no se ofrece', async () => {
    const user = userEvent.setup();
    open(
      withTree({ getSubject: () => Promise.resolve(ok({ ...TREE, blocks: [TREE.blocks[0]] })) }),
    );
    await user.click(await screen.findByRole('button', { name: text.subject.organize }));
    expect(await screen.findByRole('menuitem', { name: text.subject.sort })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: many.button })).toBeNull();
  });
});

describe('Subir varias clases sin conexión', () => {
  it('si al crear no hay conexión y no regresa, se detiene y deja reintentar las que faltan', async () => {
    let calls = 0;
    const api = withTree({
      createLesson: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? ok(NEW) : fail('network'));
      },
    });
    const waits: number[] = [];
    const user = userEvent.setup();
    render(
      <BulkLessonUpload
        api={api}
        subjectId={S1}
        blockId={B1}
        blockTitle="Celular"
        existing={[]}
        onSettled={vi.fn()}
        onActive={vi.fn()}
        onOpenLesson={vi.fn()}
        readDuration={() => Promise.resolve(null)}
        waitToRetry={(attempt) => {
          waits.push(attempt);
          return Promise.resolve(attempt < 1);
        }}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS))),
      ).toBeVisible();
    });
    choose([video('1. Nefrona.mp4'), video('2. Riñón.mp4'), video('3. Asa de Henle.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(3) }));
    expect(
      await screen.findByText(bulk.summary.stopped(text.failed.network), { exact: false }),
    ).toBeVisible();
    // Dos intentos con la segunda y ninguno con la tercera. No se marcan todas como fallidas en un segundo
    expect(waits).toEqual([0, 1]);
    expect(api.createLesson).toHaveBeenCalledTimes(3);
    expect(screen.getByText(bulk.states.skipped)).toBeVisible();
    await user.click(screen.getByRole('button', { name: bulk.retry(2) }));
    expect(titles()).toEqual(['Riñón', 'Asa de Henle']);
  });

  it('el video que cortó la red se reintenta en la misma clase, sin crearla otra vez', async () => {
    let uploads = 0;
    const api = withTree({
      createLesson: () => Promise.resolve(ok(NEW)),
      uploadLessonVideo: (input: { lessonId: string; file: File }) => {
        uploads += 1;
        if (uploads > 1) return Promise.resolve({ ok: true });
        // Se cortó la red más tiempo del que espera la subida, y quedó guardada para seguirla
        keepUpload(input.lessonId, 1, {
          job: 'job-1',
          uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
          name: input.file.name,
          size: input.file.size,
          lastModified: input.file.lastModified,
          sent: 5,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        });
        return Promise.resolve({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
      },
    });
    const user = userEvent.setup();
    const props = {
      api,
      subjectId: S1,
      blockId: B1,
      blockTitle: 'Celular',
      onSettled: vi.fn(),
      onActive: vi.fn(),
      onOpenLesson: vi.fn(),
      readDuration: () => Promise.resolve(null),
      // La red no regresa en esta tanda
      waitToRetry: () => Promise.resolve(false),
    };
    const { rerender } = render(<BulkLessonUpload {...props} existing={[]} />);
    await waitFor(() => {
      expect(
        screen.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS))),
      ).toBeVisible();
    });
    choose([video('1. Nefrona.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    expect(
      await screen.findByText(
        `${bulk.states.uploadFailed(text.lesson.videoFailed.failed)} ${bulk.states.kept}`,
      ),
    ).toBeVisible();
    // El curso se volvió a leer y la unidad ya tiene esa clase
    rerender(<BulkLessonUpload {...props} existing={[{ id: NEW, title: 'Nefrona' }]} />);
    await user.click(screen.getByRole('button', { name: bulk.retry(1) }));
    // No se salta por ya ser clase ni por su nombre. Solo falta su video, y su nombre se cambia desde su editor
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toBeDisabled();
    expect(screen.getByText(bulk.resumes)).toBeVisible();
    expect(screen.queryByText(bulk.alreadyCreated)).toBeNull();
    expect(screen.queryByText(bulk.titleTaken)).toBeNull();
    await user.click(screen.getByRole('button', { name: bulk.startResume(1) }));
    expect(await screen.findByText(bulk.summary.done(1), { exact: false })).toBeVisible();
    expect(api.createLesson).toHaveBeenCalledTimes(1);
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(2);
    expect(api.uploadLessonVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({ lessonId: NEW, part: 1 }),
    );
  });
});

describe('reintentar en la clase que ya estaba', () => {
  /**
   * Una tanda donde el video de «1. Nefrona» se corta por la red y queda guardado, y «2. Riñón» no se crea. Después todo
   * sale bien
   */
  function firstRun() {
    let creates = 0;
    let uploads = 0;
    const api = withTree({
      createLesson: () => {
        creates += 1;
        return Promise.resolve(creates === 1 ? ok(NEW) : creates === 2 ? fail('unknown') : ok(L1));
      },
      uploadLessonVideo: (input: { lessonId: string; file: File }) => {
        uploads += 1;
        if (uploads > 1) return Promise.resolve({ ok: true });
        keepUpload(input.lessonId, 1, {
          job: 'job-1',
          uploadUrl: 'https://video.bunnycdn.com/tusupload/abc',
          name: input.file.name,
          size: input.file.size,
          lastModified: input.file.lastModified,
          sent: 5,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        });
        return Promise.resolve({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
      },
    });
    const props = {
      api,
      subjectId: S1,
      blockId: B1,
      blockTitle: 'Celular',
      onSettled: vi.fn(),
      onActive: vi.fn(),
      onOpenLesson: vi.fn(),
      readDuration: () => Promise.resolve(null),
      waitToRetry: () => Promise.resolve(false),
    };
    return { api, props };
  }

  async function runFirst(
    user: UserEvent,
    props: ReturnType<typeof firstRun>['props'],
    files: File[],
  ) {
    const view = render(<BulkLessonUpload {...props} existing={[]} />);
    await waitFor(() => {
      expect(
        screen.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS))),
      ).toBeVisible();
    });
    choose(files);
    await user.click(screen.getByRole('button', { name: bulk.start(files.length) }));
    expect(
      await screen.findByText(
        `${bulk.states.uploadFailed(text.lesson.videoFailed.failed)} ${bulk.states.kept}`,
      ),
    ).toBeVisible();
    return view;
  }

  it('si el video ya se terminó desde el editor de la clase, no se sube otra vez', async () => {
    const { api, props } = firstRun();
    const user = userEvent.setup();
    const { rerender } = await runFirst(user, props, [video('1. Nefrona.mp4')]);
    // Se abrió la clase, se eligió el mismo archivo y terminó desde ahí. El curso se volvió a leer
    forgetUpload(NEW, 1);
    rerender(<BulkLessonUpload {...props} existing={[{ id: NEW, title: 'Nefrona' }]} />);
    await user.click(screen.getByRole('button', { name: bulk.retry(1) }));
    // Se salta con su motivo y no queda nada que empezar
    expect(screen.getByText(bulk.resumeNotKept)).toBeVisible();
    expect(screen.queryByText(bulk.resumes)).toBeNull();
    expect(screen.getByText(bulk.rejectedCount(1))).toBeVisible();
    expect(screen.queryByRole('button', { name: bulk.startResume(1) })).toBeNull();
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(1);
  });

  it('si la clase se borró antes de reintentar, se salta y las demás se crean sin detener la tanda', async () => {
    const { api, props } = firstRun();
    const user = userEvent.setup();
    const { rerender } = await runFirst(user, props, [
      video('1. Nefrona.mp4'),
      video('2. Riñón.mp4'),
    ]);
    // Se borró la clase Nefrona desde su renglón y el curso se volvió a leer sin ella
    rerender(<BulkLessonUpload {...props} existing={[]} />);
    await user.click(screen.getByRole('button', { name: bulk.retry(2) }));
    expect(screen.getByText(bulk.resumeGone)).toBeVisible();
    // Solo queda la que no se creó, así que empezar es crearla
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    expect(await screen.findByText(bulk.summary.done(1), { exact: false })).toBeVisible();
    expect(api.createLesson).toHaveBeenCalledTimes(3);
    expect(api.createLesson).toHaveBeenLastCalledWith(B1, 'Riñón', '', null);
    // La clase borrada no se vuelve a intentar
    expect(api.uploadLessonVideo).toHaveBeenCalledTimes(2);
    expect(api.uploadLessonVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({ lessonId: L1, part: 1 }),
    );
    expect(
      screen.queryByText(bulk.summary.stopped(text.lesson.videoFailed.forbidden), { exact: false }),
    ).toBeNull();
  });
});

describe('salir a media subida', () => {
  const leavePrevented = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('el navegador pregunta con la lista armada y a media subida, y ya no al terminar', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    await openBulk(api);
    expect(leavePrevented()).toBe(false);
    choose([video('9. SNA.mp4')]);
    expect(leavePrevented()).toBe(true);
    await user.click(screen.getByRole('button', { name: bulk.removeFor('9. SNA.mp4') }));
    expect(leavePrevented()).toBe(false);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    expect(leavePrevented()).toBe(true);
    act(() => {
      held.release();
    });
    await screen.findByText(bulk.summary.done(1), { exact: false });
    // El aviso se quita en el efecto que corre después de pintar el resumen
    await waitFor(() => {
      expect(leavePrevented()).toBe(false);
    });
  });

  it('cambiar de pantalla a media subida dice lo que se pierde, y quedarse no corta la subida', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const router = createMemoryRouter(
      [
        {
          element: (
            <UnsavedChangesArea>
              <Outlet />
              <Link to="/otra">Ir a otra</Link>
            </UnsavedChangesArea>
          ),
          children: [
            { path: UPLOAD_PATH, element: <BulkUploadScreen api={api} /> },
            { path: '/otra', element: <p>Otra pantalla</p> },
          ],
        },
      ],
      { initialEntries: [bulk.path(S1, B1)] },
    );
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    await uploadPanel();
    choose([video('1. Nefrona.mp4'), video('2. Riñón.mp4'), video('3. Asa de Henle.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(3) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    const leave = bulk.leaveRunning(2);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: leave.title });
    expect(within(dialog).getByText(leave.body)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: leave.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(held.reasons).toEqual([]);
    expect(screen.getByRole('button', { name: bulk.cancel })).toBeVisible();
    // Salir de todos modos corta la subida para seguirla después desde su clase
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: leave.leave }),
    );
    expect(await screen.findByText('Otra pantalla')).toBeVisible();
    await waitFor(() => {
      expect(held.reasons).toEqual(['keep-upload']);
    });
  });
});

describe('salir con varias cosas a medias', () => {
  const openInArea = (content: ReactNode) => {
    const router = createMemoryRouter(
      [
        {
          element: (
            <UnsavedChangesArea>
              <Outlet />
              <Link to="/otra">Ir a otra</Link>
            </UnsavedChangesArea>
          ),
          children: [
            { path: '/subir', element: content },
            { path: '/otra', element: <p>Otra pantalla</p> },
          ],
        },
      ],
      { initialEntries: ['/subir'] },
    );
    render(<RouterProvider router={router} />);
  };
  /** Algo escrito sin guardar en la misma pantalla */
  function Typed() {
    const [value, setValue] = useState('');
    useUnsavedChanges(value !== '');
    return (
      <input
        aria-label="Nota"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
    );
  }
  /** Elige los videos en la parte de subir de una unidad, que está dentro de test, y empieza */
  const startIn = async (user: UserEvent, test: string, names: readonly string[]) => {
    const panel = within(await screen.findByTestId(test));
    await waitFor(() => {
      expect(
        panel.getByText(text.lesson.videoLimits(sizeLabel(LIMITS.maxBytes), typesLabel(LIMITS))),
      ).toBeVisible();
    });
    fireEvent.change(panel.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`), {
      target: { files: names.map((name) => video(name)) },
    });
    await user.click(panel.getByRole('button', { name: bulk.start(names.length) }));
  };

  it('con dos subidas a la vez el aviso no cuenta solo las de una', async () => {
    const held = heldUpload();
    let next = 0;
    const api = withTree({
      uploadLessonVideo: held.upload,
      createLesson: () => {
        next += 1;
        return Promise.resolve(ok(`clase-${String(next)}`));
      },
    });
    openInArea(
      <>
        <div data-testid="celular">
          <BulkLessonUpload {...uploadProps(api)} existing={[]} />
        </div>
        <div data-testid="renal">
          <BulkLessonUpload {...uploadProps(api)} blockId={B2} blockTitle="Renal" existing={[]} />
        </div>
      </>,
    );
    const user = userEvent.setup();
    await startIn(user, 'celular', ['1. Nefrona.mp4', '2. Riñón.mp4', '3. Asa de Henle.mp4']);
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    await startIn(user, 'renal', ['1. Filtración.mp4', '2. Túbulo.mp4']);
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(2);
    });
    const leave = text.unsavedSeveral(false, 2);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: leave.title });
    expect(within(dialog).getByText(leave.body)).toBeVisible();
    expect(within(dialog).queryByText(bulk.leaveRunning(2).body)).toBeNull();
  });

  it('con algo escrito sin guardar y una subida, el aviso dice las dos cosas', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    openInArea(
      <>
        <Typed />
        <div data-testid="celular">
          <BulkLessonUpload {...uploadProps(api)} existing={[]} />
        </div>
      </>,
    );
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nota'), 'Algo');
    await startIn(user, 'celular', ['1. Nefrona.mp4']);
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    const leave = text.unsavedSeveral(true, 1);
    await user.click(screen.getByRole('link', { name: 'Ir a otra' }));
    const dialog = await screen.findByRole('alertdialog', { name: leave.title });
    expect(within(dialog).getByText(leave.body)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: leave.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(held.reasons).toEqual([]);
  });
});

describe('Mover varias clases, a medias', () => {
  it('mientras mueve dice en cuál va y no deja cerrar la barra', async () => {
    const pending: ((value: unknown) => void)[] = [];
    const api = withTree({
      moveLesson: () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    });
    const user = userEvent.setup();
    open(api);
    await startMoving(user);
    await user.click(pick('Membrana'));
    await user.click(pick('Músculo'));
    await sendTo(user, B2);
    await apply(user);
    expect(await bar().findByText(many.progress(1, 2))).toBeVisible();
    // No se deshabilita del todo, así el foco no se va al inicio de la página mientras mueve
    const working = bar().getByRole('button', { name: many.working });
    expect(working).toHaveAttribute('aria-disabled', 'true');
    expect(working).toHaveFocus();
    expect(bar().getByRole('button', { name: many.finish })).toBeDisabled();
    // Ni se cambia lo elegido ni la unidad a media mudanza
    expect(pick('Sinapsis')).toBeDisabled();
    expect(bar().getByRole('combobox', { name: many.target })).toBeDisabled();
    act(() => {
      pending[0]?.(ok(true));
    });
    expect(await bar().findByText(many.progress(2, 2))).toBeVisible();
    act(() => {
      pending[1]?.(ok(true));
    });
    expect(await bar().findByText(many.done('Renal', ['Membrana', 'Músculo']))).toBeVisible();
    expect(bar().getByRole('button', { name: many.finish })).toBeEnabled();
  });

  it('una clase abierta con cambios sin guardar no se puede elegir, y al dejarla como estaba sí', async () => {
    const user = userEvent.setup();
    open(withTree());
    await user.click(await lessonRow('Membrana'));
    const title = await screen.findByLabelText(text.lesson.titleLabel);
    await user.type(title, ' plasmática');
    await startMoving(user);
    expect(pick('Membrana')).toBeDisabled();
    expect(notes().getByText(many.busyNote)).toBeVisible();
    expect(pick('Músculo')).toBeEnabled();
    // Lo escrito no se pierde por entrar a mover. Al salir ahí sigue
    await user.click(bar().getByRole('button', { name: many.finish }));
    expect(screen.getByLabelText(text.lesson.titleLabel)).toHaveValue('Membrana plasmática');
    await user.clear(title);
    await user.type(title, 'Membrana');
    await startMoving(user);
    await waitFor(() => {
      expect(pick('Membrana')).toBeEnabled();
    });
    expect(notes().queryByText(many.busyNote)).toBeNull();
  });
});

describe('el tope del nombre de una clase', () => {
  it('es el mismo en la clase nueva, en su editor y en Subir varias clases', async () => {
    const user = userEvent.setup();
    open(withTree());
    // Renal no tiene clases, así que su nombre ya sale pedido
    expect(await screen.findByLabelText(text.subject.newLessonLabel('Renal'))).toHaveAttribute(
      'maxlength',
      String(LESSON_TITLE_MAX),
    );
    await user.click(await lessonRow('Membrana'));
    expect(await screen.findByLabelText(text.lesson.titleLabel)).toHaveAttribute(
      'maxlength',
      String(LESSON_TITLE_MAX),
    );
    cleanup();
    await openBulk(withTree());
    choose([video('9. SNA.mp4')]);
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toHaveAttribute(
      'maxlength',
      String(LESSON_TITLE_MAX),
    );
  });
});

describe('la pantalla de subir varias clases', () => {
  it('se llega desde la unidad, dice el curso y la unidad, y el enlace de arriba regresa al curso', async () => {
    const user = userEvent.setup();
    open(withTree());
    const link = await screen.findByRole('link', { name: bulk.buttonFor('Celular') });
    expect(link).toHaveAttribute('href', bulk.path(S1, B1));
    await user.click(link);
    await uploadPanel();
    expect(screen.getByRole('heading', { level: 1, name: bulk.title })).toBeVisible();
    expect(screen.getByText(bulk.where('Fisiología', 'Celular'))).toBeVisible();
    await user.click(screen.getByRole('link', { name: bulk.backTo('Fisiología') }));
    expect(await lessonRow('Membrana')).toBeVisible();
  });

  it('guarda de qué panel se llegó al curso, al volver y al abrir una clase', async () => {
    const state = { from: 'instructor' };
    const api = withTree({
      createLesson: () => Promise.resolve(ok(L1)),
      uploadLessonVideo: () => Promise.resolve({ ok: false, reason: 'failed', incomplete: true }),
    });
    const router = createMemoryRouter(
      [
        { path: UPLOAD_PATH, element: <BulkUploadScreen api={api} /> },
        { path: PATH, element: <p>El curso</p> },
      ],
      { initialEntries: [{ pathname: bulk.path(S1, B1), state }] },
    );
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    await uploadPanel();
    await user.click(screen.getByRole('link', { name: bulk.backTo('Fisiología') }));
    expect(router.state.location.pathname).toBe(text.subjectPath(S1));
    expect(router.state.location.state).toEqual(state);

    await act(() => router.navigate(-1));
    await uploadPanel();
    choose([video('1. Nefrona.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await user.click(await screen.findByRole('button', { name: bulk.openFor('Nefrona') }));
    await screen.findByText('El curso');
    expect(router.createHref(router.state.location)).toBe(text.lessonPath(S1, L1));
    expect(router.state.location.state).toEqual(state);
  });

  it('a un lado van las clases que ya tiene la unidad, con las que les falta su video', async () => {
    const withVideo = (one: ReturnType<typeof lesson>, hasVideo: boolean) => ({
      ...one,
      hasVideo,
      videoPending: false,
    });
    const tree = {
      ...TREE,
      blocks: [
        {
          ...CELULAR,
          lessons: [
            withVideo(lesson(L1, 'Membrana', 'draft'), false),
            withVideo(lesson(L2, 'Potencial de acción', 'published'), true),
            withVideo(lesson(L3, 'Sinapsis', 'pending'), true),
          ],
        },
        RENAL,
      ],
    };
    await openBulk(withTree({ getSubject: () => Promise.resolve(ok(tree)) }));
    const unit = within(screen.getByRole('complementary', { name: 'Celular' }));
    const row = (title: string) => unit.getByText(title).closest('li');
    expect(unit.getByText(bulk.index.count(3))).toBeVisible();
    expect(row('Membrana')).toHaveTextContent(text.subject.missingVideo);
    expect(row('Potencial de acción')?.textContent).toBe('Potencial de acción');
    expect(row('Sinapsis')).toHaveTextContent(text.statuses.pending);
    expect(unit.getByText(bulk.index.resume)).toBeVisible();
  });

  it('sin los datos de video del servidor no dice que a ninguna le falte', async () => {
    await openBulk(withTree());
    expect(screen.getByRole('complementary', { name: 'Celular' })).toBeVisible();
    expect(screen.queryByText(text.subject.missingVideo)).toBeNull();
  });

  it('una unidad vacía lo dice', async () => {
    openAt(bulk.path(S1, B2), withTree());
    await uploadPanel();
    expect(
      within(screen.getByRole('complementary', { name: 'Renal' })).getByText(bulk.index.empty),
    ).toBeVisible();
  });

  it('si la unidad ya no está en el curso lo dice, y deja volver', async () => {
    openAt(bulk.path(S1, B3), withTree());
    expect(await screen.findByText(bulk.unitGone)).toBeVisible();
    expect(screen.queryByRole('region', { name: bulk.title })).toBeNull();
    expect(screen.getByRole('link', { name: bulk.backTo('Fisiología') })).toHaveAttribute(
      'href',
      text.subjectPath(S1),
    );
  });

  it('si el curso no se pudo leer lo dice y deja reintentar', async () => {
    let calls = 0;
    const api = withTree({
      getSubject: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok(TREE));
      },
    });
    const user = userEvent.setup();
    openAt(bulk.path(S1, B1), api);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed.network);
    expect(screen.getByRole('link', { name: bulk.backToCourse })).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.retry }));
    await uploadPanel();
  });

  it('cuando ya no falta nada lo que sigue es volver al curso, y con algo pendiente es reintentar', async () => {
    let calls = 0;
    const api = withTree({
      createLesson: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('unknown') : ok(`clase-${String(calls)}`));
      },
    });
    const user = userEvent.setup();
    await openBulk(api);
    choose([video('1. Nefrona.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await user.click(await screen.findByRole('button', { name: bulk.retry(1) }));
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await screen.findByText(bulk.summary.done(1), { exact: false });
    const panel = within(screen.getByRole('region', { name: bulk.title }));
    await user.click(panel.getByRole('link', { name: bulk.backToCourse }));
    expect(await lessonRow('Membrana')).toBeVisible();
  });
});
