// @vitest-environment jsdom
// Pestaña Transcripción. Las frases, su minuto, el salto del video, el resalte de lo que suena, la búsqueda, los
// estados y mandar una frase a apuntes o a tarjeta con su minuto. Usa una base real en memoria y un reproductor de
// mentira que se registra en el reloj de la clase como el de verdad. Todo el texto es de relleno
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreferences, DEFAULT_PREFERENCES } from '@/app/preferences';
import type { LessonTranscriptResult } from '@/data/catalog/lessonTranscript';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import { makeUser } from '@/data/testing/fixtures';
import {
  ensureLessonOutline,
  lessonStudyIds,
  type LessonContext,
} from '@/data/usecases/lessonStudy';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import {
  LessonClockProvider,
  useLessonClockSource,
  type LessonClockSource,
} from '@/features/video/useLessonClock';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import type { ReadySession } from '../shared/RequireSession';
import { LessonTranscriptPanel } from './LessonTranscriptPanel';

vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve(null),
}));

vi.setConfig({ testTimeout: 30_000 });

const text = lessonLaneText.transcript;
const USER = makeUser();
const SESSION = { status: 'ready', user: USER, isDemo: false } as unknown as ReadySession;
const CTX: LessonContext = {
  lessonId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  blockId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
  courseTitle: 'Bloque de prueba',
  lessonTitle: 'Clase de prueba',
  subjectName: 'Materia de prueba',
};

const SEGMENTS = [
  { id: '1-0', start: 0, end: 4, text: 'Bienvenidos a la clase de relleno' },
  { id: '1-1', start: 4, end: 9, text: 'El riñón filtra la sangre' },
  { id: '1-2', start: 75, end: 80, text: 'La nefrona es la unidad funcional' },
];

const ready = (corrected = true): LessonTranscriptResult => ({
  ok: true,
  corrected,
  segments: SEGMENTS,
});

const player = { source: null as LessonClockSource | null, seek: vi.fn() };
const scrollBy = vi.fn();
let captured: DataApi | undefined;

function FakePlayer() {
  const source = useLessonClockSource();
  useEffect(() => {
    player.source = source;
    const detach = source?.attach({ seek: player.seek });
    return () => {
      detach?.();
      player.source = null;
    };
  }, [source]);
  return null;
}

function Seeded({ children }: { children: ReactNode }) {
  const api = useDataApi();
  const started = useRef(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    captured = api;
    void api.repos.users.put(USER).then(() => {
      setDone(true);
    });
  }, [api]);
  return done ? <>{children}</> : null;
}

const openTools = { load: () => Promise.resolve(null), storage: null };
const closedTools = {
  load: () => Promise.resolve({ ok: true as const, access: [] }),
  storage: null,
};

function renderPanel(
  load: (lessonId: string, part: number) => Promise<LessonTranscriptResult>,
  tools: typeof openTools | typeof closedTools = openTools,
) {
  usePreferences.setState({ sessionUserId: USER.id });
  return render(
    <DataProvider kind="real">
      <Seeded>
        <MemoryRouter>
          <LessonClockProvider>
            <FakePlayer />
            <LessonTranscriptPanel
              session={SESSION}
              context={CTX}
              part={1}
              load={load}
              toolsOptions={tools}
            />
          </LessonClockProvider>
        </MemoryRouter>
      </Seeded>
    </DataProvider>,
  );
}

const list = () => screen.getByRole('list', { name: text.listLabel });

beforeEach(() => {
  player.seek.mockReset();
  scrollBy.mockReset();
  window.scrollBy = scrollBy;
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await captured?.deleteAllData?.();
  captured = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('Lista de frases', () => {
  it('pide la parte, lista cada frase con su minuto y avisa que no está corregida', async () => {
    const load = vi.fn(() => Promise.resolve(ready(false)));
    renderPanel(load);
    expect(await screen.findByText(text.uncorrected)).toBeVisible();
    expect(load).toHaveBeenCalledWith(CTX.lessonId, 1);
    expect(within(list()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: text.goTo('1:15') })).toBeVisible();
  });

  it('corregida no lleva el aviso', async () => {
    renderPanel(() => Promise.resolve(ready(true)));
    await screen.findByRole('list', { name: text.listLabel });
    expect(screen.queryByText(text.uncorrected)).toBeNull();
  });

  it('el minuto lleva el video a ese punto con el reloj de la clase', async () => {
    renderPanel(() => Promise.resolve(ready()));
    fireEvent.click(await screen.findByRole('button', { name: text.goTo('1:15') }));
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 75 });
    fireEvent.click(screen.getByText('El riñón filtra la sangre'));
    expect(player.seek).toHaveBeenLastCalledWith({ part: 1, seconds: 4 });
  });

  it('resalta la frase que suena y ofrece volver a ella', async () => {
    renderPanel(() => Promise.resolve(ready()));
    await screen.findByRole('list', { name: text.listLabel });
    act(() => {
      player.source?.publish({ part: 1, seconds: 6 });
    });
    await waitFor(() => {
      expect(screen.getByText('El riñón filtra la sangre').closest('li')).toHaveAttribute(
        'aria-current',
        'true',
      );
    });
    // En jsdom nada queda a la vista, así que no se mueve la lista y aparece el botón
    const follow = await screen.findByRole('button', { name: text.follow });
    fireEvent.click(follow);
    expect(scrollBy).toHaveBeenCalled();
    // Otra parte del video no resalta nada
    act(() => {
      player.source?.publish({ part: 2, seconds: 6 });
    });
    await waitFor(() => {
      expect(screen.getByText('El riñón filtra la sangre').closest('li')).not.toHaveAttribute(
        'aria-current',
      );
    });
  });

  it('busca sin importar acentos y cuenta lo encontrado', async () => {
    renderPanel(() => Promise.resolve(ready()));
    const search = await screen.findByRole('searchbox', { name: text.searchLabel });
    fireEvent.change(search, { target: { value: 'rinon' } });
    expect(await screen.findByText(text.results(1))).toBeVisible();
    expect(within(list()).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list()).getByText('riñón').tagName).toBe('MARK');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(await screen.findByText(text.noResults)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.clearSearch }));
    expect(within(list()).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('Estados', () => {
  it('sin transcripción lo dice', async () => {
    renderPanel(() => Promise.resolve({ ok: false, reason: 'none' }));
    expect(await screen.findByText(text.none)).toBeVisible();
  });

  it('sin acceso no muestra texto', async () => {
    renderPanel(() => Promise.resolve({ ok: false, reason: 'no_access' }));
    expect(await screen.findByText(text.noAccessTitle)).toBeVisible();
    expect(screen.queryByRole('list', { name: text.listLabel })).toBeNull();
  });

  it('otro dispositivo lo explica', async () => {
    renderPanel(() => Promise.resolve({ ok: false, reason: 'device' }));
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
  });

  it('una falla ofrece reintentar y vuelve a pedir', async () => {
    const load = vi
      .fn<(lessonId: string, part: number) => Promise<LessonTranscriptResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce(ready());
    renderPanel(load);
    expect(await screen.findByText(text.failedTitle)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /intentar/i }));
    expect(await screen.findByRole('list', { name: text.listLabel })).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('una promesa rechazada es una falla, no rompe la pestaña', async () => {
    renderPanel(() => Promise.reject(new Error('red')));
    expect(await screen.findByText(text.failedTitle)).toBeVisible();
  });
});

describe('Mandar a apuntes y a tarjeta', () => {
  it('A apuntes agrega la frase literal con su minuto', async () => {
    renderPanel(() => Promise.resolve(ready()));
    fireEvent.click(await screen.findByText('La nefrona es la unidad funcional'));
    fireEvent.click(await screen.findByRole('button', { name: text.toNotesFor('1:15') }));
    expect(await screen.findByText(text.noteSaved('1:15'))).toBeVisible();
    const api = captured;
    if (!api) throw new Error('sin base');
    const outline = await ensureLessonOutline(api, USER, CTX);
    const stored = await api.repos.outlines.get(outline.id);
    const json = JSON.stringify(stored);
    expect(json).toContain('La nefrona es la unidad funcional');
    expect(Object.values(stored?.moments ?? {})).toContainEqual({ part: 1, seconds: 75 });
  });

  it('A tarjeta abre la tarjeta con la frase como respuesta y la guarda con su minuto', async () => {
    const user = userEvent.setup();
    renderPanel(() => Promise.resolve(ready()));
    fireEvent.click(await screen.findByText('El riñón filtra la sangre'));
    await user.click(await screen.findByRole('button', { name: text.toCardFor('0:04') }));
    expect(screen.getByLabelText(t.decks.editor.back)).toHaveValue('El riñón filtra la sangre');
    // Sin pregunta no se guarda
    await user.click(screen.getByRole('button', { name: text.card.save }));
    expect(await screen.findByRole('alert')).toBeVisible();
    await user.type(screen.getByLabelText(t.decks.editor.front), '¿Qué hace el riñón?');
    await user.click(screen.getByRole('button', { name: text.card.save }));
    expect(await screen.findByText(text.card.saved('0:04'))).toBeVisible();
    const api = captured;
    if (!api) throw new Error('sin base');
    const ids = lessonStudyIds(await errorOwnerKey(api, USER.id), CTX);
    const notes = await api.repos.notes.listAllByDeck(ids.lessonDeckId);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.lessonAt).toEqual({ lessonId: CTX.lessonId, part: 1, seconds: 4 });
  });

  it('sin las herramientas no ofrece mandar nada y dice por qué', async () => {
    renderPanel(() => Promise.resolve(ready()), closedTools);
    expect(await screen.findByText(text.toolsLocked, { exact: false })).toBeVisible();
    fireEvent.click(screen.getByText('El riñón filtra la sangre'));
    expect(screen.queryByRole('button', { name: text.toCardFor('0:04') })).toBeNull();
    // Leer y saltar sigue igual
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 4 });
  });
});
