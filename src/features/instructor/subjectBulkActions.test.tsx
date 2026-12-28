// @vitest-environment jsdom
// Subir varias clases y mover varias clases desde la página del curso, con una API falsa. Los videos son archivos de
// relleno con los nombres reales de un curso grabado en Teams, y el curso es de prueba
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { fail, fakeApi, ok } from '@/data/instructor/fakeApi';
import type { InstructorApi } from '@/data/instructor/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { forgetUpload, keepUpload } from '@/data/video/uploadMemory';
import { sizeLabel, typesLabel } from '@/data/video/videoLimits';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { BulkLessonUpload } from './BulkLessonUpload';
import { LESSON_TITLE_MAX } from './lessonLimits';
import { SubjectEditorScreen } from './SubjectEditorScreen';
import { UnsavedChangesArea } from './unsavedChanges';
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
    const api = withTree();
    open(api);
    await openBulk(user);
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
    open(withTree());
    await openBulk(user);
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
    // Abrir la clase que quedó sin video la abre en su renglón, para subirlo desde su editor
    await user.click(screen.getByRole('button', { name: bulk.openFor('Membrana plasmática') }));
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
    // A media subida no se esconde la lista
    expect(screen.getByRole('button', { name: bulk.buttonFor('Celular') })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: bulk.cancel }));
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

  it('vuelve a leer el curso en cuanto crea la clase, y mientras sube su video su renglón no se abre, no se mueve ni se envía', async () => {
    let created = false;
    const held = heldUpload();
    const withNew = {
      ...TREE,
      blocks: [{ ...CELULAR, lessons: [...CELULAR.lessons, lesson(NEW, 'SNA', 'draft')] }, RENAL],
    };
    const api = withTree({
      getSubject: () => Promise.resolve(ok(created ? withNew : TREE)),
      createLesson: () => {
        created = true;
        return Promise.resolve(ok(NEW));
      },
      uploadLessonVideo: held.upload,
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    // La clase ya está en la unidad aunque su video siga subiendo, y dice por qué no se puede tocar
    const row = await screen.findByRole('button', { name: /^SNA/ });
    expect(held.upload).toHaveBeenCalledTimes(1);
    expect(row).toHaveTextContent(bulk.rowBusy);
    // Reordenar la unidad manda la lista completa, con la clase nueva, que es la única que acepta la base
    await user.click(screen.getByRole('button', { name: text.moveDown('Membrana') }));
    await waitFor(() => {
      expect(api.reorder).toHaveBeenCalledWith('lesson', B1, [L2, L1, L3, L4, NEW]);
    });
    // No se envía, no se mueve ni se abre su editor, que ofrecería seguir esa misma subida
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.submitFor('SNA') })).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: text.move.lessonFor('SNA') })).toBeDisabled();
    expect(screen.getByRole('button', { name: text.moveDown('SNA') })).toBeDisabled();
    await user.click(row);
    expect(screen.getByText(bulk.rowBusyBody)).toBeVisible();
    expect(screen.queryByLabelText(text.lesson.titleLabel)).toBeNull();
    // Tampoco se elige para moverla con otras ni entra en Enviar todo
    await user.click(screen.getByRole('button', { name: many.buttonFor('Celular') }));
    expect(screen.getByRole('checkbox', { name: many.pick('SNA') })).toBeDisabled();
    expect(screen.getByText(many.bulkNote)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.submitAll.button }));
    expect(screen.getByText(text.submitAll.body(2, 0, false))).toBeVisible();

    act(() => {
      held.release();
    });
    expect(await screen.findByText(bulk.summary.done(1), { exact: false })).toBeVisible();
    expect(screen.getByRole('button', { name: /^SNA/ })).not.toHaveTextContent(bulk.rowBusy);
    // La base cuenta el video hasta que se procesa. Mientras tanto no dice que la clase está vacía
    expect(screen.getByRole('button', { name: /^SNA/ })).toHaveTextContent(bulk.rowProcessing);
    expect(screen.getByRole('button', { name: text.submitFor('SNA') })).toBeEnabled();
    // Su editor ya se monta, porque ya no hay subida que cortar
    expect(await screen.findByLabelText(text.lesson.titleLabel)).toBeInTheDocument();
  });

  it('un video cuyo nombre ya tiene una clase de la unidad se salta, salvo que se le cambie el nombre', async () => {
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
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
    open(api);
    await openBulk(user);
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
    const user = userEvent.setup();
    open(withTree());
    await openBulk(user);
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
    open(withTree());
    await openBulk(user);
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
    const user = userEvent.setup();
    open(withTree());
    await openBulk(user);
    choose([video('7. Clase vacía.mp4', 0), video('8. Clase buena.mp4')]);
    expect(screen.getByText(bulk.rowFile('7. Clase vacía.mp4', '0 MB'))).toBeVisible();
    expect(screen.getByText(bulk.rejected(bulk.emptyFile))).toBeVisible();
    expect(screen.getByRole('button', { name: bulk.start(1) })).toBeEnabled();
  });

  it('los avisos de cada renglón describen su nombre y su botón de quitar, y al elegir se anuncia cuántos quedaron', async () => {
    const user = userEvent.setup();
    open(withTree());
    const panel = await openBulk(user);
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
    open(api);
    await openBulk(user);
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
    open(api);
    await openBulk(user);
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
    // Junto a Cancelar todo se ve en qué clase va y cuánto lleva, sin repetirlo en voz alta
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    act(() => {
      held.progress(40, 100);
    });
    const now = screen.getByText(bulk.now('SNA', bulk.states.uploading(40)));
    expect(now).toBeVisible();
    expect(now.closest('[role="status"]')).toBeNull();

    act(() => {
      held.release();
    });
    // El resumen queda al pie, después de la lista, y recibe el foco
    const summary = await screen.findByText(bulk.summary.done(1), { exact: false });
    expect(summary.closest('[tabindex="-1"]')).toHaveFocus();
    const list = screen.getByRole('list', { name: bulk.listLabel('Celular') });
    expect(list.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: bulk.again }));
    expect(screen.getByLabelText(`${bulk.filesLabel} ${bulk.choose}`)).toHaveFocus();
  });

  it('si se corta la conexión a media subida lo dice, en vez de dejar el avance congelado', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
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
    // En el renglón y junto a Cancelar todo, que es lo que se ve en el teléfono
    expect(screen.getByText(bulk.states.reconnecting(41, 20))).toBeVisible();
    expect(screen.getByText(bulk.now('SNA', bulk.states.reconnecting(41, 20)))).toBeVisible();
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
    expect(await screen.findByRole('button', { name: /^Membrana/ })).toHaveTextContent(
      bulk.rowKept,
    );
    expect(screen.getByRole('button', { name: /^Músculo/ })).toHaveTextContent(
      text.subject.lessonMeta(0, 0),
    );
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
    await user.click(await screen.findByRole('button', { name: /^Membrana/ }));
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
    const row = () => screen.getByRole('button', { name: /^Membrana/ });
    expect(row()).not.toHaveTextContent(bulk.rowKept);
    expect(row()).toHaveTextContent(text.subject.lessonMeta(0, 0));
    // Si se corta y queda guardada para seguirla, ahora sí lo dice
    act(() => {
      finish?.({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' });
    });
    await waitFor(() => {
      expect(row()).toHaveTextContent(bulk.rowKept);
    });
  });

  it('al terminar no le quita el foco a quien está escribiendo en otra parte de la página', async () => {
    const held = heldUpload();
    const api = withTree({ uploadLessonVideo: held.upload });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    const other = screen.getByLabelText(text.subject.newLessonLabel('Renal'));
    await user.click(other);
    act(() => {
      held.release();
    });
    await screen.findByText(bulk.summary.done(1), { exact: false });
    expect(other).toHaveFocus();
  });

  it('a media subida no se puede borrar la unidad, y al cancelar sí', async () => {
    const held = heldUpload();
    const draft = { ...TREE, blocks: [{ ...CELULAR, status: 'draft' }, RENAL] };
    const api = withTree({
      getSubject: () => Promise.resolve(ok(draft)),
      uploadLessonVideo: held.upload,
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
    choose([video('9. SNA.mp4')]);
    await user.click(screen.getByRole('button', { name: bulk.start(1) }));
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole('button', { name: text.subject.blockEdit('Celular') }));
    expect(screen.getByRole('button', { name: text.deleteFor('Celular') })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: bulk.cancel }));
    expect(await screen.findByText(bulk.summary.cancelled, { exact: false })).toBeVisible();
    expect(held.reasons).toEqual(['keep-upload']);
    expect(screen.getByRole('button', { name: text.deleteFor('Celular') })).toBeEnabled();
  });

  it('si la subida de videos no está disponible, lo explica en vez de dejar elegir', async () => {
    const api = withTree({
      uploadLessonVideo: () =>
        Promise.resolve({ ok: false, reason: 'not_configured', incomplete: false }),
    });
    const user = userEvent.setup();
    open(api);
    await openBulk(user);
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
    // Se vuelve a leer el curso y se sigue eligiendo para la siguiente tanda, sin nada marcado y sin perder el foco. El
    // estado del panel, que recibe el foco, dice lo que pasó y no pide marcar clases como si nada hubiera pasado
    await waitFor(() => {
      expect(api.getSubject.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    const said = many.partial(
      'Renal',
      ['Membrana', 'Músculo'],
      [{ title: 'Sinapsis', why: text.hints.published_move as string }],
    );
    expect(group().getByRole('status')).toHaveTextContent(said);
    await waitFor(() => {
      expect(group().getByRole('status')).toHaveFocus();
    });
    expect(group().queryByText(many.count(0))).toBeNull();
    expect(pick('Sinapsis')).not.toBeChecked();
    // Al marcar otra clase ya dice cuántas van
    await user.click(pick('Sinapsis'));
    expect(group().getByRole('status')).toHaveTextContent(many.count(1));
  });

  it('al abrir lleva el foco a la primera casilla que se puede marcar', async () => {
    const user = userEvent.setup();
    open(withTree());
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    expect(pick('Membrana')).toHaveFocus();
    // Sin ninguna que se pueda elegir en ese momento, al estado del panel, que dice que ahora no hay ninguna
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
    await user.click(await screen.findByRole('button', { name: /^Membrana/ }));
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' plasmática');
    await user.click(screen.getByRole('button', { name: many.buttonFor('Celular') }));
    expect(group().getByText(many.noneChoosable)).toHaveFocus();
    expect(group().queryByText(many.count(0))).toBeNull();
    expect(group().getByText(many.busyNote)).toBeVisible();
  });

  it('al instructor no se le ofrece en una unidad donde todas las clases ya están publicadas', async () => {
    const published = {
      ...TREE,
      blocks: [{ ...CELULAR, lessons: [lesson(L2, 'Potencial de acción', 'published')] }, RENAL],
    };
    open(withTree({ getSubject: () => Promise.resolve(ok(published)) }));
    expect(await screen.findByRole('button', { name: bulk.buttonFor('Celular') })).toBeVisible();
    expect(screen.queryByRole('button', { name: many.buttonFor('Celular') })).toBeNull();
    // El administrador sí la puede mover
    cleanup();
    usePreferences.setState({ role: 'admin' });
    open(withTree({ getSubject: () => Promise.resolve(ok(published)) }));
    expect(await screen.findByRole('button', { name: many.buttonFor('Celular') })).toBeVisible();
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
    const said = many.done('Renal', ['Membrana', 'Sinapsis', 'Músculo']);
    // Arriba, en el aviso de la página, y en el estado del panel
    expect((await screen.findAllByText(said)).length).toBe(2);
    expect(api.moveLesson).toHaveBeenCalledTimes(3);
    // Con más de tres dice cuántas y no cuáles, para que el aviso de arriba no tape la lista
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
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(pick('Membrana'));
    await user.click(pick('Músculo'));
    await user.click(group().getByRole('button', { name: many.apply }));
    expect(await screen.findByText(text.move.updateNeeded)).toBeVisible();
    expect(api.moveLesson).toHaveBeenCalledTimes(1);
    // Nada se movió, así que sigue eligiendo
    expect(group().getByText(many.count(2))).toBeVisible();
  });

  it('el administrador también elige las publicadas, y confirma antes de moverlas', async () => {
    usePreferences.setState({ role: 'admin' });
    const api = withTree();
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    expect(pick('Potencial de acción')).toBeEnabled();
    expect(screen.queryByText(text.move.publishedNote)).toBeNull();
    await user.click(pick('Membrana'));
    await user.click(pick('Potencial de acción'));
    await user.click(group().getByRole('button', { name: many.apply }));
    // Dice cuántas ya ven los alumnos y qué cambia para quien compró cada unidad. Celular se queda sin ninguna clase que
    // vean los alumnos y sigue a la venta, y también lo dice
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(said.body).toContain('sigue publicada y a la venta');
    const dialog = screen.getByRole('alertdialog', { name: said.title });
    expect(within(dialog).getByText(said.body)).toBeVisible();
    expect(dialog).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: text.cancel }));
    expect(api.moveLesson).not.toHaveBeenCalled();
    await user.click(group().getByRole('button', { name: many.apply }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: said.confirm }),
    );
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
    await user.click(
      await screen.findByRole('button', { name: text.move.lessonFor('Potencial de acción') }),
    );
    const form = within(
      screen.getByRole('form', { name: text.move.lessonGroup('Potencial de acción') }),
    );
    await user.selectOptions(form.getByRole('combobox', { name: text.move.unitLabel }), B2);
    await user.click(form.getByRole('button', { name: text.move.apply }));
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    await user.click(
      within(screen.getByRole('alertdialog', { name: said.title })).getByRole('button', {
        name: said.confirm,
      }),
    );
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L2, B2);
    });

    // Una en borrador no la ve ningún alumno, así que pasa sin preguntar
    await user.click(screen.getByRole('button', { name: text.move.lessonFor('Membrana') }));
    const draft = within(screen.getByRole('form', { name: text.move.lessonGroup('Membrana') }));
    await user.selectOptions(draft.getByRole('combobox', { name: text.move.unitLabel }), B2);
    await user.click(draft.getByRole('button', { name: text.move.apply }));
    await waitFor(() => {
      expect(api.moveLesson).toHaveBeenCalledWith(L1, B2);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('si la unidad se queda sin clases la elección se cierra, y no vuelve a salir abierta sola', async () => {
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
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(group().getByRole('button', { name: many.all }));
    await user.click(group().getByRole('button', { name: many.apply }));
    expect(await screen.findByText(many.done('Renal', ['Membrana', 'Músculo']))).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: many.group('Celular') })).toBeNull();
    });
    // Llega una clase nueva a la unidad vacía
    await user.click(screen.getByRole('button', { name: text.subject.newLessonFor('Celular') }));
    await user.type(
      screen.getByLabelText(text.subject.newLessonLabel('Celular')),
      'Nefrona{Enter}',
    );
    const button = await screen.findByRole('button', { name: many.buttonFor('Celular') });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('form', { name: many.group('Celular') })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('la confirmación del administrador mueve lo que dice, y se cierra si cambia la unidad o lo elegido', async () => {
    usePreferences.setState({ role: 'admin' });
    const three = { ...TREE, blocks: [CELULAR, RENAL, OSEO] };
    const api = withTree({ getSubject: () => Promise.resolve(ok(three)) });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(pick('Potencial de acción'));
    await user.click(group().getByRole('button', { name: many.apply }));
    const toRenal = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toRenal.body)).toBeVisible();
    // Con la confirmación abierta se cambia la unidad. Ya no dice a dónde irían, así que se cierra
    await user.selectOptions(group().getByRole('combobox', { name: many.target }), B3);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(group().getByRole('button', { name: many.apply }));
    const toOseo = text.move.publishedConfirm(1, 'Celular', 'Óseo', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toOseo.body)).toBeVisible();
    // Y si cambia lo elegido, también
    await user.click(pick('Membrana'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.moveLesson).not.toHaveBeenCalled();
    await user.click(group().getByRole('button', { name: many.apply }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: toOseo.confirm }),
    );
    await waitFor(() => {
      expect(api.moveLesson.mock.calls).toEqual([
        [L1, B3],
        [L2, B3],
      ]);
    });
  });

  it('al mover una sola clase publicada, la confirmación se cierra si cambia la unidad y mueve a la que dice', async () => {
    usePreferences.setState({ role: 'admin' });
    const three = { ...TREE, blocks: [CELULAR, RENAL, OSEO] };
    const api = withTree({ getSubject: () => Promise.resolve(ok(three)) });
    const user = userEvent.setup();
    open(api);
    await user.click(
      await screen.findByRole('button', { name: text.move.lessonFor('Potencial de acción') }),
    );
    const form = within(
      screen.getByRole('form', { name: text.move.lessonGroup('Potencial de acción') }),
    );
    const unit = form.getByRole('combobox', { name: text.move.unitLabel });
    await user.selectOptions(unit, B2);
    await user.click(form.getByRole('button', { name: text.move.apply }));
    const toRenal = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'published' });
    expect(within(screen.getByRole('alertdialog')).getByText(toRenal.body)).toBeVisible();
    await user.selectOptions(unit, B3);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(form.getByRole('button', { name: text.move.apply }));
    const toOseo = text.move.publishedConfirm(1, 'Celular', 'Óseo', { emptied: 'published' });
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: toOseo.confirm }),
    );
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
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    const target = group().getByRole('combobox', { name: many.target });
    expect(
      within(target).getByRole('option', { name: text.move.unitOption('Óseo', 'borrador') }),
    ).toBeInTheDocument();
    expect(within(target).getByRole('option', { name: 'Renal' })).toBeInTheDocument();
    await user.click(pick('Potencial de acción'));
    await user.selectOptions(target, B3);
    await user.click(group().getByRole('button', { name: many.apply }));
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
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    // Potencial de acción es la única de Celular que ven los alumnos
    await user.click(pick('Potencial de acción'));
    await user.click(group().getByRole('button', { name: many.apply }));
    const said = text.move.publishedConfirm(1, 'Celular', 'Renal', { emptied: 'hidden' });
    const dialog = screen.getByRole('alertdialog', { name: said.title });
    expect(within(dialog).getByText(said.body)).toBeVisible();
    expect(said.body).toContain('la va a ver vacía');
    expect(said.body).not.toContain('a la venta');
    // El editor tampoco dice que se vende
    expect(screen.queryByText(text.subject.unitOnSaleEmpty)).toBeNull();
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

  it('al cancelar, el foco regresa al botón que abrió la elección', async () => {
    const user = userEvent.setup();
    open(withTree());
    const button = await screen.findByRole('button', { name: many.buttonFor('Celular') });
    await user.click(button);
    await user.click(group().getByRole('button', { name: text.cancel }));
    expect(screen.queryByRole('form', { name: many.group('Celular') })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: many.buttonFor('Celular') })).toHaveFocus();
    });
  });

  it('si la unidad se queda vacía después de mover, el foco pasa al título de la unidad', async () => {
    const drafts = [lesson(L1, 'Membrana', 'draft'), lesson(L4, 'Músculo', 'draft')];
    let moved = false;
    const api = withTree({
      // El curso tarda en volver a leerse, así el panel sigue ahí cuando termina de mover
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
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(group().getByRole('button', { name: many.all }));
    await user.click(group().getByRole('button', { name: many.apply }));
    await waitFor(() => {
      expect(group().getByRole('status')).toHaveFocus();
    });
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: many.group('Celular') })).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Celular' })).toHaveFocus();
    });
  });

  it('las flechas de reordenar no se llaman subir, que es subir videos', async () => {
    open(withTree());
    await screen.findByRole('button', { name: bulk.buttonFor('Celular') });
    const named = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
      .filter((name) => name.startsWith('Subir'));
    expect(named.sort()).toEqual([bulk.buttonFor('Celular'), bulk.buttonFor('Renal')].sort());
    expect(screen.getByRole('button', { name: text.moveDown('Membrana') })).toBeVisible();
  });

  it('con una sola unidad no se ofrece', async () => {
    open(
      withTree({ getSubject: () => Promise.resolve(ok({ ...TREE, blocks: [TREE.blocks[0]] })) }),
    );
    expect(await screen.findByRole('button', { name: bulk.buttonFor('Celular') })).toBeVisible();
    expect(screen.queryByRole('button', { name: many.buttonFor('Celular') })).toBeNull();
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
        onRunning={vi.fn()}
        onActive={vi.fn()}
        onUploaded={vi.fn()}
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
      onRunning: vi.fn(),
      onActive: vi.fn(),
      onUploaded: vi.fn(),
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
      onRunning: vi.fn(),
      onActive: vi.fn(),
      onUploaded: vi.fn(),
      onOpenLesson: vi.fn(),
      readDuration: () => Promise.resolve(null),
      waitToRetry: () => Promise.resolve(false),
    };
    return { api, props };
  }

  async function runFirst(
    user: ReturnType<typeof userEvent.setup>,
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
    open(api);
    await openBulk(user);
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
            { path: PATH, element: <SubjectEditorScreen api={api} /> },
            { path: '/otra', element: <p>Otra pantalla</p> },
          ],
        },
      ],
      { initialEntries: [text.subjectPath(S1)] },
    );
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    await openBulk(user);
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
  const openInArea = (api: InstructorApi) => {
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
            { path: PATH, element: <SubjectEditorScreen api={api} /> },
            { path: '/otra', element: <p>Otra pantalla</p> },
          ],
        },
      ],
      { initialEntries: [text.subjectPath(S1)] },
    );
    render(<RouterProvider router={router} />);
  };
  /** Abre Subir varias clases en la unidad, elige los videos y empieza */
  const startIn = async (
    user: ReturnType<typeof userEvent.setup>,
    unit: string,
    names: readonly string[],
  ) => {
    await user.click(await screen.findByRole('button', { name: bulk.buttonFor(unit) }));
    const panel = within(
      screen
        .getAllByRole('region', { name: bulk.title })
        .find((region) => within(region).queryByRole('list') === null) ?? document.body,
    );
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
    openInArea(api);
    const user = userEvent.setup();
    await startIn(user, 'Celular', ['1. Nefrona.mp4', '2. Riñón.mp4', '3. Asa de Henle.mp4']);
    await waitFor(() => {
      expect(held.upload).toHaveBeenCalledTimes(1);
    });
    await startIn(user, 'Renal', ['1. Filtración.mp4', '2. Túbulo.mp4']);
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
    openInArea(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Membrana/ }));
    await user.type(await screen.findByLabelText(text.lesson.titleLabel), ' plasmática');
    await startIn(user, 'Celular', ['1. Nefrona.mp4']);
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
  const group = () => within(screen.getByRole('form', { name: many.group('Celular') }));
  const pick = (title: string) => screen.getByRole('checkbox', { name: many.pick(title) });

  it('mientras mueve dice en cuál va y no deja cerrar el panel', async () => {
    const pending: ((value: unknown) => void)[] = [];
    const api = withTree({
      moveLesson: () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    });
    const user = userEvent.setup();
    open(api);
    await user.click(await screen.findByRole('button', { name: many.buttonFor('Celular') }));
    await user.click(pick('Membrana'));
    await user.click(pick('Músculo'));
    await user.click(group().getByRole('button', { name: many.apply }));
    expect(await group().findByText(many.progress(1, 2))).toBeVisible();
    // No se deshabilita del todo, así el foco no se va al inicio de la página mientras mueve
    const working = group().getByRole('button', { name: many.working });
    expect(working).toHaveAttribute('aria-disabled', 'true');
    expect(working).toHaveFocus();
    expect(group().getByRole('button', { name: text.cancel })).toBeDisabled();
    expect(screen.getByRole('button', { name: many.buttonFor('Celular') })).toBeDisabled();
    act(() => {
      pending[0]?.(ok(true));
    });
    expect(await group().findByText(many.progress(2, 2))).toBeVisible();
    act(() => {
      pending[1]?.(ok(true));
    });
    expect(await group().findByText(many.done('Renal', ['Membrana', 'Músculo']))).toBeVisible();
    expect(screen.getByRole('button', { name: many.buttonFor('Celular') })).toBeEnabled();
  });

  it('una clase abierta con cambios sin guardar no se puede elegir, y al dejarla como estaba sí', async () => {
    const user = userEvent.setup();
    open(withTree());
    await user.click(await screen.findByRole('button', { name: /^Membrana/ }));
    const title = await screen.findByLabelText(text.lesson.titleLabel);
    await user.type(title, ' plasmática');
    await user.click(screen.getByRole('button', { name: many.buttonFor('Celular') }));
    expect(pick('Membrana')).toBeDisabled();
    expect(group().getByText(many.busyNote)).toBeVisible();
    expect(pick('Músculo')).toBeEnabled();
    await user.clear(title);
    await user.type(title, 'Membrana');
    await waitFor(() => {
      expect(pick('Membrana')).toBeEnabled();
    });
    expect(group().queryByText(many.busyNote)).toBeNull();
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
    await user.click(screen.getByRole('button', { name: /^Membrana/ }));
    expect(await screen.findByLabelText(text.lesson.titleLabel)).toHaveAttribute(
      'maxlength',
      String(LESSON_TITLE_MAX),
    );
    await openBulk(user);
    choose([video('9. SNA.mp4')]);
    expect(screen.getByRole('textbox', { name: bulk.rowLabel(1) })).toHaveAttribute(
      'maxlength',
      String(LESSON_TITLE_MAX),
    );
  });
});
