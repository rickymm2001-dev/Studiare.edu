// @vitest-environment jsdom
// Estudiar dentro de la clase (D3). Los apuntes por minuto, el cambio a esquema, los atajos y practicar las tarjetas en el
// panel, con una base real en memoria. El reproductor es de mentira, pero se registra en el reloj de la clase y obedece la
// misma tecla que el de verdad, para saber cuándo se pausa. Las piezas sueltas tienen sus propias pruebas
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import { newId } from '@/data/ids';
import { makeUser } from '@/data/testing/fixtures';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import {
  ensureLessonOutline,
  lessonStudyIds,
  setMoment,
  type LessonContext,
} from '@/data/usecases/lessonStudy';
import { setSuspended } from '@/data/usecases/organize';
import { saveOutline } from '@/data/usecases/outlines';
import type { LessonMoment } from '@/engines/lessonMoments';
import type { OutlineNode } from '@/engines/outline';
import { useLessonClockSource, type LessonClockSource } from '@/features/video/useLessonClock';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Toaster } from '@/ui/components/toast';
import { useToasts } from '@/ui/components/toastStore';
import { LessonScreen } from '../store/LessonScreen';
import { accessEntry, CATALOG, IDS, myCourses, NOW } from '../store/testFixtures';
import { readDoubts } from './doubts';
import { LESSON_NOTE_KEY_PREFIX } from './noteDraftMemory';
import { NOTES_VIEW_KEY } from './notesView';

const player = vi.hoisted(() => ({
  source: null as LessonClockSource | null,
  seek: vi.fn(),
  setRunning: null as ((running: boolean) => void) | null,
}));
vi.mock('@/features/video/LessonPlayer', () => ({
  LessonPlayer: function LessonPlayerMock() {
    const source = useLessonClockSource();
    const [running, setRunning] = useState(false);
    useEffect(() => {
      player.source = source;
      player.setRunning = setRunning;
      const detach = source?.attach({ seek: player.seek });
      return () => {
        detach?.();
        player.source = null;
      };
    }, [source]);
    return (
      <div
        data-testid="player"
        data-running={running}
        onKeyDown={(event) => {
          if (event.key !== 'k') return;
          event.preventDefault();
          setRunning(!running);
        }}
      >
        <iframe title="Video" />
        {running ? null : <span data-play-cover="" />}
      </div>
    );
  },
}));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve(null),
}));

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };

// ProseMirror mide rectángulos que jsdom no calcula
beforeAll(() => {
  const rect = new DOMRect();
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  });
  document.elementFromPoint = () => null;
  // El aviso de Radix lo pregunta al tocarlo y jsdom no lo trae
  Element.prototype.hasPointerCapture = () => false;
});

const USER = makeUser();
const CTX: LessonContext = {
  lessonId: IDS.lesson2,
  blockId: IDS.block1,
  courseTitle: 'Bloque uno',
  lessonTitle: 'Clase dos',
  subjectName: 'Materia de prueba',
};
const copy = lessonStudyPanelText;
const notesText = lessonLaneText.notes;

let captured: DataApi | undefined;
let courses = myCourses();

beforeEach(() => {
  localStorage.clear();
  player.seek.mockReset();
  courses = myCourses();
});

afterEach(async () => {
  cleanup();
  useToasts.setState({ toasts: [] });
  await new Promise((resolve) => setTimeout(resolve, 50));
  await captured?.deleteAllData?.();
  captured = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
});

interface Line {
  text: string;
  at?: number;
}

/** Siembra el alumno y sus apuntes de la clase, y solo entonces muestra la pantalla */
function Seeded({ lines, children }: { lines: readonly Line[]; children: ReactNode }) {
  const api = useDataApi();
  const started = useRef(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    captured = api;
    const seed = async () => {
      await api.repos.users.put(USER);
      if (lines.length > 0) {
        const outline = await ensureLessonOutline(api, USER, CTX);
        const nodes: OutlineNode[] = lines.map((line) => ({
          id: newId(),
          text: line.text,
          children: [],
        }));
        await saveOutline(api, USER, { outlineId: outline.id, nodes });
        for (const [index, { at }] of lines.entries()) {
          const node = nodes[index];
          if (at !== undefined && node) {
            await setMoment(api, USER, outline.id, node.id, { part: 1, seconds: at });
          }
        }
      }
      setReady(true);
    };
    void seed();
  }, [api, lines]);
  return ready ? <>{children}</> : null;
}

async function openLesson(...lines: Line[]) {
  usePreferences.setState({ sessionUserId: USER.id });
  render(
    <DataProvider kind="real">
      <Seeded lines={lines}>
        <MemoryRouter initialEntries={[`/clase/${IDS.lesson2}`]}>
          <LessonScreen
            lessonId={IDS.lesson2}
            loadCatalog={() => Promise.resolve({ ok: true, catalog: CATALOG })}
            loadAccess={() => Promise.resolve({ ok: true, access: [accessEntry()] })}
            loadCourseLessons={() => Promise.resolve({ ok: true, courses })}
            loadMaterials={() => Promise.resolve({ ok: true, items: [] })}
            loadQuizzes={() => Promise.resolve({ ok: true, items: [] })}
            now={() => NOW}
          />
          <Toaster />
        </MemoryRouter>
      </Seeded>
    </DataProvider>,
  );
  await screen.findByTestId('player');
  const api = captured;
  if (!api) throw new Error('Sin datos');
  return { api, ids: lessonStudyIds(await errorOwnerKey(api, USER.id), CTX) };
}

function tick(seconds: number, part = 1) {
  const moment: LessonMoment = { part, seconds };
  act(() => {
    player.source?.publish(moment);
  });
}

const composer = () => screen.findByRole('textbox', { name: copy.composer.label }, WAIT);
const list = () => screen.findByRole('list', { name: copy.timeline.listLabel });
const notesIn = async () =>
  within(await list())
    .getAllByRole('listitem')
    .filter((item) => item.hasAttribute('data-note'));
const view = (name: string) => screen.findByRole('button', { name }, WAIT);

describe('Apuntes por minuto', () => {
  it('cada nota se guarda con el minuto en que se empezó a escribir, y tocarla regresa el video', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson();
    const field = await composer();
    expect(screen.getByText(copy.timeline.emptyTitle)).toBeVisible();
    tick(754.4);
    await user.type(field, 'La nefrona ');
    // El video sigue mientras se escribe
    tick(790);
    await user.type(field, 'filtra{Enter}');
    const [note] = await notesIn();
    expect(note).toHaveTextContent('La nefrona filtra');
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    const jump = within(note as HTMLElement).getByRole('button', { name: /12:34/ });
    await user.click(jump);
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 754 });
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      const node = outline?.nodes.find((one) => one.text === 'La nefrona filtra');
      expect(node && outline?.moments?.[node.id]).toEqual({ part: 1, seconds: 754 });
    });
  });

  it('una clase con el título más largo que admite el panel también abre sus apuntes', async () => {
    const title = 'Regulación de la glucólisis '.repeat(6).slice(0, 160);
    for (const subject of courses.subjects) {
      for (const block of subject.blocks) {
        block.lessons = block.lessons.map((one) =>
          one.id === IDS.lesson2 ? { ...one, title } : one,
        );
      }
    }
    const { api, ids } = await openLesson();
    await userEvent.type(await composer(), 'Fosfofructocinasa{Enter}');
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      expect(outline?.nodes.some((one) => one.text === 'Fosfofructocinasa')).toBe(true);
      expect(title).toContain(outline?.title);
    });
  });

  it('van en el orden del video y la que va sonando se marca', async () => {
    await openLesson({ text: 'Segunda', at: 300 }, { text: 'Primera', at: 20 });
    await composer();
    const notes = await notesIn();
    expect(notes.map((note) => note.textContent)).toEqual([
      expect.stringContaining('Primera'),
      expect.stringContaining('Segunda'),
    ]);
    expect(notes.every((note) => !note.hasAttribute('aria-current'))).toBe(true);
    tick(310);
    await waitFor(() => {
      expect(notes[1]).toHaveAttribute('aria-current', 'true');
    });
    expect(notes[0]).not.toHaveAttribute('aria-current');
  });

  it('Tarjeta pide la respuesta, la guarda como tarjeta y Practicar la cuenta', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson();
    const field = await composer();
    await user.type(field, 'Unidad funcional del riñón');
    // Sin tarjetas no hay nada que practicar, así que el botón todavía no sale
    expect(screen.queryByRole('button', { name: /^Practicar/ })).toBeNull();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(field).toHaveValue('Unidad funcional del riñón >> ');
    expect(screen.getByText(copy.composer.writeAnswer)).toBeVisible();
    await user.keyboard('{Enter}');
    // Sin respuesta todavía no se guarda
    expect(field).toHaveValue('Unidad funcional del riñón >> ');
    await user.keyboard('La nefrona{Enter}');
    expect(
      await screen.findByRole('button', { name: copy.practice.openLabel(1) }, WAIT),
    ).toBeEnabled();
    const cards = await api.repos.notes.listAllByDeck(ids.lessonDeckId);
    expect(cards).toHaveLength(1);
  });

  it('con una tarjeta rápida a medias se pregunta antes de recargar, también desde otra pestaña', async () => {
    const user = userEvent.setup();
    await openLesson();
    await composer();
    const asksBeforeUnload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.cards }));
    const form = await screen.findByRole('form', { name: lessonLaneText.cards.quickTitle }, WAIT);
    const [front, back] = within(form).getAllByRole('textbox');
    if (!front || !back) throw new Error('Sin campos');
    expect(asksBeforeUnload()).toBe(false);
    await user.type(front, 'Nefrona');
    expect(asksBeforeUnload()).toBe(true);
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.notes }));
    expect(asksBeforeUnload()).toBe(true);
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.cards }));
    const again = await screen.findByRole('form', { name: lessonLaneText.cards.quickTitle }, WAIT);
    const [, answer] = within(again).getAllByRole('textbox');
    if (!answer) throw new Error('Sin respuesta');
    await user.type(answer, 'Filtra');
    await user.click(within(again).getByRole('button', { name: lessonLaneText.cards.save }));
    await within(again).findByText(/^Tarjeta guardada/, undefined, WAIT);
    expect(asksBeforeUnload()).toBe(false);
  });

  it('Tarjeta, Duda y Minuto dicen qué hacen y con qué atajo', async () => {
    await openLesson();
    await composer();
    for (const [name, title, keys] of [
      [copy.composer.card, copy.composer.cardTitle, 'Control+Enter'],
      [copy.composer.doubt, copy.composer.doubtTitle, 'Alt+Enter'],
      [copy.composer.minute, copy.composer.minuteTitle, 'Control+Shift+Enter'],
    ] as const) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('title', title);
      expect(button).toHaveAttribute('aria-keyshortcuts', keys);
    }
  });

  it('Duda la deja en Mis dudas y en los apuntes, las dos con su minuto', async () => {
    const user = userEvent.setup();
    await openLesson();
    tick(61);
    await user.type(await composer(), 'No entendí el asa de Henle');
    await user.keyboard('{Alt>}{Enter}{/Alt}');
    expect(await screen.findByText(new RegExp(notesText.doubtSavedAt('1:01')))).toBeVisible();
    expect(readDoubts(USER.id)).toMatchObject([
      { text: 'No entendí el asa de Henle', moment: { part: 1, seconds: 61 } },
    ]);
    const [note] = await notesIn();
    expect(within(note as HTMLElement).getByText(copy.timeline.doubt)).toBeVisible();
    // La pestaña dice cuántas faltan por mandar, sin cambiar de nombre
    const tab = screen.getByRole('tab', { name: lessonLaneText.tabs.doubts });
    expect(tab).toHaveTextContent(`${lessonLaneText.tabs.doubts}1`);
  });

  it('Tab mete la nota en la anterior y Mayús con Tab la saca, sin soltar el campo', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'Ciclo de Krebs', at: 20 });
    const field = await composer();
    await user.type(field, 'Citrato');
    await user.keyboard('{Tab}');
    expect(field).toHaveFocus();
    expect(screen.getByText(copy.composer.under('Ciclo de Krebs'))).toBeVisible();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(field).toHaveFocus();
    expect(screen.queryByText(copy.composer.under('Ciclo de Krebs'))).toBeNull();
    expect(screen.getByText(copy.composer.onItsOwn)).toBeVisible();
    await user.keyboard('{Tab}{Enter}');
    expect(field).toHaveValue('');
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      const parent = outline?.nodes.find((one) => one.text === 'Ciclo de Krebs');
      expect(parent?.children.map((one) => one.text)).toEqual(['Citrato']);
    });
  });

  it('sin nada que mover Tab sale del campo, y nadie queda atrapado', async () => {
    const user = userEvent.setup();
    await openLesson({ text: 'Ciclo de Krebs', at: 20 });
    const field = await composer();
    await user.click(field);
    await user.keyboard('{Tab}');
    expect(field).not.toHaveFocus();
    await user.type(field, 'Citrato');
    // Ya adentro, el segundo Tab sigue su camino
    await user.keyboard('{Tab}{Tab}');
    expect(field).not.toHaveFocus();
    await user.click(field);
    await user.keyboard('{Shift>}{Tab}{/Shift}{Shift>}{Tab}{/Shift}');
    expect(field).not.toHaveFocus();
    expect(field).toHaveValue('Citrato');
  });

  it('Minuto con el campo vacío deja una marca, y sin reloj dice por qué no', async () => {
    const user = userEvent.setup();
    await openLesson();
    await composer();
    await user.click(screen.getByRole('button', { name: copy.composer.minute }));
    expect(await screen.findByText(copy.composer.noClock)).toBeVisible();
    tick(125);
    await user.click(screen.getByRole('button', { name: copy.composer.minute }));
    const [note] = await notesIn();
    expect(note).toHaveTextContent(copy.composer.bookmark);
    expect(note).toHaveTextContent('2:05');
  });

  it('una nota se cambia en su lugar, y Escape la deja como estaba', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'El nefrona', at: 20 });
    await composer();
    const options = () => screen.getByRole('button', { name: /^Opciones de la nota/ });
    await user.click(options());
    await user.click(await screen.findByRole('menuitem', { name: copy.timeline.edit }));
    const field = await screen.findByRole('textbox', { name: copy.timeline.editLabel });
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
    await user.clear(field);
    await user.type(field, 'Otra cosa{Escape}');
    expect(await screen.findByText('El nefrona')).toBeVisible();
    await user.click(options());
    await user.click(await screen.findByRole('menuitem', { name: copy.timeline.edit }));
    const again = await screen.findByRole('textbox', { name: copy.timeline.editLabel });
    await user.clear(again);
    await user.type(again, 'La nefrona{Enter}');
    expect(await screen.findByText('La nefrona')).toBeVisible();
    await waitFor(() => {
      expect(options()).toHaveFocus();
    });
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      expect(outline?.nodes.map((node) => node.text)).toEqual(['La nefrona']);
      // El minuto es de la línea, no de lo que dice
      expect(Object.values(outline?.moments ?? {})).toEqual([{ part: 1, seconds: 20 }]);
    });
  });

  it('elegir un tipo de tarjeta y salir sin escribir lo que falta no deja los signos en la nota', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'La nefrona', at: 20 });
    const outside = await composer();
    const texts = async () =>
      (await api.repos.outlines.get(ids.outlineId))?.nodes.map((node) => node.text);
    const toCard = async () => {
      await user.click(screen.getByRole('button', { name: /^Opciones de la nota/ }));
      await user.click(
        await screen.findByRole('menuitemcheckbox', {
          name: t.outlines.editor.lineCard.kinds.forward,
        }),
      );
      const field = await screen.findByRole('textbox', { name: copy.timeline.editLabel });
      await waitFor(() => {
        expect(field).toHaveFocus();
      });
      expect(field).toHaveValue('La nefrona >> ');
      return field;
    };
    await toCard();
    await user.click(outside);
    expect(await screen.findByText('La nefrona')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: copy.timeline.editLabel })).toBeNull();
    expect(await texts()).toEqual(['La nefrona']);
    // Si además se cambió la pregunta, ese cambio sí se queda
    const field = await toCard();
    await user.clear(field);
    await user.type(field, 'La nefrona filtra >> ');
    await user.click(outside);
    expect(await screen.findByText('La nefrona filtra')).toBeVisible();
    await waitFor(async () => {
      expect(await texts()).toEqual(['La nefrona filtra']);
    });
  });

  it('borrar una nota se puede deshacer, y regresa con su minuto', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'Primera', at: 20 }, { text: 'Segunda', at: 40 });
    await composer();
    await user.click(screen.getByRole('button', { name: copy.timeline.options('Primera') }));
    await user.click(await screen.findByRole('menuitem', { name: copy.timeline.remove }));
    await waitFor(async () => {
      expect(await notesIn()).toHaveLength(1);
    });
    await waitFor(async () => {
      expect((await api.repos.outlines.get(ids.outlineId))?.nodes).toHaveLength(1);
    });
    await user.click(await screen.findByRole('button', { name: copy.timeline.undo }));
    await waitFor(async () => {
      expect((await notesIn()).map((note) => note.textContent)).toEqual([
        expect.stringContaining('0:20'),
        expect.stringContaining('0:40'),
      ]);
    });
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      expect(outline?.nodes.map((node) => node.text)).toEqual(['Primera', 'Segunda']);
      expect(outline?.moments?.[outline.nodes[0]?.id ?? '']).toEqual({ part: 1, seconds: 20 });
    });
  });

  it('la nota a medias sigue ahí al cambiar de pestaña y regresar', async () => {
    const user = userEvent.setup();
    await openLesson();
    await user.type(await composer(), 'A medias');
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.doubts }));
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.notes }));
    expect(await composer()).toHaveValue('A medias');
  });

  it('la nota a medias sigue ahí al salir de la clase y volver, con su minuto, hasta que se agrega', async () => {
    const user = userEvent.setup();
    await openLesson();
    tick(125);
    await user.type(await composer(), 'Sin pulsar Enter');
    // Pasar a otra clase, recargar o cerrar la página desmonta todo
    cleanup();
    const drafts = () =>
      Object.keys(localStorage).filter((key) => key.startsWith(LESSON_NOTE_KEY_PREFIX));
    expect(drafts()).toEqual([`${LESSON_NOTE_KEY_PREFIX}${USER.id}.${IDS.lesson2}`]);

    const { api, ids } = await openLesson();
    const field = await composer();
    expect(field).toHaveValue('Sin pulsar Enter');
    tick(300);
    await user.type(field, '{Enter}');
    expect(field).toHaveValue('');
    expect(drafts()).toEqual([]);
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      const node = outline?.nodes.find((one) => one.text === 'Sin pulsar Enter');
      expect(node && outline?.moments?.[node.id]).toEqual({ part: 1, seconds: 125 });
    });
  });

  it('lo que se corrige en una nota se guarda al cerrar la página y al irse a otra sin salir del campo', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'Primera', at: 10 }, { text: 'Segunda', at: 20 });
    const texts = async () =>
      (await api.repos.outlines.get(ids.outlineId))?.nodes.map((node) => node.text);
    const edit = async (index: number, more: string) => {
      const note = (await notesIn())[index] as HTMLElement;
      await user.click(within(note).getByRole('button', { name: /opciones/i }));
      await user.click(await screen.findByRole('menuitem', { name: copy.timeline.edit }));
      await user.type(await screen.findByRole('textbox', { name: copy.timeline.editLabel }), more);
    };
    await composer();
    await edit(0, ' corregida');
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await waitFor(async () => {
      expect(await texts()).toEqual(['Primera corregida', 'Segunda']);
    });
    await edit(1, ' también');
    cleanup();
    await waitFor(async () => {
      expect(await texts()).toEqual(['Primera corregida', 'Segunda también']);
    });
  });
});

describe('Por minuto y Esquema', () => {
  it('un apunte con texto y sin minutos abre en esquema. Lo que se elige se recuerda', async () => {
    const user = userEvent.setup();
    await openLesson({ text: 'Lo que ya tenía' });
    await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    expect(await view(copy.view.outline)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('textbox', { name: copy.composer.label })).toBeNull();
    await user.click(await view(copy.view.timeline));
    await composer();
    const [note] = await notesIn();
    expect(note).toHaveTextContent('Lo que ya tenía');
    expect(note).toHaveTextContent(copy.timeline.noMoment);
    expect(localStorage.getItem(NOTES_VIEW_KEY)).toBe('timeline');
  });

  it('lo escrito en una vista está en la otra sin esperar a que se guarde', async () => {
    const user = userEvent.setup();
    await openLesson();
    tick(30);
    await user.type(await composer(), 'Nota nueva{Enter}');
    await user.click(await view(copy.view.outline));
    const editor = await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    expect(editor).toHaveTextContent('Nota nueva');
    // La línea conserva su minuto
    expect(await screen.findByRole('button', { name: notesText.goToMoment('0:30') })).toBeVisible();
    await user.click(await view(copy.view.timeline));
    expect((await notesIn())[0]).toHaveTextContent('Nota nueva');
  });
});

describe('Atajos de la clase', () => {
  it('pausan y siguen el video desde cualquier pestaña, sin mover el foco', async () => {
    const user = userEvent.setup();
    await openLesson();
    const field = await composer();
    await user.click(field);
    await user.keyboard('{Control>} {/Control}');
    expect(screen.getByTestId('player')).toHaveAttribute('data-running', 'true');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.doubts }));
    await user.keyboard('{Control>} {/Control}');
    expect(screen.getByTestId('player')).toHaveAttribute('data-running', 'false');
  });

  it('en el esquema hacen tarjeta, guardan la duda y ponen el minuto de la línea', async () => {
    const { api, ids } = await openLesson({ text: 'Unidad funcional del riñón' });
    const editor = await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    tick(95);
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true, shiftKey: true });
    expect(await screen.findByText(copy.composer.minuteSet('1:35'))).toBeVisible();
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      expect(Object.values(outline?.moments ?? {})).toEqual([{ part: 1, seconds: 95 }]);
    });
    fireEvent.keyDown(editor, { key: 'Enter', altKey: true });
    await waitFor(() => {
      expect(readDoubts(USER.id)).toHaveLength(1);
    });
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(editor.textContent).toContain('>>');
    });
  });

  it('la barra de abajo es la misma que por minuto, y Duda y Minuto toman la línea del cursor', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson({ text: 'Unidad funcional del riñón', at: 20 });
    await user.click(await view(copy.view.outline));
    await screen.findByRole('textbox', { name: t.outlines.editor.label }, WAIT);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.getByText(t.outlines.editor.saved)).toBeVisible();
    for (const name of [t.outlines.editor.cardLabel, notesText.saveDoubt, copy.composer.minute]) {
      expect(screen.getByRole('button', { name })).toBeVisible();
    }
    expect(screen.getByRole('button', { name: notesText.saveDoubt })).toHaveTextContent(
      copy.composer.doubt,
    );
    tick(95);
    await user.click(screen.getByRole('button', { name: copy.composer.minute }));
    await waitFor(async () => {
      const outline = await api.repos.outlines.get(ids.outlineId);
      expect(Object.values(outline?.moments ?? {})).toEqual([{ part: 1, seconds: 95 }]);
    });
    await user.click(screen.getByRole('button', { name: notesText.saveDoubt }));
    await waitFor(() => {
      expect(readDoubts(USER.id)).toHaveLength(1);
    });
    // La línea lo dice con la misma etiqueta que su nota
    await waitFor(() => {
      expect(document.querySelector('.outline-flag')).toHaveTextContent(copy.timeline.doubt);
    });
  });

  it('con el cursor en otro campo no tocan los apuntes', async () => {
    await openLesson({ text: 'Nota', at: 20 });
    await composer();
    const outside = document.createElement('input');
    document.body.append(outside);
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Enter', ctrlKey: true, shiftKey: true });
    expect(screen.queryByText(copy.composer.noClock)).toBeNull();
    outside.remove();
  });
});

describe('Practicar en el panel', () => {
  const CARDS: Line[] = [
    { text: 'Capital de Francia >> París', at: 125 },
    { text: 'Capital de Italia >> Roma', at: 200 },
  ];
  /** Lo que se esconde al practicar. Las clases no se aplican en jsdom, así que se revisa la que lo esconde */
  const tabs = () => screen.getByRole('tablist').parentElement;
  const region = () => screen.findByRole('region', { name: copy.practice.title }, WAIT);

  it('recorre las de la clase con los eventos del repaso, y al terminar dice cómo fue', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson(...CARDS);
    await user.click(await screen.findByRole('button', { name: copy.practice.openLabel(2) }, WAIT));
    const panel = await region();
    const progress = await within(panel).findByRole('progressbar', {}, WAIT);
    expect(progress).toBeVisible();
    expect(within(panel).getByText(copy.practice.step(1, 2))).toBeVisible();
    // Las pestañas se esconden, pero lo escrito sigue montado
    expect(tabs()).toHaveClass('hidden');
    // Nada de la respuesta antes de pedirla
    expect(within(panel).queryByText(/París|Roma/)).toBeNull();
    await user.click(within(panel).getByRole('button', { name: t.review.show }));
    expect(await within(panel).findByText(/París|Roma/)).toBeVisible();
    await user.keyboard('3');
    expect(await within(panel).findByText(copy.practice.step(2, 2))).toBeVisible();
    await user.keyboard(' ');
    await within(panel).findByText(/París|Roma/);
    await user.keyboard('3');
    const title = await within(panel).findByRole('heading', { name: copy.practice.done(2) });
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
    const reviews = await api.repos.events.query({ userId: USER.id, types: ['card_reviewed'] });
    expect(reviews).toHaveLength(2);
    const cards = await api.repos.cards.listAllForNotes(
      (await api.repos.notes.listAllByDeck(ids.lessonDeckId)).map((note) => note.id),
    );
    expect(
      new Set(
        reviews.map((event) => (event.type === 'card_reviewed' ? event.payload.cardId : null)),
      ),
    ).toEqual(new Set(cards.map((card) => card.id)));
    await user.click(within(panel).getByRole('button', { name: copy.practice.backToNotes }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: copy.practice.openLabel(2) })).toHaveFocus();
    });
    expect(tabs()).not.toHaveClass('hidden');
  });

  it('la que se olvida vuelve a salir, y al final se cuenta una sola vez', async () => {
    const user = userEvent.setup();
    await openLesson({ text: 'Capital de Francia >> París', at: 125 });
    await user.click(await screen.findByRole('button', { name: copy.practice.openLabel(1) }, WAIT));
    const panel = await region();
    for (const rating of ['1', '3']) {
      await within(panel).findByRole('button', { name: t.review.show }, WAIT);
      await user.keyboard(' ');
      await within(panel).findByText('París');
      await user.keyboard(rating);
    }
    await within(panel).findByRole('heading', { name: copy.practice.done(1) });
    expect(
      within(panel).getByText(new RegExp(reviewStudyText.summary.recalled(0, 1))),
    ).toBeVisible();
  });

  it('pausa el video al abrir y lo sigue al cerrar, pero no lo arranca si estaba detenido', async () => {
    const user = userEvent.setup();
    await openLesson(...CARDS);
    const open = () => screen.findByRole('button', { name: copy.practice.openLabel(2) }, WAIT);
    await user.click(await open());
    await user.click(within(await region()).getByRole('button', { name: copy.practice.close }));
    expect(screen.getByTestId('player')).toHaveAttribute('data-running', 'false');
    act(() => {
      player.setRunning?.(true);
    });
    await user.click(await open());
    await region();
    expect(screen.getByTestId('player')).toHaveAttribute('data-running', 'false');
    // Escape también sale
    await within(await region()).findByRole('button', { name: t.review.show }, WAIT);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.getByTestId('player')).toHaveAttribute('data-running', 'true');
    });
    expect(screen.queryByRole('region', { name: copy.practice.title })).toBeNull();
  });

  it('desde la tarjeta se regresa al minuto de la clase del que salió', async () => {
    const user = userEvent.setup();
    await openLesson({ text: 'Capital de Francia >> París', at: 125 });
    tick(3);
    await user.click(await screen.findByRole('button', { name: copy.practice.openLabel(1) }, WAIT));
    const jump = await within(await region()).findByRole('button', { name: /2:05/ }, WAIT);
    await user.click(jump);
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 125 });
    // Fue a ver el video, no a voltear la tarjeta
    expect(within(await region()).queryByText('París')).toBeNull();
  });

  it('Tarjetas y Practicar cuentan lo mismo, también con un renglón que da dos', async () => {
    const user = userEvent.setup();
    const { api, ids } = await openLesson(...CARDS, { text: 'Hola :: Hello', at: 300 });
    const ready = (count: number) =>
      screen.findByRole('button', { name: copy.practice.openLabel(count) }, WAIT);
    await ready(4);
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.cards }));
    const cards = lessonLaneText.cards;
    expect(await screen.findByRole('heading', { name: cards.listTitle(4) })).toBeVisible();
    // El renglón que da dos lo dice, así la cuenta cuadra con los tres que se ven
    expect(screen.getAllByText(cards.given(2, 0))).toHaveLength(1);

    const [note] = await api.repos.notes.listAllByDeck(ids.lessonDeckId);
    const [card] = await api.repos.cards.listAllForNotes(note ? [note.id] : []);
    if (!card) throw new Error('Sin tarjeta');
    await act(async () => {
      await setSuspended(api, USER, [card.id], true);
    });
    expect(await screen.findByRole('heading', { name: cards.listTitle(3, 1) })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.notes }));
    await ready(3);
  });

  it('desde Tarjetas regresa a Tarjetas', async () => {
    const user = userEvent.setup();
    await openLesson(...CARDS);
    await user.click(screen.getByRole('tab', { name: lessonLaneText.tabs.cards }));
    await user.click(
      await screen.findByRole('button', { name: lessonLaneText.cards.review }, WAIT),
    );
    await user.click(within(await region()).getByRole('button', { name: copy.practice.close }));
    expect(screen.getByRole('tab', { name: lessonLaneText.tabs.cards })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
