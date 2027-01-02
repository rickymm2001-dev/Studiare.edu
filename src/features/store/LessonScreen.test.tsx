// @vitest-environment jsdom
// Espacio de la clase, con el rediseño de Ricardo (lámina 11 del PPT de vistas del 16 de diciembre de 2026, y la 52
// del 14 para la clase sin acceso). Con acceso monta el encabezado con las píldoras de clase anterior y siguiente, el
// reproductor, los apuntes con Guardar duda, las tarjetas, Mis dudas, el cuestionario, los materiales y el temario
// con el repaso de todos los mazos. Sin acceso no monta el reproductor, ofrece comprar la clase sola y muestra el
// temario con candados y los botones para volver a la materia y al bloque. Las pruebas de la maqueta de teléfono
// (pestañas) y de computadora (panel) cambian matchMedia, y las de apuntes y tarjetas usan una base real en memoria
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { usePreferences, DEFAULT_PREFERENCES } from '@/app/preferences';
import type { LessonMaterialsResult } from '@/data/catalog/lessonMaterials';
import { DataProvider } from '@/data/DataProvider';
import { useDataApi, type DataApi } from '@/data/context';
import { newId } from '@/data/ids';
import { makeUser } from '@/data/testing/fixtures';
import {
  ensureLessonOutline,
  lessonStudyIds,
  setMoment,
  type LessonContext,
} from '@/data/usecases/lessonStudy';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { saveOutline } from '@/data/usecases/outlines';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import type { LessonMoment } from '@/engines/lessonMoments';
import { readDoubts } from '@/features/lesson/doubts';
import { useLessonClockSource, type LessonClockSource } from '@/features/video/useLessonClock';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { readLastLesson } from '@/features/home/student/lastLesson';
import { presetFromRouteState } from '../review/reviewPreset';
import { LessonScreen, type LessonScreenProps } from './LessonScreen';
import { lessonPath } from './paths';
import { accessEntry, CATALOG, IDS, myCourses, NOW, TEST_PRICES } from './testFixtures';

// El reproductor tiene sus propias pruebas. Aquí solo importa si se monta y con qué clase, y que se registre en el
// reloj de la clase como lo hace el de verdad, para poder encender el reloj y ver a dónde se pide saltar
const player = vi.hoisted(() => ({
  source: null as LessonClockSource | null,
  seek: vi.fn(),
}));
vi.mock('@/features/video/LessonPlayer', () => ({
  LessonPlayer: function LessonPlayerMock({
    lessonId,
    nextLesson,
  }: {
    lessonId: string;
    nextLesson?: { title: string; href: string } | null;
  }) {
    const source = useLessonClockSource();
    useEffect(() => {
      player.source = source;
      const detach = source?.attach({ seek: player.seek });
      return () => {
        detach?.();
        player.source = null;
      };
    }, [source]);
    return (
      <div
        data-testid="player"
        data-next-href={nextLesson?.href ?? ''}
        data-next-title={nextLesson?.title ?? ''}
      >
        {lessonId}
      </div>
    );
  },
}));
// Sin nube, como las demás pruebas de pantalla. El cliente real tampoco existe sin URL de Supabase
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => null,
  cloudConfigured: () => false,
  loadCloud: () => Promise.resolve(null),
}));

vi.setConfig({ testTimeout: 30_000 });

// ProseMirror mide rectángulos que jsdom no calcula
beforeAll(() => {
  const rect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    toJSON: () => ({}),
  };
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  });
  document.elementFromPoint = () => null;
});

const USER = makeUser();
let captured: DataApi | undefined;

/** matchMedia de jsdom no existe. Con true la ventana es de computadora, y sin él es de teléfono */
function setDesktop(on: boolean) {
  if (!on) {
    // @ts-expect-error jsdom no trae matchMedia y aquí se quita el de una prueba anterior
    delete window.matchMedia;
    return;
  }
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  player.seek.mockReset();
  player.source = null;
  setDesktop(false);
});

afterEach(async () => {
  cleanup();
  setDesktop(false);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await captured?.deleteAllData?.();
  captured = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.getState().set({ status: 'off' });
});

/** Siembra el alumno una vez y solo entonces muestra la pantalla */
function Seeded({ children }: { children: ReactNode }) {
  const api = useDataApi();
  const started = useRef(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    captured = api;
    void api.repos.users.put(USER).then(() => {
      setReady(true);
    });
  }, [api]);
  return ready ? <>{children}</> : null;
}

const catalog = () => Promise.resolve({ ok: true as const, catalog: CATALOG });
const access =
  (...rows: ReturnType<typeof accessEntry>[]) =>
  () =>
    Promise.resolve({ ok: true as const, access: rows });
const mine = () => Promise.resolve({ ok: true as const, courses: myCourses() });
const noCourses = () => Promise.resolve({ ok: true as const, courses: { subjects: [] } });
const materials = (): Promise<LessonMaterialsResult> =>
  Promise.resolve({
    ok: true,
    items: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        kind: 'pdf',
        part: 1,
        title: 'Guía de la clase',
      },
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', kind: 'image', part: 1, title: 'Esquema' },
    ],
  });

const noQuizzes = () => Promise.resolve({ ok: true as const, items: [] });

const renderLesson = (
  lessonId: string,
  props: Partial<LessonScreenProps> = {},
  options: { url?: string; signedIn?: boolean } = {},
) => {
  usePreferences.setState({ sessionUserId: options.signedIn === false ? null : USER.id });
  return render(
    <DataProvider kind="real">
      <Seeded>
        <MemoryRouter initialEntries={[options.url ?? `/clase/${lessonId}`]}>
          <LessonScreen
            lessonId={lessonId}
            loadCatalog={catalog}
            loadAccess={access()}
            loadCourseLessons={noCourses}
            loadMaterials={materials}
            loadQuizzes={noQuizzes}
            now={() => NOW}
            {...props}
          />
          <RouteState />
        </MemoryRouter>
      </Seeded>
    </DataProvider>,
  );
};

/** Lo que lleva la ruta a la que se llegó */
function RouteState() {
  return <span data-testid="ruta">{JSON.stringify(useLocation().state)}</span>;
}
const reviewAsked = () =>
  presetFromRouteState(JSON.parse(screen.getByTestId('ruta').textContent || 'null'));
/** Empezar ya con las de hoy de todos los mazos */
const START_ALL = { mode: 'today', unitId: null, start: true };

/** La clase dos tal como la arma la pantalla, para sembrar lo que el alumno ya tenía */
const CTX: LessonContext = {
  lessonId: IDS.lesson2,
  blockId: IDS.block1,
  courseTitle: 'Bloque uno',
  lessonTitle: 'Clase dos',
  subjectName: 'Materia de prueba',
};

const owned = { loadCourseLessons: mine, loadAccess: access(accessEntry()) };

/** Enciende el reloj del reproductor en ese momento, como lo haría un timeupdate */
function tick(moment: LessonMoment) {
  act(() => {
    player.source?.publish(moment);
  });
}

const tabNamed = (name: string) => screen.getByRole('tab', { name });

describe('Última clase abierta', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('al abrir una clase con acceso guarda su id para Continuar, y nada más', async () => {
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    await waitFor(() => {
      expect(readLastLesson(USER.id)?.lessonId).toBe(IDS.lesson2);
    });
    const stored = JSON.parse(
      localStorage.getItem(`studiare.lastLesson.v1.${USER.id}`) ?? '{}',
    ) as Record<string, unknown>;
    expect(Object.keys(stored)).toEqual(['lessonId', 'openedAt']);
  });

  it('una clase sin acceso no se guarda', async () => {
    renderLesson(IDS.lesson2);
    await screen.findByText(contentLaneText.lesson.noAccessTitle);
    expect(readLastLesson(USER.id)).toBeNull();
  });
});

describe('Página de clase con acceso', () => {
  it('monta el reproductor, el vencimiento, los materiales y la navegación', async () => {
    renderLesson(IDS.lesson2, owned);
    expect(await screen.findByTestId('player')).toHaveTextContent(IDS.lesson2);
    expect(screen.getByRole('heading', { level: 1, name: 'Clase dos' })).toBeVisible();
    // La duración y el vencimiento van en un solo renglón, y la descripción ya no sale
    expect(
      screen.getByText(
        `${contentLaneText.store.duration(1800)} · ${contentLaneText.lesson.accessUntil('9 de diciembre de 2027')}`,
      ),
    ).toBeVisible();
    expect(screen.queryByText('Segunda clase')).toBeNull();
    fireEvent.click(tabNamed(lessonLaneText.tabs.materials));
    expect(await screen.findByText('Guía de la clase')).toBeVisible();
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    const previous = within(nav).getByRole('link', { name: /Clase anterior/ });
    expect(previous).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
    expect(previous).toHaveAccessibleName('Clase anterior Clase uno');
    const next = within(nav).getByRole('link', { name: /Siguiente clase/ });
    expect(next).toHaveAttribute('href', `/clase/${IDS.lesson3}`);
    expect(next).toHaveAccessibleName('Siguiente clase Clase tres');
    // La que sigue se lee, no es solo una flecha
    expect(within(next).getByText(lessonLaneText.nextLesson)).toBeVisible();
    // La ayuda es igual al nombre, así el lector de pantalla no lo dice dos veces
    for (const link of [previous, next]) {
      expect(link).toHaveAttribute('title', link.getAttribute('aria-label'));
    }
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
    // Con acceso ya no hay botón para volver al bloque ni temario
    expect(screen.queryByRole('link', { name: contentLaneText.lesson.backToBlock })).toBeNull();
    expect(screen.queryByRole('heading', { name: lessonLaneText.syllabus.title })).toBeNull();
  });

  it('con acceso ya no hay migas, ni el renglón de en qué clase vas, ni la franja de pasos (lámina 11)', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    expect(
      screen.queryByRole('navigation', { name: contentLaneText.lesson.breadcrumbLabel }),
    ).toBeNull();
    expect(screen.queryByText(lessonLaneText.eyebrow(2, 3, 'Bloque uno'))).toBeNull();
    expect(screen.queryByRole('button', { name: /pendiente/ })).toBeNull();
  });

  it('sin acceso las migas son la materia y la clase', async () => {
    renderLesson(IDS.lesson2);
    await screen.findByText(contentLaneText.lesson.noAccessTitle);
    const crumbs = screen.getByRole('navigation', {
      name: contentLaneText.lesson.breadcrumbLabel,
    });
    const links = within(crumbs).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Materia de prueba', 'Clase dos']);
    expect(links[0]).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
    expect(links[1]).toHaveAttribute('href', `/clase/${IDS.lesson2}`);
    expect(links[1]).toHaveAttribute('aria-current', 'page');
  });

  it('la primera clase solo ofrece la siguiente, en su flecha', async () => {
    renderLesson(IDS.lesson1, { loadCourseLessons: mine });
    await screen.findByTestId('player');
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    expect(within(nav).getAllByRole('link')).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: /Siguiente clase/ })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson2}`,
    );
    expect(within(nav).queryByRole('link', { name: /Clase anterior/ })).toBeNull();
  });

  it('el reproductor recibe la siguiente clase con acceso, para ofrecerla al final del video', async () => {
    renderLesson(IDS.lesson1, { loadCourseLessons: mine });
    const first = await screen.findByTestId('player');
    expect(first).toHaveAttribute('data-next-href', `/clase/${IDS.lesson2}`);
    expect(first).toHaveAttribute('data-next-title', 'Clase dos');
  });

  it('si la clase que sigue tiene candado, el reproductor no ofrece ninguna', async () => {
    // El alumno tiene la uno y la dos. La tres está en la vitrina, pero no es suya
    renderLesson(IDS.lesson2, { loadCourseLessons: mine });
    const player = await screen.findByTestId('player');
    expect(player).toHaveAttribute('data-next-href', '');
    // La píldora del encabezado sí lleva a la tres, donde se puede comprar
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    expect(within(nav).getByRole('link', { name: /Siguiente clase/ })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson3}`,
    );
  });

  it('la descarga de un material llama a downloadFile con su id y entrega el archivo', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' });
    const downloadFile = vi.fn(() => Promise.resolve({ ok: true as const, blob }));
    const save = vi.fn();
    renderLesson(IDS.lesson2, { loadCourseLessons: mine, downloadFile, save });
    await screen.findByTestId('player');
    fireEvent.click(tabNamed(lessonLaneText.tabs.materials));
    fireEvent.click(await screen.findByRole('button', { name: 'Descargar Guía de la clase' }));
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith(blob, 'Guía de la clase.pdf');
    });
    expect(downloadFile).toHaveBeenCalledWith('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  });

  it('una descarga que falla avisa y no entrega nada', async () => {
    const save = vi.fn();
    renderLesson(IDS.lesson2, {
      loadCourseLessons: mine,
      downloadFile: () => Promise.resolve({ ok: false as const, reason: 'failed' as const }),
      save,
    });
    await screen.findByTestId('player');
    fireEvent.click(tabNamed(lessonLaneText.tabs.materials));
    fireEvent.click(await screen.findByRole('button', { name: 'Descargar Esquema' }));
    expect(await screen.findByText(contentLaneText.lesson.downloadFailed('Esquema'))).toBeVisible();
    expect(save).not.toHaveBeenCalled();
  });

  it('una clase que Mis cursos tiene pero la vitrina esconde se ve igual', async () => {
    renderLesson(IDS.lesson1, {
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
      loadCourseLessons: mine,
    });
    expect(await screen.findByTestId('player')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Clase uno' })).toBeVisible();
  });

  it('con un acceso de bloque de la vitrina también monta el reproductor', async () => {
    renderLesson(IDS.lesson2, {
      loadAccess: access(accessEntry({ scope: 'block', subjectId: null, blockId: IDS.block1 })),
    });
    expect(await screen.findByTestId('player')).toBeVisible();
  });
});

describe('Página de clase sin acceso', () => {
  it('no monta el reproductor, ofrece comprar la clase sola y deja volver a la materia y al bloque', async () => {
    renderLesson(IDS.lesson2);
    expect(
      await screen.findByRole('heading', { level: 2, name: contentLaneText.lesson.noAccessTitle }),
    ).toBeVisible();
    expect(screen.getByText(contentLaneText.lesson.noAccessBody)).toBeVisible();
    expect(screen.queryByTestId('player')).toBeNull();
    const panel = screen.getByRole('region', { name: t.lanes.commerce.purchase.regionLabel });
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    // Los enlaces para comprar el bloque y la materia ya no salen (lámina 53, tachada)
    expect(screen.queryByRole('link', { name: /Comprar el bloque/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Comprar la materia/ })).toBeNull();
    expect(
      screen.getByRole('link', {
        name: contentLaneText.block.backToSubject('Materia de prueba'),
      }),
    ).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
    expect(screen.getByRole('link', { name: contentLaneText.lesson.backToBlock })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba/bloque-uno',
    );
    // El mismo encabezado que con acceso, con la duración y la píldora
    expect(
      screen.getByRole('heading', { level: 1, name: 'Clase dos' }).parentElement,
    ).toHaveTextContent(contentLaneText.store.duration(1800));
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    expect(within(nav).getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByText('Guía de la clase')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('el temario marca la clase actual, el avance y los candados', async () => {
    // El alumno tiene la clase uno, vista a la mitad, y no la dos
    const onlyFirst = () => {
      const courses = myCourses();
      const block = courses.subjects[0]?.blocks[0];
      if (block) block.lessons = block.lessons.filter((lesson) => lesson.id === IDS.lesson1);
      return Promise.resolve({ ok: true as const, courses });
    };
    renderLesson(IDS.lesson2, { loadCourseLessons: onlyFirst });
    const list = await screen.findByRole('list', {
      name: lessonLaneText.syllabus.listLabel('Bloque uno'),
    });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(
      within(items[0] as HTMLElement).getByText(lessonLaneText.syllabus.watched(50)),
    ).toBeVisible();
    expect(within(items[1] as HTMLElement).getByRole('link')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      within(items[1] as HTMLElement).getByText(lessonLaneText.syllabus.hereBadge),
    ).toBeVisible();
    expect(
      within(items[2] as HTMLElement).getByText(lessonLaneText.syllabus.lockedBadge),
    ).toBeVisible();
    expect(within(items[2] as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson3}`,
    );
    expect(screen.getByText(lessonLaneText.syllabus.lockedHint)).toBeVisible();
  });

  it('sin sesión en la nube invita a crear la cuenta o a entrar, y regresa a la clase', async () => {
    useCloud.getState().set({ status: 'signed-out' });
    renderLesson(IDS.lesson2, {}, { signedIn: false });
    const sidebar = t.lanes.catalog.detail.sidebar;
    const box = await screen.findByRole('region', { name: sidebar.signInTitle });
    expect(within(box).getByRole('link', { name: sidebar.signUp })).toBeVisible();
    expect(within(box).getByRole('link', { name: sidebar.signIn })).toBeVisible();
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('una clase sin oferta lo dice y no muestra el panel', async () => {
    renderLesson(IDS.lesson3);
    expect(await screen.findByText(contentLaneText.lesson.notForSale)).toBeVisible();
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('con candado ofrece la clase sola y el botón a la ficha del curso, y dice justo eso', async () => {
    renderLesson(IDS.lesson2);
    expect(await screen.findByText(contentLaneText.lesson.noAccessBody)).toBeVisible();
    expect(
      screen.getByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: contentLaneText.lesson.seeCourse })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba/bloque-uno',
    );
    // El texto ya no promete tres compras desde aquí ni habla de bloque ni de materia
    expect(screen.queryByText(/con su bloque o con la materia/)).toBeNull();
  });

  it('una clase que no se vende sola manda a la ficha del curso, sin prometer la compra suelta', async () => {
    renderLesson(IDS.lesson3);
    expect(await screen.findByText(contentLaneText.lesson.noAccessBodyCourseOnly)).toBeVisible();
    expect(screen.getByText(contentLaneText.lesson.notForSale)).toBeVisible();
    expect(screen.getByRole('link', { name: contentLaneText.lesson.seeCourse })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba/bloque-uno',
    );
  });

  it('si ni la unidad ni el curso se venden no ofrece ir a comprarlos', async () => {
    const subject = CATALOG.subjects[0];
    if (!subject) throw new Error('Falta la materia de prueba');
    const unsold = {
      subjects: [
        {
          ...subject,
          offer: null,
          blocks: subject.blocks.map((block) => ({ ...block, offer: null })),
        },
      ],
    };
    const loadCatalog = () => Promise.resolve({ ok: true as const, catalog: unsold });
    const first = renderLesson(IDS.lesson2, { loadCatalog });
    expect(await screen.findByText(contentLaneText.lesson.noAccessBodyLessonOnly)).toBeVisible();
    expect(screen.queryByRole('link', { name: contentLaneText.lesson.seeCourse })).toBeNull();
    first.unmount();
    renderLesson(IDS.lesson3, { loadCatalog });
    expect(await screen.findByText(contentLaneText.lesson.noAccessBodyNotForSale)).toBeVisible();
    expect(screen.queryByRole('link', { name: contentLaneText.lesson.seeCourse })).toBeNull();
  });

  it('la clase de muestra monta el reproductor sin acceso, pero no sus materiales', async () => {
    renderLesson(IDS.lesson1);
    expect(await screen.findByTestId('player')).toBeVisible();
    expect(screen.getByText(contentLaneText.lesson.sampleNotice)).toBeVisible();
    expect(screen.queryByText(contentLaneText.lesson.materialsTitle)).toBeNull();
  });

  it('con otro dispositivo activo manda a Dispositivos y no ofrece comprar', async () => {
    renderLesson(IDS.lesson2, {
      loadCourseLessons: () => Promise.resolve({ ok: false, reason: 'device' }),
      loadAccess: () => Promise.resolve({ ok: false, reason: 'device' }),
    });
    expect(await screen.findByText(contentLaneText.myCourses.deviceTitle)).toBeVisible();
    expect(screen.queryByTestId('player')).toBeNull();
    expect(
      screen.getByRole('link', { name: contentLaneText.myCourses.devicesLink }),
    ).toHaveAttribute('href', '/acceso/dispositivos');
    expect(screen.queryByText(contentLaneText.lesson.noAccessTitle)).toBeNull();
    expect(
      screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel }),
    ).toBeNull();
  });

  it('el panel muestra solo el temario con candados, sin pestañas ni herramientas', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson2);
    const panel = await screen.findByRole('complementary', { name: lessonLaneText.panelLabel });
    expect(
      within(panel).getByRole('heading', { name: lessonLaneText.syllabus.title }),
    ).toBeVisible();
    expect(within(panel).queryByRole('tablist')).toBeNull();
    expect(within(panel).queryByRole('tab')).toBeNull();
    // Clase uno es de muestra y queda abierta. Dos y tres tienen candado
    const list = within(panel).getByRole('list', {
      name: lessonLaneText.syllabus.listLabel('Bloque uno'),
    });
    expect(within(list).getAllByText(lessonLaneText.syllabus.lockedBadge)).toHaveLength(2);
    expect(within(list).getByRole('link', { name: /Clase dos/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('button', { name: lessonLaneText.notes.saveDoubt })).toBeNull();
  });

  it('si ya tenía apuntes de la clase ofrece abrirlos en Estudio', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson2);
    const api = await seededApi();
    const outline = await ensureLessonOutline(api, USER, CTX);
    const panel = await screen.findByRole('complementary', { name: lessonLaneText.panelLabel });
    const link = await within(panel).findByRole('link', {
      name: lessonLaneText.syllabus.study.notes,
    });
    expect(link).toHaveAttribute('href', `/apuntes?apunte=${outline.id}`);
  });
});

/** La base ya sembrada de la pantalla en curso */
async function seededApi(): Promise<DataApi> {
  await waitFor(() => {
    expect(captured).toBeDefined();
  });
  return captured as DataApi;
}

describe('Página de clase, estados', () => {
  it('una clase que no está en ningún lado es no encontrada, con el enlace a la tienda', async () => {
    renderLesson('99999999-9999-4999-8999-999999999999');
    expect(await screen.findAllByText(contentLaneText.lesson.notFoundTitle)).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: contentLaneText.subject.backToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('si fallan Mis cursos y los accesos, hay error con reintento y nunca la compra', async () => {
    renderLesson(IDS.lesson2, {
      loadCourseLessons: () => Promise.resolve({ ok: false, reason: 'failed' }),
      loadAccess: () => Promise.reject(new Error('sin red')),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(contentLaneText.lesson.errorTitle);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Clase');
    expect(screen.getByRole('button', { name: t.states.error.retry })).toBeVisible();
    expect(screen.queryByRole('link', { name: contentLaneText.lesson.seeCourse })).toBeNull();
  });

  it('si la vitrina falla y Mis cursos no la tiene, hay error con reintento', async () => {
    renderLesson(IDS.lesson2, {
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(contentLaneText.lesson.errorTitle);
    expect(screen.getByRole('button', { name: t.states.error.retry })).toBeVisible();
  });

  it('muestra el cargando', async () => {
    renderLesson(IDS.lesson2);
    expect(await screen.findByRole('status')).toHaveTextContent(contentLaneText.lesson.loading);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Clase');
  });
});

describe('Página de clase, debajo del video (lámina 11)', () => {
  afterEach(() => {
    localStorage.clear();
  });

  const quizId = '99999999-9999-4999-8999-999999999991';
  const withQuiz = () =>
    Promise.resolve({
      ok: true as const,
      items: [
        {
          id: quizId,
          title: 'Repaso de la clase',
          scope: 'lesson' as const,
          timeLimitSeconds: null,
          questionCount: 4,
          status: 'published' as const,
        },
      ],
    });

  it('en computadora va el temario de la unidad, sin repasar todos los mazos ni la tarjeta de la clase siguiente', async () => {
    localStorage.clear();
    setDesktop(true);
    renderLesson(IDS.lesson2, { ...owned, loadQuizzes: withQuiz });
    await screen.findByText('Repaso de la clase');
    // Las tarjetas de la clase están en su pestaña, al lado. El enlace a todos los mazos queda en el teléfono
    expect(screen.queryByRole('link', { name: lessonLaneText.reviewCards })).toBeNull();
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(syllabus).toBeVisible();
    expect(within(syllabus).getByText(/^0 de \d+ clases vistas de esta unidad$/)).toBeVisible();
    // La clase siguiente solo sale en su flecha del encabezado
    expect(screen.getAllByRole('link', { name: /Siguiente clase/ })).toHaveLength(1);
  });

  it('en computadora video, panel y lo de abajo son una sola rejilla, y el panel abarca las dos filas', async () => {
    localStorage.clear();
    setDesktop(true);
    renderLesson(IDS.lesson2, { ...owned, loadQuizzes: withQuiz });
    const quiz = await screen.findByText('Repaso de la clase');
    const panel = screen.getByRole('complementary', { name: lessonLaneText.panelLabel });
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    const grid = panel.parentElement as HTMLElement;
    expect(grid.children).toHaveLength(3);
    const [video, second, below] = [...grid.children];
    expect(video).toHaveAttribute('data-lesson-video');
    expect(second).toBe(panel);
    expect(panel).toHaveClass('lesson-wide:row-span-2');
    // Debajo del video van el cuestionario con los materiales y, a su derecha, el temario
    expect(below).toContainElement(quiz);
    const columns = below?.firstElementChild;
    expect(columns?.lastElementChild).toBe(syllabus);
    // Las dos columnas salen solo cuando el video mide 42 rem. Con menos van una sobre otra
    expect(below).toHaveClass('@container');
    expect(columns).toHaveClass(
      'grid-cols-1',
      '@min-[42rem]:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]',
    );
  });

  it('sin cuestionario ni materiales el temario ocupa todo el ancho', async () => {
    localStorage.clear();
    setDesktop(true);
    renderLesson(IDS.lesson1);
    await screen.findByTestId('player');
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    await waitFor(() => {
      expect(syllabus.parentElement?.children).toHaveLength(1);
    });
  });

  it('el temario dice cuánto llevas visto de cada clase', async () => {
    localStorage.clear();
    setDesktop(true);
    const { recordLocalWatch } = await import('@/features/video/localWatch');
    usePreferences.setState({ sessionUserId: USER.id });
    recordLocalWatch(USER.id, IDS.lesson2, 1, 240, 600);
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(await within(syllabus).findByText('Visto 40 %')).toBeVisible();
  });

  it('un cuestionario contestado dice su último resultado, y lo visto en este dispositivo cuenta en el temario', async () => {
    localStorage.clear();
    setDesktop(true);
    const { recordQuizScore } = await import('@/features/quiz/localQuizScores');
    const { recordLocalWatch } = await import('@/features/video/localWatch');
    usePreferences.setState({ sessionUserId: USER.id });
    recordQuizScore(quizId, 75);
    recordLocalWatch(USER.id, IDS.lesson2, 1, 595, 600);
    renderLesson(IDS.lesson2, { ...owned, loadQuizzes: withQuiz });
    await screen.findByText('Repaso de la clase');
    expect(await screen.findByText(contentLaneText.quiz.lastScore(75))).toBeVisible();
    expect(await screen.findByText(/^1 de \d+ clases vistas de esta unidad$/)).toBeVisible();
  });
});

const NEXT_UNIT_LESSON = '33333333-3333-4333-8333-333333333341';
/** El catálogo de prueba con una clase en la unidad dos */
const withSecondUnit = () => {
  const subject = CATALOG.subjects[0];
  const first = subject?.blocks[0];
  const second = subject?.blocks[1];
  if (!subject || !first || !second) throw new Error('Falta la materia de prueba');
  const lesson = {
    id: NEXT_UNIT_LESSON,
    blockId: second.id,
    title: 'Clase cuatro',
    description: '',
    durationSeconds: 600,
    position: 0,
    isFreeSample: false,
    offer: null,
  };
  return Promise.resolve({
    ok: true as const,
    catalog: { subjects: [{ ...subject, blocks: [first, { ...second, lessons: [lesson] }] }] },
  });
};

describe('La clase cruza a la unidad que sigue', () => {
  it('en la última clase de la unidad, Siguiente clase y el aviso del video llevan a la unidad siguiente', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson3, { ...owned, loadCatalog: withSecondUnit });
    const playerBox = await screen.findByTestId('player');
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    expect(within(nav).getByRole('link', { name: /Siguiente clase/ })).toHaveAttribute(
      'href',
      `/clase/${NEXT_UNIT_LESSON}`,
    );
    expect(playerBox).toHaveAttribute('data-next-href', `/clase/${NEXT_UNIT_LESSON}`);
    // El temario dice que es el de la unidad y ofrece la que sigue
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(
      within(syllabus).getByRole('link', { name: lessonLaneText.syllabus.nextUnit('Bloque dos') }),
    ).toHaveAttribute('href', `/clase/${NEXT_UNIT_LESSON}`);
  });

  it('sin acceso a la unidad siguiente no hay Siguiente clase, y el temario manda a verla en el curso', async () => {
    setDesktop(true);
    // Acceso solo a la unidad uno
    renderLesson(IDS.lesson3, {
      loadCourseLessons: mine,
      loadAccess: access(accessEntry({ scope: 'block', blockId: IDS.block1 })),
      loadCatalog: withSecondUnit,
    });
    const playerBox = await screen.findByTestId('player');
    expect(screen.queryByRole('link', { name: /Siguiente clase/ })).toBeNull();
    expect(playerBox).toHaveAttribute('data-next-href', '');
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(
      within(syllabus).getByRole('link', {
        name: lessonLaneText.syllabus.nextUnitInCourse('Bloque dos'),
      }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba/bloque-dos');
  });

  it('en la última unidad no ofrece ninguna unidad siguiente', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson3, owned);
    await screen.findByTestId('player');
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(within(syllabus).queryByRole('link', { name: /unidad/i })).toBeNull();
  });
});

describe('Marcar como vista', () => {
  afterEach(() => {
    localStorage.clear();
  });

  const marks = lessonLaneText.seenMark;
  /** Mis cursos con un servidor que ya guarda marcas. La clase dos llega marcada o no */
  const withMarks = (marked: boolean) => () => {
    const courses = myCourses();
    const second = courses.subjects[0]?.blocks[0]?.lessons[1];
    if (second) second.seenMarked = marked;
    return Promise.resolve({
      ok: true as const,
      courses: { ...courses, seenMarksAvailable: true },
    });
  };
  const ownedWithMarks = (marked: boolean) => ({
    loadCourseLessons: withMarks(marked),
    loadAccess: access(accessEntry()),
  });
  /** Lo mismo con la clase tres también suya, que es la última de la unidad */
  const wholeUnit = async () => {
    const mineNow = await withMarks(false)();
    const first = mineNow.courses.subjects[0]?.blocks[0];
    const second = first?.lessons[1];
    if (!first || !second) throw new Error('Falta la unidad de prueba');
    first.lessons.push({ ...second, id: IDS.lesson3, title: 'Clase tres', position: 2 });
    return mineNow;
  };

  it('marca la clase, lo guarda en el servidor y el temario la cuenta como vista', async () => {
    localStorage.clear();
    setDesktop(true);
    const setLessonSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: true }));
    renderLesson(IDS.lesson2, { ...ownedWithMarks(false), setLessonSeen });
    const button = await screen.findByRole('button', { name: marks.mark });
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(within(syllabus).getByText(/^0 de \d+ clases vistas de esta unidad$/)).toBeVisible();
    fireEvent.click(button);
    expect(setLessonSeen).toHaveBeenCalledExactlyOnceWith(IDS.lesson2, true);
    expect(await screen.findByRole('button', { name: marks.unmark })).toBeVisible();
    expect(within(syllabus).getByText(/^1 de \d+ clases vistas de esta unidad$/)).toBeVisible();
    expect(within(syllabus).getByText(marks.badge)).toBeVisible();
    // Todavía queda una clase en la unidad, así que no ofrece pasar a otra cosa
    expect(screen.queryByRole('link', { name: lessonLaneText.afterUnit.review })).toBeNull();
    // El reproductor sigue montado. Marcar no lo vuelve a cargar
    expect(screen.getByTestId('player')).toHaveTextContent(IDS.lesson2);
  });

  it('al marcar la última de la unidad ofrece la unidad que sigue, y antes no', async () => {
    localStorage.clear();
    const setLessonSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: true }));
    renderLesson(IDS.lesson3, {
      loadCourseLessons: wholeUnit,
      loadAccess: access(accessEntry()),
      setLessonSeen,
      loadCatalog: withSecondUnit,
    });
    const name = lessonLaneText.afterUnit.nextUnitName('Bloque dos');
    const button = await screen.findByRole('button', { name: marks.mark });
    expect(screen.queryByRole('link', { name })).toBeNull();
    fireEvent.click(button);
    const step = await screen.findByRole('link', { name });
    expect(step).toHaveAttribute('href', `/clase/${NEXT_UNIT_LESSON}`);
    expect(step).toHaveTextContent(lessonLaneText.afterUnit.nextUnit);
    expect(screen.getByText(lessonLaneText.afterUnit.announceUnit('Bloque dos'))).toHaveAttribute(
      'role',
      'status',
    );
    // Lleva a la misma clase que Siguiente clase, y queda un solo botón
    expect(screen.queryByRole('link', { name: /Siguiente clase/ })).toBeNull();
  });

  it('al marcar la última sin otra unidad abierta ofrece repasar', async () => {
    localStorage.clear();
    const setLessonSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: true }));
    renderLesson(IDS.lesson3, {
      loadCourseLessons: wholeUnit,
      loadAccess: access(accessEntry({ scope: 'block', blockId: IDS.block1 })),
      setLessonSeen,
      loadCatalog: withSecondUnit,
    });
    fireEvent.click(await screen.findByRole('button', { name: marks.mark }));
    const review = await screen.findByRole('link', { name: lessonLaneText.afterUnit.review });
    expect(review).toHaveAttribute('href', '/repasar');
    fireEvent.click(review);
    expect(reviewAsked()).toEqual(START_ALL);
  });

  it('en el temario una clase marcada dice Vista y no además su porcentaje', async () => {
    localStorage.clear();
    setDesktop(true);
    const { recordLocalWatch } = await import('@/features/video/localWatch');
    usePreferences.setState({ sessionUserId: USER.id });
    recordLocalWatch(USER.id, IDS.lesson2, 1, 240, 600);
    renderLesson(IDS.lesson2, ownedWithMarks(true));
    await screen.findByTestId('player');
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(await within(syllabus).findByText(marks.badge)).toBeVisible();
    expect(within(syllabus).queryByText('Visto 40 %')).toBeNull();
  });

  it('una clase que llega marcada ofrece desmarcarla, y al quitarla deja de contar', async () => {
    localStorage.clear();
    setDesktop(true);
    const setLessonSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: false }));
    renderLesson(IDS.lesson2, { ...ownedWithMarks(true), setLessonSeen });
    const button = await screen.findByRole('button', { name: marks.unmark });
    const syllabus = screen.getByRole('complementary', { name: lessonLaneText.syllabus.title });
    expect(within(syllabus).getByText(/^1 de \d+ clases vistas de esta unidad$/)).toBeVisible();
    fireEvent.click(button);
    expect(setLessonSeen).toHaveBeenCalledExactlyOnceWith(IDS.lesson2, false);
    expect(await screen.findByRole('button', { name: marks.mark })).toBeVisible();
    expect(within(syllabus).getByText(/^0 de \d+ clases vistas de esta unidad$/)).toBeVisible();
    expect(within(syllabus).queryByText(marks.badge)).toBeNull();
  });

  it('si el servidor no la guarda, la marca regresa a como estaba y lo dice', async () => {
    const setLessonSeen = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: 'failed' as const }),
    );
    renderLesson(IDS.lesson2, { ...ownedWithMarks(false), setLessonSeen });
    fireEvent.click(await screen.findByRole('button', { name: marks.mark }));
    expect(await screen.findByText(marks.errorFailed)).toBeVisible();
    expect(screen.getByRole('button', { name: marks.mark })).toBeVisible();
    expect(screen.queryByRole('button', { name: marks.unmark })).toBeNull();
  });

  it('con un servidor que todavía no guarda marcas el botón no aparece', async () => {
    const setLessonSeen = vi.fn();
    renderLesson(IDS.lesson2, { ...owned, setLessonSeen });
    await screen.findByTestId('player');
    expect(screen.queryByRole('button', { name: marks.mark })).toBeNull();
    expect(screen.queryByRole('button', { name: marks.unmark })).toBeNull();
    expect(setLessonSeen).not.toHaveBeenCalled();
  });

  it('la clase de muestra, sin acceso, se ve pero no se marca', async () => {
    renderLesson(IDS.lesson1, {
      loadCourseLessons: () =>
        Promise.resolve({ ok: true as const, courses: { subjects: [], seenMarksAvailable: true } }),
    });
    await screen.findByTestId('player');
    expect(screen.getByText(contentLaneText.lesson.sampleNotice)).toBeVisible();
    expect(screen.queryByRole('button', { name: marks.mark })).toBeNull();
  });
});

describe('Página de clase, cuestionarios', () => {
  it('lista los cuestionarios de la clase con su enlace al reproductor', async () => {
    setDesktop(true);
    const quizId = '99999999-9999-4999-8999-999999999991';
    renderLesson(IDS.lesson2, {
      ...owned,
      loadQuizzes: () =>
        Promise.resolve({
          ok: true as const,
          items: [
            {
              id: quizId,
              title: 'Repaso de la clase',
              scope: 'lesson' as const,
              timeLimitSeconds: null,
              questionCount: 4,
              status: 'published' as const,
            },
          ],
        }),
    });
    expect(
      await screen.findByRole('heading', { name: contentLaneText.quiz.sectionTitle }),
    ).toBeVisible();
    expect(screen.getByText('Repaso de la clase')).toBeVisible();
    expect(
      screen.getByRole('link', { name: contentLaneText.quiz.startFor('Repaso de la clase') }),
    ).toHaveAttribute('href', `/cuestionario/${quizId}?clase=${IDS.lesson2}`);
  });

  it('sin acceso a la clase no pide ni pinta cuestionarios', async () => {
    const loadQuizzes = vi.fn(noQuizzes);
    renderLesson(IDS.lesson2, { loadQuizzes });
    await screen.findByRole('heading', { level: 1, name: 'Clase dos' });
    expect(loadQuizzes).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: contentLaneText.quiz.sectionTitle })).toBeNull();
  });

  it('en el teléfono el cuestionario es su propia pestaña', async () => {
    const quizId = '99999999-9999-4999-8999-999999999991';
    renderLesson(IDS.lesson2, {
      ...owned,
      loadQuizzes: () =>
        Promise.resolve({
          ok: true as const,
          items: [
            {
              id: quizId,
              title: 'Repaso de la clase',
              scope: 'lesson' as const,
              timeLimitSeconds: null,
              questionCount: 4,
              status: 'published' as const,
            },
          ],
        }),
    });
    await screen.findByTestId('player');
    expect(screen.queryByText('Repaso de la clase')).toBeNull();
    fireEvent.click(tabNamed(lessonLaneText.tabs.quiz));
    expect(await screen.findByText('Repaso de la clase')).toBeVisible();
    // En el teléfono el botón mide los 44 px de un dedo, y un nombre muy largo se parte en vez de salirse
    expect(
      screen.getByRole('link', { name: contentLaneText.quiz.startFor('Repaso de la clase') }),
    ).toHaveClass('max-lg:min-h-11');
    expect(screen.getByText('Repaso de la clase')).toHaveClass('wrap-anywhere');
  });

  it('a 360 px el título largo y el nombre de un material se parten, y Descargar mide 44 px', async () => {
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    expect(screen.getByRole('heading', { level: 1, name: 'Clase dos' })).toHaveClass(
      'wrap-anywhere',
    );
    fireEvent.click(tabNamed(lessonLaneText.tabs.materials));
    const material = await screen.findByText('Guía de la clase');
    expect(material.parentElement).toHaveClass('wrap-anywhere');
    // Es un botón redondo de 44 px en cualquier ancho
    expect(screen.getByRole('button', { name: 'Descargar Guía de la clase' })).toHaveClass(
      'size-touch',
    );
  });
});

describe('Pestañas de la clase', () => {
  it('en el teléfono van Apuntes, Tarjetas, Mis dudas, Cuestionario, Materiales y Temario con las flechas del teclado', async () => {
    // Mientras los cuestionarios cargan su pestaña está. Sin cuestionarios se va, y aquí se cuentan todas
    renderLesson(IDS.lesson2, { ...owned, loadQuizzes: () => new Promise(() => undefined) });
    await screen.findByTestId('player');
    const list = screen.getByRole('tablist', { name: lessonLaneText.sectionsLabel });
    const names = within(list)
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(names).toEqual([
      'Apuntes',
      'Tarjetas',
      'Mis dudas',
      'Cuestionario',
      'Materiales',
      'Temario',
    ]);
    // Si no caben se recorren de lado sin pintar barra de desplazamiento, como las materias del catálogo. Solo en el
    // teléfono. En computadora la barra se queda, para que con el ratón se vea que hay más pestañas
    const phoneOnly = [
      '[-ms-overflow-style:none]',
      '[scrollbar-width:none]',
      '[&::-webkit-scrollbar]:hidden',
    ];
    const classes = list.className.split(/\s+/);
    for (const hide of phoneOnly) {
      expect(classes).toContain(`max-lg:${hide}`);
      expect(classes).not.toContain(hide);
    }
    // A 360 px no caben. lesson.css deja un margen a cada lado donde asoma la pestaña vecina (lessonTabs.test.ts)
    expect(classes).toContain('lesson-tabs');
    const first = tabNamed('Apuntes');
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(tabNamed('Tarjetas')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel', { name: 'Apuntes' })).toBeVisible();
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(tabNamed('Tarjetas')).toHaveAttribute('aria-selected', 'true');
    expect(tabNamed('Tarjetas')).toHaveFocus();
    fireEvent.keyDown(tabNamed('Tarjetas'), { key: 'End' });
    expect(tabNamed('Temario')).toHaveAttribute('aria-selected', 'true');
    // El temario trae el enlace para repasar todos los mazos y el avance del curso
    expect(screen.getByRole('tabpanel', { name: 'Temario' })).toHaveTextContent(
      lessonLaneText.reviewCards,
    );
    fireEvent.keyDown(tabNamed('Temario'), { key: 'ArrowRight' });
    expect(tabNamed('Apuntes')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: lessonLaneText.tabs.lesson })).toBeNull();
    fireEvent.click(tabNamed('Temario'));
    fireEvent.click(screen.getByRole('link', { name: lessonLaneText.reviewCards }));
    expect(reviewAsked()).toEqual(START_ALL);
  });

  it('la clase de muestra, sin acceso, no lleva la pestaña de Materiales', async () => {
    // Mientras los cuestionarios cargan su pestaña está, y así no depende de qué tan rápido lleguen
    renderLesson(IDS.lesson1, { loadQuizzes: () => new Promise(() => undefined) });
    await screen.findByTestId('player');
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Apuntes',
      'Tarjetas',
      'Mis dudas',
      'Cuestionario',
      'Temario',
    ]);
  });

  it('si la clase no tiene cuestionarios, su pestaña se va al terminar de cargar', async () => {
    renderLesson(IDS.lesson1);
    await screen.findByTestId('player');
    await waitFor(() => {
      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
        'Apuntes',
        'Tarjetas',
        'Mis dudas',
        'Temario',
      ]);
    });
  });

  it('el reproductor sigue montado al cambiar de pestaña', async () => {
    renderLesson(IDS.lesson2, owned);
    const video = await screen.findByTestId('player');
    fireEvent.click(tabNamed('Tarjetas'));
    fireEvent.click(tabNamed('Materiales'));
    expect(screen.getByTestId('player')).toBe(video);
  });

  it('en computadora el panel lleva Apuntes, Tarjetas y Mis dudas, y el cuestionario y los materiales quedan fuera de él', async () => {
    setDesktop(true);
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    const panel = screen.getByRole('complementary', { name: lessonLaneText.panelLabel });
    const names = within(panel)
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(names).toEqual(['Apuntes', 'Tarjetas', 'Mis dudas']);
    expect(within(panel).getByRole('tablist', { name: lessonLaneText.panelLabel })).toBeVisible();
    expect(tabNamed('Apuntes')).toHaveAttribute('aria-selected', 'true');
    // La barra de pestañas del teléfono no existe en computadora
    expect(screen.queryByRole('tablist', { name: lessonLaneText.sectionsLabel })).toBeNull();
    // La transcripción está tras una bandera apagada
    expect(within(panel).queryByRole('tab', { name: lessonLaneText.tabs.transcript })).toBeNull();
    expect(screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel })).toBeVisible();
    // Los materiales van debajo del video, no en el panel
    const materialsTitle = await screen.findByRole('heading', {
      name: contentLaneText.lesson.materialsTitle,
    });
    expect(panel).not.toContainElement(materialsTitle);
    expect(await screen.findByText('Guía de la clase')).toBeVisible();
  });
});

const SUPPORT: MySubjectSupport = {
  subjectId: IDS.subject,
  subjectSlug: 'materia-de-prueba',
  subjectTitle: 'Materia de prueba',
  instructorName: 'Dra. Prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'whatsapp',
  whatsapp: '+5215500000000',
  replyHoursMin: 2,
  replyHoursMax: 24,
  serviceHours: null,
  liveUrl: null,
  liveSlot: null,
  hasLive: true,
  groupMax: 5,
  group: null,
};
const withSupport = {
  supportOptions: {
    enabled: true,
    api: { loadMine: () => Promise.resolve({ ok: true as const, subjects: [SUPPORT] }) },
  },
};

describe('Apuntes de la clase', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** Abre Apuntes con una línea ya guardada, la que queda con el cursor */
  async function openNotes(
    seedLine = 'No entendí por qué el plexo braquial nace de C5 a T1',
    props: Partial<LessonScreenProps> = {},
  ) {
    renderLesson(IDS.lesson2, { ...owned, ...props });
    const api = await seededApi();
    await screen.findByTestId('player');
    // Apuntes es la pestaña con la que abre la clase. Se sale de ella para sembrar la línea, y al volver el editor
    // la carga ya guardada
    fireEvent.click(tabNamed(lessonLaneText.tabs.cards));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: lessonLaneText.notes.saveDoubt })).toBeNull();
    });
    const outline = await ensureLessonOutline(api, USER, CTX);
    const lineId = newId();
    await saveOutline(api, USER, {
      outlineId: outline.id,
      nodes: [{ id: lineId, text: seedLine, children: [] }],
    });
    fireEvent.click(tabNamed(lessonLaneText.tabs.notes));
    // Estas pruebas son del esquema. Un apunte vacío abre por minuto (LessonStudy.test.tsx)
    fireEvent.click(await screen.findByRole('button', { name: lessonStudyPanelText.view.outline }));
    await screen.findByRole('textbox', { name: t.outlines.editor.label }, { timeout: 20_000 });
    // Al abrir, el editor avisa su primera línea y su primer cambio. Se espera a que termine, como un alumno que
    // tarda en pulsar un botón
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    return { api, outlineId: outline.id, lineId, seedLine };
  }

  /** El aviso de la duda, que es la región viva del panel */
  const feedback = () => document.querySelector('.lesson-notes__feedback');
  const saveButton = () => screen.getByRole('button', { name: lessonLaneText.notes.saveDoubt });
  /** Pulsa Guardar duda hasta que el editor ya dijo en qué línea está el cursor, que tarda un instante al abrir */
  async function pressSave() {
    await waitFor(() => {
      // Mientras guarda el minuto el aviso sigue vacío y el botón está apagado, así un segundo clic no hace nada
      const shown = feedback()?.textContent ?? '';
      if (shown === '' || shown === lessonLaneText.notes.doubtNoLine) fireEvent.click(saveButton());
      expect(feedback()).not.toBeEmptyDOMElement();
      expect(feedback()).not.toHaveTextContent(lessonLaneText.notes.doubtNoLine);
    });
  }

  it('Guardar duda deja la línea en Mis dudas con su minuto, lo anuncia y ata la línea al video', async () => {
    const { api, outlineId, lineId, seedLine } = await openNotes();
    tick({ part: 1, seconds: 754.4 });
    await pressSave();
    expect(await screen.findByText(lessonLaneText.notes.doubtSavedAt('12:34'))).toBeVisible();
    // Sin WhatsApp del instructor el aviso no habla del botón verde
    expect(feedback()).not.toHaveTextContent(lessonLaneText.notes.doubtSendHint);
    expect(readDoubts(USER.id)).toMatchObject([
      {
        subjectSlug: 'materia-de-prueba',
        lessonId: IDS.lesson2,
        lessonTitle: 'Clase dos',
        text: seedLine,
        moment: { part: 1, seconds: 754 },
        sentAt: null,
      },
    ]);
    const stored = await api.repos.outlines.get(outlineId);
    expect(stored?.moments?.[lineId]).toEqual({ part: 1, seconds: 754 });
    const jump = await screen.findByRole('button', {
      name: lessonLaneText.notes.goToMoment('12:34'),
    });
    fireEvent.click(jump);
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 754 });
    // La carpeta Mis dudas ya la trae
    fireEvent.click(tabNamed(lessonLaneText.tabs.doubts));
    expect(await screen.findByText(seedLine)).toBeVisible();
  });

  it('con el reloj apagado la duda se guarda sin minuto, y la misma duda no se guarda dos veces', async () => {
    const { api, outlineId, seedLine } = await openNotes();
    expect(saveButton()).toBeEnabled();
    expect(feedback()).toBeEmptyDOMElement();
    await pressSave();
    expect(feedback()).toHaveTextContent(lessonLaneText.notes.doubtSaved);
    expect(feedback()).toHaveAttribute('aria-live', 'polite');
    expect(readDoubts(USER.id)).toMatchObject([{ text: seedLine, moment: null }]);
    expect((await api.repos.outlines.get(outlineId))?.moments ?? {}).toEqual({});
    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(feedback()).toHaveTextContent(lessonLaneText.notes.doubtRepeated);
    });
    expect(readDoubts(USER.id)).toHaveLength(1);
    // Los apuntes siguen ahí para escribir
    expect(screen.getByRole('textbox', { name: t.outlines.editor.label })).toBeVisible();
  });

  it('sin una línea escrita Guardar duda no guarda nada y dice qué falta', async () => {
    await openNotes('');
    fireEvent.click(saveButton());
    expect(feedback()).toHaveTextContent(lessonLaneText.notes.doubtNoLine);
    expect(readDoubts(USER.id)).toEqual([]);
  });

  it('el botón de WhatsApp manda todas las dudas pendientes del curso y las deja como enviadas', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { seedLine } = await openNotes(undefined, withSupport);
    await pressSave();
    expect(readDoubts(USER.id)).toHaveLength(1);
    // Guardar no es mandar. El aviso dice el paso que falta y el botón verde lleva la cuenta de lo pendiente
    expect(feedback()).toHaveTextContent(lessonLaneText.notes.doubtSendHint);
    const send = await screen.findByRole('button', { name: lessonLaneText.notes.sendDoubts });
    expect(send).toHaveTextContent('1');
    fireEvent.click(send);
    expect(send).toHaveTextContent('');
    expect(open).toHaveBeenCalledTimes(1);
    const link = decodeURIComponent(String(open.mock.calls[0]?.[0]));
    expect(link).toContain('wa.me/5215500000000');
    expect(link).toContain('Dra. Prueba');
    expect(link).toContain('Clase «Clase dos»');
    expect(link).toContain(`1. ${seedLine}`);
    expect(readDoubts(USER.id)[0]?.sentAt).not.toBeNull();
    fireEvent.click(tabNamed(lessonLaneText.tabs.doubts));
    expect(await screen.findByText(lessonLaneText.doubts.sent)).toBeVisible();
    open.mockRestore();
  });

  it('sin seguimiento en el curso no hay botón de WhatsApp, y Mis dudas lo dice', async () => {
    await openNotes();
    expect(screen.queryByRole('button', { name: lessonLaneText.notes.sendDoubts })).toBeNull();
    fireEvent.click(tabNamed(lessonLaneText.tabs.doubts));
    expect(await screen.findByText(lessonLaneText.doubts.noSupport)).toBeVisible();
    expect(screen.getByText(lessonLaneText.doubts.empty)).toBeVisible();
  });

  it('la ayuda va en su botón y al abrirla trae un ejemplo de cada marca', async () => {
    await openNotes();
    const help = lessonLaneText.notes.marksHelp;
    expect(screen.queryByText(help.intro)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: lessonStudyPanelText.help.open }));
    expect(screen.getByText(help.intro)).toBeVisible();
    for (const row of help.rows) expect(screen.getByText(row.example)).toBeVisible();
  });

  it('las ayudas que ya no se ven siguen para el lector de pantalla', async () => {
    await openNotes();
    const save = saveButton();
    expect(save).toHaveAccessibleDescription(lessonLaneText.notes.saveDoubtHint);
    const editor = screen.getByRole('textbox', { name: t.outlines.editor.label });
    await waitFor(() => {
      expect(editor).toHaveAccessibleDescription(t.outlines.editor.escapeHint);
    });
    // Solo para el lector de pantalla
    const hintId = save.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(hintId)).toHaveClass('sr-only');
    expect(document.getElementById(editor.getAttribute('aria-describedby') ?? '')).toHaveClass(
      'sr-only',
    );
    // El aviso de guardado sigue, discreto
    expect(
      screen.getAllByRole('status').some((node) => node.textContent === t.outlines.editor.saved),
    ).toBe(true);
  });

  it('el esquema lleva sus herramientas en una fila con nombre, arriba de la barra de siempre', async () => {
    setDesktop(true);
    await openNotes();
    const editor = t.outlines.editor;
    const notes = document.querySelector('.lesson-notes');
    // Los apuntes llenan el panel, que es una columna, así la barra queda al pie
    expect(notes).toHaveClass('flex-1');
    expect(notes?.parentElement).toBe(screen.getByRole('tabpanel', { name: 'Apuntes' }));
    const toolbar = screen.getByRole('toolbar', { name: editor.toolbar });
    const tools = within(toolbar).getAllByRole('button');
    const names = [
      editor.indent,
      editor.outdent,
      editor.insertTag,
      editor.insertLink,
      editor.undo,
      editor.redo,
    ];
    expect(tools.map((tool) => tool.getAttribute('aria-label'))).toEqual(names);
    expect(tools.map((tool) => tool.title)).toEqual(names);
    // Sin recuadro ni leyendas del editor. La ayuda va en su botón
    const textbox = screen.getByRole('textbox', { name: editor.label });
    expect(textbox).toHaveClass('outline-notes');
    expect(screen.queryByText(editor.marksLabel)).toBeNull();
    // Tarjeta, Duda y Minuto van después, en el mismo pie
    const foot = toolbar.parentElement as HTMLElement;
    const card = within(foot).getByRole('button', { name: editor.cardLabel });
    expect(card).toHaveTextContent(lessonLaneText.notes.createCard);
    expect(toolbar.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(foot).getByRole('button', { name: lessonLaneText.notes.saveDoubt })).toBe(
      saveButton(),
    );
    expect(
      within(foot).getByRole('button', { name: lessonStudyPanelText.composer.minute }),
    ).toBeVisible();
  });

  it('en el teléfono las herramientas van arriba, antes del texto, y Tarjeta abajo con las demás', async () => {
    await openNotes();
    const editor = t.outlines.editor;
    const toolbar = screen.getByRole('toolbar', { name: editor.toolbar });
    const textbox = screen.getByRole('textbox', { name: editor.label });
    expect(toolbar.compareDocumentPosition(textbox)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(toolbar).queryByRole('button', { name: editor.cardLabel })).toBeNull();
    const card = screen.getByRole('button', { name: editor.cardLabel });
    expect(textbox.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // Con su palabra a la vista en cualquier ancho, no solo el dibujo
    expect(within(card).getByText(editor.card).className).not.toMatch(/hidden|sr-only/);
    expect(saveButton()).not.toHaveClass('bg-primary');
  });

  it('sin internet dice que se guardó en este dispositivo, y con internet lo de siempre', async () => {
    await openNotes();
    const copy = t.outlines.editor;
    await screen.findByText(copy.saved);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      act(() => {
        window.dispatchEvent(new Event('offline'));
      });
      expect(await screen.findByText(copy.savedOffline)).toBeInTheDocument();
      expect(screen.queryByText(copy.saved)).toBeNull();
      online.mockReturnValue(true);
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      expect(await screen.findByText(copy.saved)).toBeInTheDocument();
    } finally {
      online.mockRestore();
    }
  });

  it('el minuto guardado sigue ahí cuando el reloj se apaga, pero solo como texto', async () => {
    await openNotes();
    tick({ part: 1, seconds: 60 });
    await pressSave();
    await screen.findByRole('button', { name: lessonLaneText.notes.goToMoment('1:00') });
    act(() => {
      player.source?.clear();
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: lessonLaneText.notes.goToMoment('1:00') }),
      ).toBeNull();
    });
    expect(screen.getByText('1:00')).toBeVisible();
  });
});

describe('Tarjetas de la clase', () => {
  const frontLabel = t.decks.editor.front;
  const backLabel = t.decks.editor.back;

  async function openCards() {
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    fireEvent.click(tabNamed(lessonLaneText.tabs.cards));
    await screen.findByLabelText(frontLabel);
  }

  it('crea una tarjeta básica con el minuto actual y la lista con su minuto', async () => {
    const user = userEvent.setup();
    await openCards();
    tick({ part: 1, seconds: 125 });
    await user.type(screen.getByLabelText(frontLabel), '¿Qué nervio inerva el deltoides?');
    await user.type(screen.getByLabelText(backLabel), 'El axilar');
    const withMoment = screen.getByRole('checkbox', { name: lessonLaneText.cards.withMoment });
    await waitFor(() => {
      expect(withMoment).toBeEnabled();
    });
    expect(withMoment).toBeChecked();
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    expect(await screen.findByText(lessonLaneText.cards.savedAt('2:05'))).toBeVisible();
    const api = await seededApi();
    const ids = lessonStudyIds(await errorOwnerKey(api, USER.id), CTX);
    const notes = await api.repos.notes.listAllByDeck(ids.lessonDeckId);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.lessonAt).toEqual({ lessonId: IDS.lesson2, part: 1, seconds: 125 });
    expect(await screen.findByText(lessonLaneText.cards.listTitle(1))).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Ir al minuto 2:05/ }));
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 125 });
    // Empieza de una vez, solo con las de esta clase y sin salir de ella
    fireEvent.click(screen.getByRole('button', { name: lessonLaneText.cards.review }));
    const practice = await screen.findByRole('region', {
      name: lessonStudyPanelText.practice.title,
    });
    expect(await within(practice).findByText('¿Qué nervio inerva el deltoides?')).toBeVisible();
    expect(reviewAsked()).toBeNull();
    expect(screen.getByTestId('player')).toBeVisible();
  });

  it('el formulario va compacto y lo que no se ve sigue para el lector de pantalla', async () => {
    await openCards();
    const form = screen.getByRole('form', { name: lessonLaneText.cards.quickTitle });
    // Las clases cuentan con que los campos sean hijos directos y la ayuda del tipo siga a su grupo. Si NoteDraftFields
    // cambia, esta prueba avisa para ajustar QUICK_FORM en LessonCardsPanel
    expect(form).toHaveClass('[&>fieldset+p]:sr-only', '[&_legend]:sr-only');
    const group = within(form).getByRole('group', { name: t.decks.editor.kind });
    expect(group.parentElement).toBe(form);
    expect(group.nextElementSibling).toHaveTextContent(t.decks.editor.kindHelp.basic);
    expect(group).toHaveAccessibleDescription(t.decks.editor.kindHelp.basic);
    for (const label of [frontLabel, backLabel]) {
      expect(screen.getByLabelText(label).parentElement?.parentElement).toBe(form);
    }
    // El renglón del aviso está apartado antes de guardar, así la lista no brinca
    expect(within(form).getByRole('status')).toHaveClass('min-h-5');
  });

  it('en computadora Repasar las de esta clase va fijo al pie, con su línea y sin tapar el foco', async () => {
    setDesktop(true);
    const user = userEvent.setup();
    await openCards();
    await user.type(screen.getByLabelText(frontLabel), 'Pregunta');
    await user.type(screen.getByLabelText(backLabel), 'Respuesta');
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    const review = await screen.findByRole('button', { name: lessonLaneText.cards.review });
    expect(review.parentElement).toHaveClass('lesson-wide:sticky', 'lesson-wide:border-t');
    expect(screen.getByRole('tabpanel', { name: 'Tarjetas' })).toHaveClass(
      'lesson-wide:scroll-pb-20',
    );
  });

  it('la lista enseña la pregunta con su respuesta, y a una de hueco no le descubre la suya', async () => {
    const user = userEvent.setup();
    await openCards();
    await user.type(screen.getByLabelText(frontLabel), 'Pregunta de prueba');
    await user.type(screen.getByLabelText(backLabel), 'Respuesta de prueba');
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    const list = await screen.findByRole('list');
    expect(within(list).getByText('Pregunta de prueba')).toBeVisible();
    expect(within(list).getByText('Respuesta de prueba')).toBeVisible();
    await user.click(screen.getByRole('radio', { name: t.decks.editor.cloze }));
    fireEvent.change(screen.getByLabelText(t.decks.editor.text), {
      target: { value: 'La capital es {{c1::París}}' },
    });
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    expect(await within(list).findByText('La capital es […]')).toBeVisible();
    expect(within(list).queryByText(/París/)).toBeNull();
    // La cuenta sale de otra lectura que la lista, y puede llegar un instante después
    expect(await screen.findByText(lessonLaneText.cards.listTitle(2))).toBeVisible();
  });

  it('una tarjeta que salió de los apuntes lleva el minuto de su línea', async () => {
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    const api = await seededApi();
    const outline = await ensureLessonOutline(api, USER, CTX);
    const nodeId = newId();
    await act(async () => {
      await saveOutline(api, USER, {
        outlineId: outline.id,
        nodes: [{ id: nodeId, text: 'Capital de Francia >> París', children: [] }],
      });
      await setMoment(api, USER, outline.id, nodeId, { part: 1, seconds: 125 });
    });
    fireEvent.click(tabNamed(lessonLaneText.tabs.cards));
    expect(await screen.findByText('Capital de Francia')).toBeVisible();
    tick({ part: 1, seconds: 3 });
    fireEvent.click(await screen.findByRole('button', { name: /Ir al minuto 2:05, Capital/ }));
    expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 125 });
  });

  it('sin minuto del reloj la tarjeta se guarda igual, sin minuto', async () => {
    const user = userEvent.setup();
    await openCards();
    expect(screen.getByRole('checkbox', { name: lessonLaneText.cards.withMoment })).toBeDisabled();
    expect(screen.getByText(lessonLaneText.cards.withMomentUnavailable)).toBeVisible();
    await user.type(screen.getByLabelText(frontLabel), 'Pregunta');
    await user.type(screen.getByLabelText(backLabel), 'Respuesta');
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    expect(await screen.findByText(lessonLaneText.cards.saved)).toBeVisible();
    const api = await seededApi();
    const ids = lessonStudyIds(await errorOwnerKey(api, USER.id), CTX);
    const notes = await api.repos.notes.listAllByDeck(ids.lessonDeckId);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.lessonAt).toBeUndefined();
  });

  it('la tarjeta a medias sigue ahí al cambiar de pestaña y regresar, y al guardarla se limpia', async () => {
    const user = userEvent.setup();
    await openCards();
    await user.type(screen.getByLabelText(frontLabel), 'Pregunta a medias');
    await user.click(tabNamed(lessonLaneText.tabs.doubts));
    await waitFor(() => {
      expect(screen.queryByLabelText(frontLabel)).toBeNull();
    });
    await user.click(tabNamed(lessonLaneText.tabs.cards));
    expect(await screen.findByLabelText(frontLabel)).toHaveTextContent('Pregunta a medias');
    await user.type(screen.getByLabelText(backLabel), 'Respuesta');
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    expect(await screen.findByText(lessonLaneText.cards.saved)).toBeVisible();
    await user.click(tabNamed(lessonLaneText.tabs.doubts));
    await user.click(tabNamed(lessonLaneText.tabs.cards));
    expect(await screen.findByLabelText(frontLabel)).not.toHaveTextContent('Pregunta a medias');
  });

  it('una tarjeta incompleta avisa y no guarda nada', async () => {
    const user = userEvent.setup();
    await openCards();
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByText(lessonLaneText.cards.empty)).toBeVisible();
  });

  it('Editar todo abre el editor de mazo de la clase', async () => {
    const user = userEvent.setup();
    await openCards();
    await user.type(screen.getByLabelText(frontLabel), 'Pregunta');
    await user.type(screen.getByLabelText(backLabel), 'Respuesta');
    await user.click(screen.getByRole('button', { name: lessonLaneText.cards.save }));
    await user.click(await screen.findByRole('button', { name: lessonLaneText.cards.editAll }));
    expect(
      await screen.findByRole('dialog', { name: t.decks.editor.title('Clase dos') }),
    ).toBeVisible();
  });
});

describe('Sin las herramientas', () => {
  const closed = {
    toolsOptions: {
      load: () => Promise.resolve({ ok: true as const, access: [] }),
      now: () => NOW,
      storage: null,
    },
  };

  it('Apuntes y Tarjetas muestran el candado de las herramientas, y el video sigue ahí', async () => {
    renderLesson(IDS.lesson2, { ...owned, ...closed });
    await screen.findByTestId('player');
    fireEvent.click(tabNamed(lessonLaneText.tabs.notes));
    expect(await screen.findByText(contentLaneText.toolsLock.apuntes.title)).toBeVisible();
    expect(screen.queryByRole('textbox', { name: t.outlines.editor.label })).toBeNull();
    fireEvent.click(tabNamed(lessonLaneText.tabs.cards));
    expect(await screen.findByText(contentLaneText.toolsLock.repasar.title)).toBeVisible();
    expect(screen.getByTestId('player')).toBeVisible();
  });
});

describe('Sin sesión', () => {
  it('invita a entrar en Apuntes en lugar de abrir el editor', async () => {
    renderLesson(IDS.lesson1, {}, { signedIn: false });
    await screen.findByTestId('player');
    fireEvent.click(tabNamed(lessonLaneText.tabs.notes));
    expect(await screen.findByText(lessonLaneText.needsSession.title)).toBeVisible();
    // Entrar lleva a la pantalla de acceso de pregrado, no a la bienvenida del ENARM
    expect(screen.getByRole('link', { name: lessonLaneText.needsSession.action })).toHaveAttribute(
      'href',
      '/acceso/entrar',
    );
  });

  it('la clase de muestra sin sesión en la nube no monta el reproductor e invita a crear la cuenta', async () => {
    useCloud.getState().set({ status: 'signed-out' });
    const loadQuizzes = vi.fn(noQuizzes);
    renderLesson(IDS.lesson1, { loadQuizzes }, { signedIn: false });
    const copy = contentLaneText.lesson.sampleSignedOut;
    const invite = await screen.findByRole('region', { name: copy.title });
    expect(within(invite).getByRole('link', { name: copy.signUp })).toHaveAttribute(
      'href',
      '/acceso/registro',
    );
    expect(within(invite).getByRole('link', { name: copy.signIn })).toHaveAttribute(
      'href',
      '/acceso/entrar',
    );
    // El video no se pide sin sesión, y el aviso ya no promete verlo sin más
    expect(screen.queryByTestId('player')).toBeNull();
    expect(screen.getByText(contentLaneText.lesson.sampleNoticeSignedOut)).toBeVisible();
    expect(screen.queryByText(contentLaneText.lesson.sampleNotice)).toBeNull();
    // Tampoco se piden sus cuestionarios, que el servidor negaría
    expect(loadQuizzes).not.toHaveBeenCalled();
  });

  /** Lo que hace la app cuando otro equipo cierra la sesión con la clase abierta */
  const closeFromOtherDevice = () => {
    act(() => {
      usePreferences.setState({ sessionUserId: null });
      useCloud.getState().set({ status: 'signed-out', reason: 'other_device' });
    });
  };

  it('si otro equipo cierra la sesión, una clase comprada pide entrar y no dice que es de muestra (FA-09)', async () => {
    renderLesson(IDS.lesson2, owned);
    await screen.findByTestId('player');
    closeFromOtherDevice();
    const ended = contentLaneText.video.states.unauthorized;
    const notice = await screen.findByRole('region', { name: ended.title });
    expect(within(notice).getByText(ended.description)).toBeVisible();
    fireEvent.click(within(notice).getByRole('link', { name: contentLaneText.video.signIn }));
    // Entrar regresa a la misma clase
    expect(JSON.parse(screen.getByTestId('ruta').textContent || 'null')).toEqual({
      from: lessonPath(IDS.lesson2),
    });
    const sample = contentLaneText.lesson;
    expect(screen.queryByText(sample.sampleSignedOut.title)).toBeNull();
    expect(screen.queryByText(sample.sampleSignedOut.body)).toBeNull();
    expect(screen.queryByText(sample.sampleNoticeSignedOut)).toBeNull();
    expect(screen.queryByTestId('player')).toBeNull();
  });

  it('con la misma sesión cerrada, una clase que sí es de muestra lo sigue diciendo', async () => {
    renderLesson(IDS.lesson1);
    await screen.findByTestId('player');
    closeFromOtherDevice();
    expect(
      await screen.findByRole('region', { name: contentLaneText.lesson.sampleSignedOut.title }),
    ).toBeVisible();
    expect(screen.queryByText(contentLaneText.video.states.unauthorized.title)).toBeNull();
  });

  it('con sesión la clase de muestra sigue montando el reproductor', async () => {
    useCloud.getState().set({ status: 'off' });
    renderLesson(IDS.lesson1);
    expect(await screen.findByTestId('player')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: contentLaneText.lesson.sampleSignedOut.title }),
    ).toBeNull();
  });
});

describe('Saltar al minuto de la dirección', () => {
  it('con ?t= salta en cuanto el reloj del video está disponible, y una sola vez', async () => {
    renderLesson(IDS.lesson2, owned, { url: `/clase/${IDS.lesson2}?t=90` });
    await screen.findByTestId('player');
    expect(player.seek).not.toHaveBeenCalled();
    // El reloj se enciende dentro de la espera. Si el reproductor se vuelve a montar con la máquina cargada, un
    // aviso suelto se perdería, y el de verdad avisa varias veces por segundo
    await waitFor(() => {
      tick({ part: 1, seconds: 0 });
      expect(player.seek).toHaveBeenCalledWith({ part: 1, seconds: 90 });
    });
    tick({ part: 1, seconds: 5 });
    act(() => {
      player.source?.clear();
    });
    tick({ part: 1, seconds: 6 });
    expect(player.seek).toHaveBeenCalledTimes(1);
  });

  it('con ?parte= pide esa parte', async () => {
    renderLesson(IDS.lesson2, owned, { url: `/clase/${IDS.lesson2}?t=30&parte=2` });
    await screen.findByTestId('player');
    await waitFor(() => {
      tick({ part: 1, seconds: 0 });
      expect(player.seek).toHaveBeenCalledWith({ part: 2, seconds: 30 });
    });
  });

  it('un valor roto en la dirección no salta ni tira la pantalla', async () => {
    renderLesson(IDS.lesson2, owned, { url: `/clase/${IDS.lesson2}?t=abc` });
    await screen.findByTestId('player');
    tick({ part: 1, seconds: 0 });
    expect(screen.getByRole('heading', { level: 1, name: 'Clase dos' })).toBeVisible();
    expect(player.seek).not.toHaveBeenCalled();
  });

  it('sin reloj disponible no salta, y la clase se ve igual', async () => {
    renderLesson(IDS.lesson2, owned, { url: `/clase/${IDS.lesson2}?t=90` });
    await screen.findByTestId('player');
    expect(player.seek).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Clase dos' })).toBeVisible();
  });
});
