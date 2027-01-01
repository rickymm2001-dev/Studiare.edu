// @vitest-environment jsdom
// Tarjetas desde tus archivos. Con la bandera prendida, el alumno pega un texto o sube un archivo, ve los pasajes y
// hace tarjetas a mano con la frase literal. Con el alcance ai también revisa las que propone la IA simulada. Sin el
// alcance ve el candado y el camino a mano sigue. Los archivos se arman en la prueba con texto inventado
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import type { AccessEntry, MyAccessResult } from '@/data/catalog/myCourses';
import { AI_TAG } from '@/data/usecases/aiCards';
import { makeUser } from '@/data/testing/fixtures';
import { fileCardsLaneText } from '@/i18n/lanes/fileCards';
import { FileCardsScreen } from './FileCardsScreen';

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };
const text = fileCardsLaneText;
const PATH = text.paths.index;

const MATERIAL =
  'La metformina es el tratamiento de primera línea de la diabetes mellitus tipo 2. ' +
  'La dosis inicial habitual es de 500 mg cada 12 horas con los alimentos.\n\n' +
  'La retinopatía diabética se caracteriza por microaneurismas y hemorragias retinianas en el fondo de ojo.';

let api: DataApi | undefined;
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 100));
  await api?.deleteAllData?.();
  api = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
  localStorage.clear();
});

const entry = (scope: AccessEntry['scope']): AccessEntry => ({
  scope,
  subjectId: null,
  blockId: null,
  lessonId: null,
  title: null,
  subjectTitle: null,
  startsAt: new Date(Date.now() - 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 86_400_000).toISOString(),
  source: 'subscription',
});

function Seeded({ run, children }: { run: (api: DataApi) => Promise<void>; children: ReactNode }) {
  const data = useDataApi();
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run(data).then(() => {
      setReady(true);
    });
  }, [data, run]);
  return ready ? <>{children}</> : null;
}

/**
 * Abre la pantalla. access null es sin servidor (todo abierto). Una lista es lo que contesta my_access. failed es una
 * consulta que falla
 */
async function open(options: { enabled?: boolean; access?: AccessEntry[] | null | 'failed' } = {}) {
  const user = makeUser();
  const access = options.access === undefined ? null : options.access;
  let calls = 0;
  // Con failed, la primera consulta (la de las herramientas) contesta con un curso y las siguientes (la de la IA) fallan
  const loadAccess = (): Promise<MyAccessResult | null> => {
    calls += 1;
    if (access === 'failed') {
      return Promise.resolve(
        calls === 1 ? { ok: true, access: [entry('block')] } : { ok: false, reason: 'failed' },
      );
    }
    return Promise.resolve(access === null ? null : { ok: true, access });
  };
  usePreferences.setState({ sessionUserId: user.id });
  const router = createMemoryRouter(
    [
      {
        path: PATH,
        element: (
          <FileCardsScreen enabled={() => options.enabled ?? true} loadAccess={loadAccess} />
        ),
      },
      { path: '/repasar', element: <h1>Repasar de prueba</h1> },
    ],
    { initialEntries: [PATH] },
  );
  render(
    <DataProvider kind="real">
      <Seeded
        run={async (data) => {
          api = data;
          await data.repos.users.put(user);
        }}
      >
        <RouterProvider router={router} />
      </Seeded>
    </DataProvider>,
  );
  await waitFor(() => {
    expect(api).toBeDefined();
  });
  return { user, router, data: api as DataApi };
}

/** Pegar va plegado. Lo abre y devuelve su campo */
async function openPaste() {
  fireEvent.click(await screen.findByText(text.source.pasteOpen, undefined, WAIT));
  return screen.getByLabelText(text.source.pasteLabel);
}

async function paste(material = MATERIAL) {
  const field = await openPaste();
  fireEvent.change(field, { target: { value: material } });
  fireEvent.click(screen.getByRole('button', { name: text.source.usePasted }));
  await screen.findByRole('heading', { name: text.passages.title }, WAIT);
}

describe('bandera', () => {
  it('apagada lleva a Repasar', async () => {
    await open({ enabled: false });
    expect(await screen.findByRole('heading', { name: 'Repasar de prueba' }, WAIT)).toBeVisible();
  });
});

describe('camino sin IA', () => {
  it('pega un texto, ve los pasajes con su origen y guarda una tarjeta con la frase literal', async () => {
    const { data, user } = await open({ access: [entry('block')] });
    await paste();
    // Los párrafos cortos se juntan en un pasaje que dice desde cuál hasta cuál
    expect(screen.getByText(text.passages.origin.paragraph(1, 2))).toBeVisible();
    // El mazo toma el nombre del material
    expect(screen.getByLabelText(text.deck.label)).toHaveValue(text.source.pastedTitle);

    fireEvent.click(
      screen.getByRole('button', {
        name: text.passages.makeCardFor(text.passages.origin.paragraph(1, 2)),
      }),
    );
    const form = screen.getByRole('form', { name: text.manual.title });
    // Sin frase seleccionada, la cita empieza con el pasaje completo
    expect(within(form).getByLabelText(text.manual.quoteLabel)).toHaveValue(MATERIAL);
    fireEvent.change(within(form).getByLabelText(text.manual.quoteLabel), {
      target: { value: 'La dosis inicial habitual es de 500 mg cada 12 horas' },
    });
    fireEvent.change(within(form).getByLabelText(text.manual.front), {
      target: { value: '¿Dosis inicial de metformina?' },
    });
    fireEvent.change(within(form).getByLabelText(text.manual.back), {
      target: { value: '500 mg cada 12 horas' },
    });
    fireEvent.click(within(form).getByRole('button', { name: text.manual.save }));
    expect(
      await screen.findByText(text.manual.saved(text.source.pastedTitle), undefined, WAIT),
    ).toBeVisible();

    const notes = await data.repos.notes.list();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      origin: 'manual',
      editorialStatus: 'draft',
      sourceQuote: 'La dosis inicial habitual es de 500 mg cada 12 horas',
      sourceTitle: text.source.pastedTitle,
    });
    const deck = await data.repos.decks.get(notes[0]?.deckId ?? '');
    expect(deck).toMatchObject({ name: text.source.pastedTitle, ownerId: user.id });
  });

  it('no guarda una frase que no está tal cual en el pasaje', async () => {
    const { data } = await open();
    await paste();
    fireEvent.click(
      screen.getByRole('button', {
        name: text.passages.makeCardFor(text.passages.origin.paragraph(1, 2)),
      }),
    );
    const form = screen.getByRole('form', { name: text.manual.title });
    fireEvent.change(within(form).getByLabelText(text.manual.quoteLabel), {
      target: { value: 'La retinopatía se cura sola' },
    });
    fireEvent.change(within(form).getByLabelText(text.manual.front), { target: { value: 'F' } });
    fireEvent.change(within(form).getByLabelText(text.manual.back), { target: { value: 'R' } });
    fireEvent.click(within(form).getByRole('button', { name: text.manual.save }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(text.manual.quoteNotLiteral);
    expect(await data.repos.notes.list()).toHaveLength(0);
  });

  it('el error del texto pegado sale junto a su botón y el enlace a la IA le da el foco', async () => {
    await open();
    const field = await openPaste();
    fireEvent.click(screen.getByRole('button', { name: text.source.usePasted }));
    const alert = await screen.findByRole('alert');
    expect(field.closest('form')).toContainElement(alert);

    fireEvent.change(field, { target: { value: MATERIAL } });
    fireEvent.click(screen.getByRole('button', { name: text.source.usePasted }));
    await screen.findByRole('heading', { name: text.passages.title }, WAIT);
    expect(screen.queryByRole('button', { name: text.passages.goToAi })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.passages.chooseAll }));
    // Un solo botón elige y quita todos
    expect(screen.queryByRole('button', { name: text.passages.chooseAll })).toBeNull();
    expect(screen.getByRole('button', { name: text.passages.chooseNone })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.passages.goToAi }));
    expect(screen.getByRole('heading', { name: text.ai.title })).toHaveFocus();
  });

  it('un texto vacío y un archivo que no lee dicen por qué', async () => {
    const typing = userEvent.setup({ applyAccept: false });
    const { router } = await open();
    await openPaste();
    fireEvent.click(screen.getByRole('button', { name: text.source.usePasted }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.source.errors.empty);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    await typing.upload(input as HTMLInputElement, new File(['x'], 'viejo.doc'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.source.errors.legacy_office);
    expect(router.state.location.pathname).toBe(PATH);
  });

  it('soltar un archivo en la zona lo lee igual que elegirlo', async () => {
    await open();
    const zone = await screen.findByText(text.source.dropText, undefined, WAIT);
    const file = new File([MATERIAL], 'Farmacología.txt', { type: 'text/plain' });
    fireEvent.drop(zone, { dataTransfer: { types: ['Files'], files: [file] } });
    await screen.findByRole('heading', { name: text.passages.title }, WAIT);
    expect(screen.getByLabelText(text.deck.label)).toHaveValue('Farmacología');
  });

  it('una presentación se lee en el navegador con el número de cada diapositiva', async () => {
    const typing = userEvent.setup();
    await open();
    const pptx = zipSync({
      'ppt/slides/slide1.xml': strToU8(
        '<p:sld><a:p><a:r><a:t>El ciclo de Krebs ocurre en la matriz mitocondrial.</a:t></a:r></a:p></p:sld>',
      ),
      'ppt/slides/slide2.xml': strToU8(
        '<p:sld><a:p><a:r><a:t>Produce NADH y FADH2 para la cadena respiratoria.</a:t></a:r></a:p></p:sld>',
      ),
    });
    const input = await waitFor(() => {
      const found = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(found).not.toBeNull();
      return found as HTMLInputElement;
    }, WAIT);
    await typing.upload(input, new File([pptx], 'Bioquímica clase 4.pptx'));
    await screen.findByRole('heading', { name: text.passages.title }, WAIT);
    expect(screen.getByText(text.passages.origin.slide(2, 2))).toBeVisible();
    expect(screen.getByLabelText(text.deck.label)).toHaveValue('Bioquímica clase 4');
  });
});

describe('camino con IA', () => {
  it('sin el alcance ai se ve el candado con los planes y el camino a mano sigue', async () => {
    await open({ access: [entry('block')] });
    await paste();
    expect(await screen.findByRole('heading', { name: text.ai.locked.title }, WAIT)).toBeVisible();
    expect(screen.getByRole('link', { name: text.ai.locked.cta })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(screen.queryByRole('button', { name: text.ai.propose })).toBeNull();
    expect(
      screen.getByRole('button', {
        name: text.passages.makeCardFor(text.passages.origin.paragraph(1, 2)),
      }),
    ).toBeVisible();
  });

  it('si no se puede comprobar el plan lo dice y deja reintentar', async () => {
    await open({ access: 'failed' });
    await paste();
    expect(await screen.findByText(text.ai.checkFailed, undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('button', { name: text.ai.retry })).toBeVisible();
  });

  it('con el alcance ai pide elegir pasajes, propone en borrador con su cita y se aprueba o descarta una por una', async () => {
    const { data } = await open({ access: [entry('block'), entry('ai')] });
    await paste();
    const propose = await screen.findByRole('button', { name: text.ai.propose }, WAIT);
    await waitFor(() => {
      expect(propose).toBeEnabled();
    }, WAIT);
    expect(screen.getByText(text.ai.simulated)).toBeVisible();
    fireEvent.click(propose);
    expect(await screen.findByText(text.ai.chooseFirst, undefined, WAIT)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: text.passages.chooseAll }));
    fireEvent.click(screen.getByRole('button', { name: text.ai.propose }));
    await screen.findByRole('heading', { name: text.ai.results.title }, WAIT);
    const labels = screen.getAllByText(text.ai.results.label);
    expect(labels.length).toBeGreaterThan(1);
    expect(screen.getAllByText(text.ai.results.quote).length).toBe(labels.length);

    fireEvent.click(screen.getByRole('button', { name: text.ai.results.approveNumber(1) }));
    expect(await screen.findByText(text.ai.results.approved, undefined, WAIT)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.ai.results.discardNumber(2) }));
    expect(await screen.findByText(text.ai.results.discarded, undefined, WAIT)).toBeVisible();

    await waitFor(async () => {
      expect(await data.repos.notes.list()).toHaveLength(1);
    }, WAIT);
    const [note] = await data.repos.notes.list();
    expect(note).toMatchObject({ origin: 'generated', editorialStatus: 'draft' });
    expect(note?.tags).toContain(AI_TAG);
    expect(note?.sourceQuote).not.toBeNull();
    const deck = await data.repos.decks.get(note?.deckId ?? '');
    expect(deck?.name).toBe(text.source.pastedTitle);
  });
});
