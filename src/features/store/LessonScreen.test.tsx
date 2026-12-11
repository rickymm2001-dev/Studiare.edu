// @vitest-environment jsdom
// Página de clase. Con acceso monta el reproductor y los materiales, sin acceso no lo monta y ofrece comprar
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LessonMaterialsResult } from '@/data/catalog/lessonMaterials';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { LessonScreen, type LessonScreenProps } from './LessonScreen';
import { accessEntry, CATALOG, IDS, myCourses, NOW, TEST_PRICES } from './testFixtures';

// El reproductor tiene sus propias pruebas. Aquí solo importa si se monta y con qué clase
vi.mock('@/features/video/LessonPlayer', () => ({
  LessonPlayer: ({ lessonId }: { lessonId: string }) => <div data-testid="player">{lessonId}</div>,
}));

afterEach(cleanup);

const catalog = () => Promise.resolve({ ok: true as const, catalog: CATALOG });
const access = (...rows: ReturnType<typeof accessEntry>[]) => () =>
  Promise.resolve({ ok: true as const, access: rows });
const mine = () => Promise.resolve({ ok: true as const, courses: myCourses() });
const noCourses = () => Promise.resolve({ ok: true as const, courses: { subjects: [] } });
const materials = (): Promise<LessonMaterialsResult> =>
  Promise.resolve({
    ok: true,
    items: [
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', kind: 'pdf', part: 1, title: 'Guía de la clase' },
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', kind: 'image', part: 1, title: 'Esquema' },
    ],
  });

const noQuizzes = () => Promise.resolve({ ok: true as const, items: [] });

const renderLesson = (lessonId: string, props: Partial<LessonScreenProps> = {}) =>
  render(
    <MemoryRouter>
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
    </MemoryRouter>,
  );

describe('Página de clase con acceso', () => {
  it('monta el reproductor, el vencimiento, los materiales y la navegación', async () => {
    renderLesson(IDS.lesson2, { loadCourseLessons: mine, loadAccess: access(accessEntry()) });
    expect(await screen.findByTestId('player')).toHaveTextContent(IDS.lesson2);
    expect(screen.getByRole('heading', { level: 1, name: 'Clase dos' })).toBeVisible();
    expect(screen.getByText(/Tu acceso vence el 9 de diciembre de 2027/)).toBeVisible();
    expect(await screen.findByText('Guía de la clase')).toBeVisible();
    const nav = screen.getByRole('navigation', { name: contentLaneText.lesson.navLabel });
    expect(within(nav).getByRole('link', { name: /Clase anterior/ })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    expect(within(nav).getByRole('link', { name: /Clase siguiente/ })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson3}`,
    );
    expect(screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel })).toBeNull();
  });

  it('la descarga de un material llama a downloadFile con su id y entrega el archivo', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' });
    const downloadFile = vi.fn(() => Promise.resolve({ ok: true as const, blob }));
    const save = vi.fn();
    renderLesson(IDS.lesson2, {
      loadCourseLessons: mine,
      downloadFile,
      save,
    });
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
  it('no monta el reproductor y ofrece comprar la clase, el bloque y la materia', async () => {
    renderLesson(IDS.lesson2);
    expect(await screen.findByText(contentLaneText.lesson.noAccessTitle)).toBeVisible();
    expect(screen.queryByTestId('player')).toBeNull();
    const panel = screen.getByRole('region', { name: t.lanes.commerce.purchase.regionLabel });
    expect(within(panel).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    expect(
      screen.getByRole('link', { name: contentLaneText.lesson.buyBlock('Bloque uno') }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba/bloque-uno');
    expect(
      screen.getByRole('link', { name: contentLaneText.lesson.buySubject('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos?materia=materia-de-prueba');
    expect(screen.queryByText('Guía de la clase')).toBeNull();
  });

  it('una clase sin oferta lo dice y no muestra el panel', async () => {
    renderLesson(IDS.lesson3);
    expect(await screen.findByText(contentLaneText.lesson.notForSale)).toBeVisible();
    expect(screen.queryByRole('region', { name: t.lanes.commerce.purchase.regionLabel })).toBeNull();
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
  });
});

describe('Página de clase, estados', () => {
  it('una clase que no está en ningún lado es no encontrada, con el enlace a la tienda', async () => {
    renderLesson('99999999-9999-4999-8999-999999999999');
    expect(await screen.findAllByText(contentLaneText.lesson.notFoundTitle)).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: contentLaneText.subject.backToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
  });

  it('si la vitrina falla y Mis cursos no la tiene, hay error con reintento', async () => {
    renderLesson(IDS.lesson2, {
      loadCatalog: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(contentLaneText.lesson.errorTitle);
    expect(screen.getByRole('button', { name: t.states.error.retry })).toBeVisible();
  });

  it('muestra el cargando', () => {
    renderLesson(IDS.lesson2);
    expect(screen.getByRole('status')).toHaveTextContent(contentLaneText.lesson.loading);
  });
});

describe('Página de clase, cuestionarios', () => {
  it('lista los cuestionarios de la clase con su enlace al reproductor', async () => {
    const quizId = '99999999-9999-4999-8999-999999999991';
    renderLesson(IDS.lesson2, {
      loadCourseLessons: mine,
      loadAccess: access(accessEntry()),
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
    expect(await screen.findByRole('heading', { name: contentLaneText.quiz.sectionTitle })).toBeVisible();
    expect(screen.getByText('Repaso de la clase')).toBeVisible();
    expect(screen.getByRole('link', { name: contentLaneText.quiz.startFor('Repaso de la clase') })).toHaveAttribute(
      'href',
      `/cuestionario/${quizId}?clase=${IDS.lesson2}`,
    );
  });

  it('sin acceso a la clase no pide ni pinta cuestionarios', async () => {
    const loadQuizzes = vi.fn(noQuizzes);
    renderLesson(IDS.lesson2, { loadQuizzes });
    await screen.findByRole('heading', { level: 1, name: 'Clase dos' });
    expect(loadQuizzes).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: contentLaneText.quiz.sectionTitle })).toBeNull();
  });
});
