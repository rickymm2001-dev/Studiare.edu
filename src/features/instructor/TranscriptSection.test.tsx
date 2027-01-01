// @vitest-environment jsdom
// Apartado Transcripción del editor de clase. Subir un VTT, pegar texto, corregir una frase, guardar, publicar y
// explicar los errores de la base con su hint. La API es de mentira y todo el texto es de relleno
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  EditorTranscript,
  TranscriptEditorApi,
  TranscriptEditorResult,
  TranscriptState,
} from '@/data/instructor/transcript';
import { transcriptEditorLaneText as copy } from '@/i18n/lanes/transcriptEditor';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { TranscriptSection } from './TranscriptSection';

const panels = panelsLaneText.instructor;

const LESSON = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const STATE: TranscriptState = {
  source: 'upload',
  corrected: false,
  published: false,
  publishedAt: null,
  updatedAt: '2026-12-10T12:00:00+00:00',
  videoChanged: false,
};
const STORED: EditorTranscript = {
  ...STATE,
  cues: [
    { start: 0, end: 3, text: 'Frase de relleno uno' },
    { start: 3, end: 6, text: 'Frase de relleno dos' },
  ],
};

function fakeApi(initial: EditorTranscript | null, overrides: Partial<TranscriptEditorApi> = {}) {
  let stored = initial;
  const api = {
    get: vi.fn(() => Promise.resolve({ ok: true as const, value: stored })),
    save: vi.fn(
      (
        _lesson: string,
        _part: number,
        cues: readonly { start: number; end: number; text: string }[],
        source: 'upload' | 'edit',
      ) => {
        stored = {
          ...STATE,
          corrected: source === 'edit',
          published: source === 'edit' ? (stored?.published ?? false) : false,
          videoChanged: false,
          cues: cues.map((cue) => ({ ...cue })),
        };
        return Promise.resolve({ ok: true as const, value: stored });
      },
    ),
    publish: vi.fn((_lesson: string, _part: number, value: boolean) => {
      if (stored)
        stored = { ...stored, published: value, videoChanged: value ? false : stored.videoChanged };
      return Promise.resolve({ ok: true as const, value: true });
    }),
    ...overrides,
  };
  return api;
}

afterEach(() => {
  cleanup();
});

const list = () => screen.getByRole('list', { name: copy.listLabel });

describe('Transcripción del editor de clase', () => {
  it('sin transcripción lo dice y permite subir un VTT, revisarlo y guardarlo como borrador', async () => {
    const api = fakeApi(null);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    expect(await screen.findByText(copy.state.none)).toBeVisible();
    const vtt =
      'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Profe>Hola a todos</v>\n\n00:01:05.500 --> 00:01:09.000\nSegunda frase\n';
    const file = new File([vtt], 'clase.vtt', { type: 'text/vtt' });
    fireEvent.change(screen.getByLabelText(copy.fileLabel, { exact: false }), {
      target: { files: [file] },
    });
    expect(await screen.findByText(copy.parsed(2, 0))).toBeVisible();
    expect(within(list()).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByLabelText(copy.textLabel(0))).toHaveValue('Hola a todos');
    expect(screen.getByLabelText(copy.startLabel(1))).toHaveValue('1:05.5');
    fireEvent.click(screen.getByRole('button', { name: copy.saveUpload }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledWith(
        LESSON,
        1,
        [
          { start: 1, end: 4, text: 'Hola a todos' },
          { start: 65.5, end: 69, text: 'Segunda frase' },
        ],
        'upload',
      );
    });
    expect(await screen.findByText(copy.state.draft)).toBeVisible();
    expect(screen.getByText(copy.saved)).toBeVisible();
    expect(screen.getByRole('button', { name: copy.publish })).toBeEnabled();
  });

  it('pegar texto con minutos lo lee en frases', async () => {
    const user = userEvent.setup();
    const api = fakeApi(null);
    render(<TranscriptSection lessonId={LESSON} parts={[]} api={api} />);
    await screen.findByText(copy.state.none);
    await user.type(
      screen.getByLabelText(copy.pasteLabel),
      '0:10 Primera idea{enter}0:20 Segunda idea',
    );
    await user.click(screen.getByRole('button', { name: copy.pasteRead }));
    expect(await screen.findByText(copy.parsed(2, 0))).toBeVisible();
    expect(screen.getByLabelText(copy.startLabel(0))).toHaveValue('0:10');
  });

  it('corregir una frase guarda como corrección y la marca como corregida', async () => {
    const user = userEvent.setup();
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    const field = await screen.findByLabelText(copy.textLabel(1));
    expect(screen.getByText(copy.state.uncorrected)).toBeVisible();
    await user.clear(field);
    await user.type(field, 'Frase corregida');
    // Con cambios sin guardar no se publica
    expect(screen.getByRole('button', { name: copy.publish })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: copy.saveEdit }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledWith(
        LESSON,
        1,
        [
          { start: 0, end: 3, text: 'Frase de relleno uno' },
          { start: 3, end: 6, text: 'Frase corregida' },
        ],
        'edit',
      );
    });
    expect(await screen.findByText(copy.savedEdit)).toBeVisible();
    expect(screen.getByText(copy.state.corrected)).toBeVisible();
  });

  it('una corrección sin guardar avisa antes de salir de la página, y deja de avisar al guardar', async () => {
    /** Lo que hace el navegador al cerrar o recargar. true es que la página pidió confirmar */
    const leavePrevented = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const api = fakeApi(STORED);
    const user = userEvent.setup();
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    const field = await screen.findByLabelText(copy.textLabel(0));
    expect(leavePrevented()).toBe(false);
    await user.type(field, ' corregida');
    expect(screen.getByText(copy.unsaved)).toBeVisible();
    expect(leavePrevented()).toBe(true);
    await user.click(screen.getByRole('button', { name: copy.saveEdit }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(leavePrevented()).toBe(false);
    });
  });

  it('sin cambios se puede marcar como revisada una transcripción sin corregir', async () => {
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    const save = await screen.findByRole('button', { name: copy.saveEdit });
    expect(save).toBeEnabled();
  });

  it('revisa las frases antes de mandar y señala cuál falla', async () => {
    const user = userEvent.setup();
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    const start = await screen.findByLabelText(copy.startLabel(1));
    await user.clear(start);
    await user.type(start, 'abc');
    await user.click(screen.getByRole('button', { name: copy.saveEdit }));
    expect(await screen.findByText(copy.problems.bad_time(1))).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('publica y regresa a borrador', async () => {
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: copy.publish }));
    expect(await screen.findByText(copy.publishedNote)).toBeVisible();
    expect(api.publish).toHaveBeenCalledWith(LESSON, 1, true);
    fireEvent.click(await screen.findByRole('button', { name: copy.unpublish }));
    expect(await screen.findByText(copy.unpublishedNote)).toBeVisible();
    expect(api.publish).toHaveBeenLastCalledWith(LESSON, 1, false);
  });

  it('después de que cambia el video avisa que la transcripción quedó en borrador, y publicarla quita el aviso', async () => {
    const api = fakeApi({ ...STORED, videoChanged: true });
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    expect(await screen.findByText(copy.state.videoChanged)).toBeVisible();
    expect(screen.getByText(copy.state.videoChangedHint)).toBeVisible();
    // La base pone el aviso también al regresar el video anterior, cuando lo cambió otra persona o el reloj de videos, y
    // aunque la transcripción nunca se hubiera publicado. Esta nunca se publicó. El aviso no supone nada de eso
    expect(STORED.published).toBe(false);
    expect(copy.state.videoChanged).not.toMatch(/nuevo/i);
    expect(copy.state.videoChangedHint).not.toMatch(/cambiaste|nuevo|regresó|vuelve a publicar/i);
    // El aviso del video explica por qué está sin corregir, así que no se repite el otro
    expect(screen.queryByText(copy.state.uncorrectedHint)).toBeNull();
    expect(screen.getByText(copy.state.draft)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.publish }));
    expect(await screen.findByText(copy.publishedNote)).toBeVisible();
    expect(screen.queryByText(copy.state.videoChanged)).toBeNull();
    expect(screen.queryByText(copy.state.videoChangedHint)).toBeNull();
    expect(screen.getByText(copy.state.uncorrectedHint)).toBeVisible();
  });

  it('sin el aviso del video no lo enseña', async () => {
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    expect(await screen.findByText(copy.state.uncorrectedHint)).toBeVisible();
    expect(screen.queryByText(copy.state.videoChanged)).toBeNull();
    expect(screen.queryByText(copy.state.videoChangedHint)).toBeNull();
  });

  it('explica el error de la base con su hint', async () => {
    const failed: TranscriptEditorResult<TranscriptState> = {
      ok: false,
      reason: 'invalid',
      hint: 'segment_order',
    };
    const api = fakeApi(STORED, { save: vi.fn(() => Promise.resolve(failed)) });
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: copy.saveEdit }));
    expect(await screen.findByText(copy.hints.segment_order)).toBeVisible();
  });

  it('sin la función en el servidor lo dice sin reintento, y otra falla sí ofrece reintentar', async () => {
    const api = fakeApi(null, {
      get: vi.fn(() => Promise.resolve({ ok: false as const, reason: 'unavailable' as const })),
    });
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={api} />);
    expect(await screen.findByText(copy.failed.unavailable)).toBeVisible();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    cleanup();
    const get = vi
      .fn<TranscriptEditorApi['get']>()
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue({ ok: true, value: STORED });
    const flaky = fakeApi(STORED, { get });
    render(<TranscriptSection lessonId={LESSON} parts={[1]} api={flaky} />);
    fireEvent.click(await screen.findByRole('button', { name: copy.retry }));
    expect(await screen.findByLabelText(copy.textLabel(0))).toHaveValue('Frase de relleno uno');
  });

  it('con varias partes deja elegir cuál y la pide', async () => {
    const api = fakeApi(null);
    render(<TranscriptSection lessonId={LESSON} parts={[2, 1, 2]} api={api} />);
    await screen.findByText(copy.state.none);
    expect(api.get).toHaveBeenCalledWith(LESSON, 1);
    fireEvent.change(screen.getByLabelText(copy.partLabel), { target: { value: '2' } });
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(LESSON, 2);
    });
  });

  it('cambiar de parte con cambios sin guardar pregunta antes, y quedarse no pierde nada', async () => {
    const user = userEvent.setup();
    const api = fakeApi(STORED);
    render(<TranscriptSection lessonId={LESSON} parts={[1, 2]} api={api} />);
    await user.type(await screen.findByLabelText(copy.textLabel(1)), ' corregida');
    const part = screen.getByLabelText(copy.partLabel);
    await user.selectOptions(part, '2');
    expect(await screen.findByText(copy.switchBody)).toBeVisible();
    expect(api.get).not.toHaveBeenCalledWith(LESSON, 2);
    await user.click(screen.getByRole('button', { name: panels.unsaved.stay }));
    expect(part).toHaveValue('1');
    expect(screen.getByLabelText(copy.textLabel(1))).toHaveValue('Frase de relleno dos corregida');
    await user.selectOptions(part, '2');
    await user.click(await screen.findByRole('button', { name: copy.switchLeave }));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(LESSON, 2);
    });
    // La otra parte llega sin cambios, así que regresar no pregunta
    await screen.findByLabelText(copy.textLabel(1));
    await user.selectOptions(part, '1');
    expect(part).toHaveValue('1');
    expect(screen.queryByText(copy.switchBody)).toBeNull();
  });
});
