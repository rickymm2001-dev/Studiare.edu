// @vitest-environment jsdom
// Pasar los videos a Bunny. Reconocer los archivos con la lista, subirlos en fila, reintentar, lo que se revisa a mano y
// el regreso a YouTube. La API es falsa y se porta como el servidor
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VideoMove, VideoMovesApi } from '@/data/admin/videoMoves';
import type { VideoStatusResult } from '@/data/video/videoStatus';
import { videoMovesText as text } from '@/i18n/lanes/videoMoves';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { VideoMovesPanel } from './VideoMovesPanel';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const move = (n: number, patch: Partial<VideoMove> = {}): VideoMove => ({
  jobId: `J${String(n)}`,
  lessonId: `L${String(n)}`,
  part: 1,
  subjectTitle: 'Anatomía',
  blockTitle: 'Tórax',
  lessonTitle: `Clase ${String(n)}`,
  published: true,
  durationSeconds: 600,
  source: 'youtube',
  job: null,
  expectedSeconds: null,
  measuredSeconds: null,
  canRestore: false,
  canYoutube: false,
  lessonSeconds: 600,
  ...patch,
});
const LIST = [
  'Canal de YouTube,Título en YouTube,Enlace,Curso,Estado del curso,Unidad,Clase,Parte,id_clase,id_recurso,segundos',
  'C,Corazón,u1,A,p,T,Clase 1,1,L1,R1,600',
  'C,Pulmón,u2,A,p,T,Clase 2,1,L2,R2,600',
].join('\n');
const video = (name: string) => new File(['x'], name, { type: 'video/mp4' });

/** Una base falsa. Subir deja el video en proceso y preguntar lo pone, como lesson-video-status */
function server(start: VideoMove[]) {
  const state = { moves: start };
  const patch = (lessonId: string, change: Partial<VideoMove>) => {
    state.moves = state.moves.map((item) =>
      item.lessonId === lessonId ? { ...item, ...change } : item,
    );
  };
  const settled: VideoStatusResult = { ok: true, parts: [], checked: true };
  const api = {
    list: vi.fn<VideoMovesApi['list']>(() => Promise.resolve({ ok: true, value: state.moves })),
    upload: vi.fn<VideoMovesApi['upload']>(({ lessonId }) => {
      patch(lessonId, { job: 'processing', expectedSeconds: 600 });
      return Promise.resolve({ ok: true });
    }),
    status: vi.fn<VideoMovesApi['status']>(({ lessonId, action }) => {
      if (action === 'youtube') {
        patch(lessonId, { job: 'reverted', source: 'youtube', canYoutube: false });
      } else if (action === 'restore') patch(lessonId, { job: 'reverted', canRestore: false });
      else if (action === 'cancel') patch(lessonId, { job: null });
      else patch(lessonId, { job: 'live', source: 'bunny', canYoutube: true });
      return Promise.resolve(settled);
    }),
  };
  return api;
}

async function open(api: VideoMovesApi) {
  const user = userEvent.setup();
  render(<VideoMovesPanel api={api} retryDelay={0} />);
  await user.click(screen.getByText(text.title));
  return user;
}
const pick = (label: string, button: string, files: File[]) => {
  fireEvent.change(screen.getByLabelText(`${label} ${button}`), { target: { files } });
};
const rowOf = (n: number) => {
  const cell = screen.getByText(text.lesson(`Clase ${String(n)}`, 1));
  const row = cell.closest('tr');
  if (!row) throw new Error('sin renglón');
  return within(row);
};

describe('VideoMovesPanel', () => {
  it('no pregunta nada hasta abrirse, y sin la migración dice que falta', async () => {
    const api = server([]);
    api.list.mockResolvedValue({ ok: false, reason: 'unavailable' });
    render(<VideoMovesPanel api={api} />);
    expect(api.list).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByText(text.title));
    expect(await screen.findByText(text.unavailable)).toBeVisible();
  });

  it('reconoce los archivos con la lista, los sube en fila y los cambia', async () => {
    const api = server([move(1), move(2), move(3)]);
    const user = await open(api);
    await screen.findByText(text.count(0, 3));
    pick(text.listLabel, text.listChoose, [new File([LIST], 'VIDEOS-PARA-BUNNY.csv')]);
    expect(await screen.findByText(text.listRead(2))).toBeVisible();
    pick(text.filesLabel, text.filesChoose, [
      video('Corazon.mp4'),
      video('Pulmón.mp4'),
      video('vacaciones.mp4'),
    ]);
    expect(await screen.findByText('vacaciones.mp4')).toBeVisible();
    expect(rowOf(1).getByText(text.states.ready('Corazon.mp4'))).toBeVisible();
    expect(rowOf(3).getByText(text.states.youtube)).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.start(2) }));
    expect(await screen.findByText(text.done)).toBeVisible();
    expect(api.upload.mock.calls.map(([input]) => [input.lessonId, input.file.name])).toEqual([
      ['L1', 'Corazon.mp4'],
      ['L2', 'Pulmón.mp4'],
    ]);
    expect(await screen.findByText(text.count(2, 3))).toBeVisible();
    expect(rowOf(1).getByText(text.states.live)).toBeVisible();
    // Regresar a YouTube es de una sola clase
    await user.click(
      screen.getByRole('button', { name: text.youtubeFor(text.lesson('Clase 1', 1)) }),
    );
    expect(await screen.findByText(text.count(1, 3))).toBeVisible();
    expect(rowOf(1).getByText(text.states.reverted)).toBeVisible();
    // Aunque su archivo siga elegido, no se vuelve a subir solo
    expect(screen.getByRole('button', { name: text.start(0) })).toBeDisabled();
  });

  it('reintenta una vez, deja marcado el que no subió y sigue con los demás', async () => {
    const api = server([move(1), move(2)]);
    const good = api.upload.getMockImplementation();
    api.upload.mockImplementation((input) =>
      input.lessonId === 'L1'
        ? Promise.resolve({ ok: false, reason: 'failed', incomplete: true, videoId: 'V1' })
        : (good?.(input) ?? Promise.reject(new Error('sin subida'))),
    );
    const user = await open(api);
    await screen.findByText(text.count(0, 2));
    pick(text.filesLabel, text.filesChoose, [video('Clase 1.mp4'), video('Clase 2.mp4')]);
    await user.click(await screen.findByRole('button', { name: text.start(2) }));
    expect(await screen.findByText(text.done)).toBeVisible();
    expect(api.upload.mock.calls.map(([input]) => input.lessonId)).toEqual(['L1', 'L1', 'L2']);
    expect(rowOf(1).getByText(text.states.uploadFailed)).toBeVisible();
    expect(rowOf(2).getByText(text.states.live)).toBeVisible();
    expect(screen.getByRole('button', { name: text.start(1) })).toBeEnabled();
  });

  it('sin los secretos de Bunny se detiene en el primero', async () => {
    const api = server([move(1), move(2)]);
    api.upload.mockResolvedValue({ ok: false, reason: 'not_configured', incomplete: false });
    const user = await open(api);
    await screen.findByText(text.count(0, 2));
    pick(text.filesLabel, text.filesChoose, [video('Clase 1.mp4'), video('Clase 2.mp4')]);
    await user.click(await screen.findByRole('button', { name: text.start(2) }));
    expect(await screen.findByText(text.blocked.not_configured)).toBeVisible();
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it('un archivo que no se acepta se dice, no se reintenta y se puede cambiar por otro', async () => {
    const api = server([move(1)]);
    api.upload.mockResolvedValueOnce({ ok: false, reason: 'too_large', incomplete: false });
    const user = await open(api);
    await screen.findByText(text.count(0, 1));
    pick(text.filesLabel, text.filesChoose, [video('Clase 1.mp4')]);
    await user.click(await screen.findByRole('button', { name: text.start(1) }));
    expect(await screen.findByText(text.states.rejected)).toBeVisible();
    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: text.start(0) })).toBeDisabled();
    pick(text.chooseFor(text.lesson('Clase 1', 1)), text.choose, [video('ligera.mp4')]);
    await user.click(await screen.findByRole('button', { name: text.start(1) }));
    expect(await screen.findByText(text.states.live)).toBeVisible();
  });

  it('al llegar al tope por hora se detiene y lo que falta queda listo, no fallido', async () => {
    const api = server([move(1), move(2), move(3)]);
    const good = api.upload.getMockImplementation();
    api.upload.mockImplementation((input) =>
      input.lessonId === 'L1'
        ? (good?.(input) ?? Promise.reject(new Error('sin subida')))
        : Promise.resolve({ ok: false, reason: 'rate_limited', incomplete: false }),
    );
    const user = await open(api);
    await screen.findByText(text.count(0, 3));
    pick(text.filesLabel, text.filesChoose, [
      video('Clase 1.mp4'),
      video('Clase 2.mp4'),
      video('Clase 3.mp4'),
    ]);
    await user.click(await screen.findByRole('button', { name: text.start(3) }));
    expect(await screen.findByText(text.blocked.rate_limited)).toBeVisible();
    // Sin reintento del segundo y sin intentar el tercero
    expect(api.upload.mock.calls.map(([input]) => input.lessonId)).toEqual(['L1', 'L2']);
    expect(rowOf(1).getByText(text.states.live)).toBeVisible();
    expect(rowOf(2).getByText(text.states.ready('Clase 2.mp4'))).toBeVisible();
    expect(rowOf(3).getByText(text.states.ready('Clase 3.mp4'))).toBeVisible();
    expect(screen.getByRole('button', { name: text.start(2) })).toBeEnabled();
  });

  it('un archivo elegido a mano en su renglón también se sube', async () => {
    const api = server([move(1)]);
    const user = await open(api);
    await screen.findByText(text.count(0, 1));
    pick(text.chooseFor(text.lesson('Clase 1', 1)), text.choose, [video('otro nombre.mp4')]);
    await user.click(await screen.findByRole('button', { name: text.start(1) }));
    expect(await screen.findByText(text.count(1, 1))).toBeVisible();
  });

  it('una duración que no cuadra espera la decisión de una persona', async () => {
    const api = server([
      move(1, { job: 'review', expectedSeconds: 133_860, measuredSeconds: 1351 }),
    ]);
    const user = await open(api);
    expect(
      await screen.findByText(text.states.review('22 min 31 s', '37 h 11 min 0 s')),
    ).toBeVisible();
    // Solo mirar no lo cambia
    expect(api.status).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', { name: text.confirmFor(text.lesson('Clase 1', 1)) }),
    );
    await waitFor(() => {
      expect(api.status).toHaveBeenCalledWith({
        lessonId: 'L1',
        action: 'confirm',
        part: 1,
        job: 'J1',
      });
    });
    expect(await screen.findByText(text.count(1, 1))).toBeVisible();
  });

  it('marca la clase con una duración imposible y no ofrece poner un video sin duración', async () => {
    const api = server([
      move(1, { durationSeconds: 133_860, lessonSeconds: 133_860 }),
      move(2, { lessonSeconds: 133_860 }),
      move(3, { job: 'review' }),
      move(4),
    ]);
    api.status.mockResolvedValue({ ok: true, parts: [], checked: true });
    const user = await open(api);
    await screen.findByText(text.count(0, 4));
    await user.selectOptions(screen.getByLabelText(text.filterLabel), text.filters.attention);
    const odd = text.oddLength('37 h 11 min 0 s');
    expect(rowOf(1).getByText(odd)).toBeVisible();
    expect(rowOf(2).getByText(odd)).toBeVisible();
    expect(rowOf(3).getByText(text.states.reviewUnknown)).toBeVisible();
    const what = text.lesson('Clase 3', 1);
    expect(screen.queryByRole('button', { name: text.confirmFor(what) })).toBeNull();
    expect(screen.getByRole('button', { name: text.cancelFor(what) })).toBeVisible();
    expect(screen.queryByText(text.lesson('Clase 4', 1))).toBeNull();
  });

  it('con dos de Bunny, después de regresar una vez sigue el botón de YouTube', async () => {
    const api = server([
      move(1, { job: 'live', source: 'bunny', canRestore: true, canYoutube: true }),
    ]);
    const user = await open(api);
    const what = text.lesson('Clase 1', 1);
    await user.click(await screen.findByRole('button', { name: text.restoreFor(what) }));
    expect(await screen.findByText(text.states.reverted)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.restoreFor(what) })).toBeNull();
    await user.click(screen.getByRole('button', { name: text.youtubeFor(what) }));
    await screen.findByText(text.count(0, 1));
    expect(screen.queryByRole('button', { name: text.youtubeFor(what) })).toBeNull();
    expect(api.status.mock.calls.map(([input]) => input.action)).toEqual(['restore', 'youtube']);
  });

  it('un video atorado en proceso se puede dejar, y se puede regresar aunque haya otro en camino', async () => {
    const api = server([
      move(1, { job: 'processing', source: 'bunny', canRestore: true, canYoutube: true }),
    ]);
    // La revisión de cada tanto no cambia nada, Bunny sigue en lo mismo
    api.status.mockResolvedValue({ ok: true, parts: [], checked: true });
    const user = await open(api);
    const what = text.lesson('Clase 1', 1);
    expect(await screen.findByRole('button', { name: text.restoreFor(what) })).toBeVisible();
    expect(screen.getByRole('button', { name: text.youtubeFor(what) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.cancelFor(what) }));
    await waitFor(() => {
      expect(api.status).toHaveBeenCalledWith({
        lessonId: 'L1',
        action: 'cancel',
        part: 1,
        job: 'J1',
      });
    });
  });

  it.each(['waiting', 'failed'] as const)(
    'al abrir revisa lo que quedó en proceso, y si Bunny contesta %s se puede volver a subir',
    async (state) => {
      const api = server([move(1, { job: 'processing' })]);
      api.status.mockResolvedValue({
        ok: true,
        checked: true,
        parts: [
          {
            job: 'J1',
            part: 1,
            state,
            progress: null,
            expectedSeconds: 600,
            measuredSeconds: null,
            canRestore: false,
            canYoutube: false,
          },
        ],
      });
      await open(api);
      expect(await screen.findByText(text.states.uploadFailed)).toBeVisible();
      expect(api.status).toHaveBeenCalledWith({ lessonId: 'L1' });
    },
  );
});
