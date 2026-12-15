// Transcripción de clase con la bandera lessonTranscript prendida (docs/TRANSCRIPCION.md). La alumna con acceso lee la
// transcripción, busca, salta y manda una frase a sus apuntes. Sin acceso no llega ningún texto. El admin sube un VTT
// en el editor de clase, lo guarda y lo publica. El servidor de la transcripción es simulado y el texto es de relleno
import type { Page } from '@playwright/test';
import { FLAGS_KEY } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { transcriptEditorLaneText } from '@/i18n/lanes/transcriptEditor';
import { installContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { ADMIN, expect, signIn, STUDENT, test as base } from './support/fixtures';
import {
  installTranscriptServer,
  seedTranscript,
  type TranscriptServer,
} from './support/transcriptServer';

const text = lessonLaneText.transcript;
const editor = transcriptEditorLaneText;

const test = base.extend<{ transcripts: TranscriptServer }>({
  transcripts: [
    // Pide courses para instalarse después del servidor de cursos. Playwright atiende primero la última ruta registrada
    async ({ context, courses }, use) => {
      await use(await installTranscriptServer(context, courses, [seedTranscript(IDS.lessonMain)]));
    },
    { auto: true },
  ],
});

/** La bandera en el servidor y en el navegador, antes de entrar */
const enableFlag = async (
  page: Page,
  cloud: { setFeatureFlags: (flags: Record<string, boolean>) => void },
) => {
  cloud.setFeatureFlags({ lessonTranscript: true });
  await page.addInitScript(
    ([key]) => {
      window.localStorage.setItem(key as string, JSON.stringify({ lessonTranscript: true }));
    },
    [FLAGS_KEY],
  );
};

const openTranscriptTab = async (page: Page) => {
  await page.getByRole('tab', { name: lessonLaneText.tabs.transcript, exact: true }).click();
};

test.describe('transcripción del alumno', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await enableFlag(page, cloud);
    await signIn(page, cloud, courses, STUDENT);
  });

  test('con acceso lee la transcripción, busca y manda una frase a sus apuntes con su minuto', async ({
    page,
    courses,
    transcripts,
  }) => {
    courses.grantAccess(STUDENT.email, {
      scope: 'block',
      targetId: IDS.blockA,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clase principal de prueba' }),
    ).toBeVisible();
    await openTranscriptTab(page);
    await expect(page.getByText(text.uncorrected, { exact: true })).toBeVisible();
    const list = page.getByRole('list', { name: text.listLabel });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    expect(transcripts.studentCalls.at(-1)).toMatchObject({ lessonId: IDS.lessonMain, part: 1 });

    // Buscar sin acentos
    await page.getByRole('searchbox', { name: text.searchLabel }).fill('rinon');
    await expect(page.getByText(text.results(1), { exact: true })).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('button', { name: text.clearSearch, exact: true }).click();
    await expect(list.getByRole('listitem')).toHaveCount(3);

    // Tocar el minuto salta y ofrece mandar la frase
    // Sin exact, porque si el video ya va en ese renglón el botón además dice que suena ahora
    await page.getByRole('button', { name: text.goTo('0:09') }).click();
    await page.getByRole('button', { name: text.toNotesFor('0:09'), exact: true }).click();
    await expect(page.getByText(text.noteSaved('0:09'), { exact: true })).toBeVisible();
  });

  test('sin acceso no hay pestaña ni se pide la transcripción', async ({ page, transcripts }) => {
    await page.goto(`/clase/${IDS.lessonMain}`);
    await expect(page.getByText(t.lanes.content.lesson.noAccessTitle).first()).toBeVisible();
    await expect(
      page.getByRole('tab', { name: lessonLaneText.tabs.transcript, exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText('El riñón filtra la sangre (texto de relleno)')).toHaveCount(0);
    expect(transcripts.studentCalls).toHaveLength(0);
  });

  test('una clase sin transcripción publicada lo dice', async ({ page, courses, transcripts }) => {
    transcripts.transcripts = [
      seedTranscript(IDS.lessonMain, { published: false, publishedAt: null }),
    ];
    courses.grantAccess(STUDENT.email, {
      scope: 'lesson',
      targetId: IDS.lessonMain,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await openTranscriptTab(page);
    await expect(page.getByText(text.none, { exact: true })).toBeVisible();
    await expect(page.getByText('El riñón filtra la sangre (texto de relleno)')).toHaveCount(0);
  });

  test('si el servidor todavía no tiene la función, es como si no hubiera transcripción', async ({
    page,
    courses,
    transcripts,
  }) => {
    transcripts.setMissing(true);
    courses.grantAccess(STUDENT.email, {
      scope: 'lesson',
      targetId: IDS.lessonMain,
      source: 'purchase',
    });
    await page.goto(`/clase/${IDS.lessonMain}`);
    await openTranscriptTab(page);
    await expect(page.getByText(text.none, { exact: true })).toBeVisible();
  });
});

test.describe('transcripción en el editor de clase', () => {
  test('el admin sube un VTT, lo guarda como borrador y lo publica', async ({
    page,
    context,
    cloud,
    courses,
    transcripts,
  }) => {
    transcripts.transcripts = [];
    await enableFlag(page, cloud);
    await signIn(page, cloud, courses, ADMIN, 'admin');
    // La dirección que tenía antes la clase lleva a su renglón en la página del curso, ya abierto
    await installContentServer(context, courses);
    await page.goto(`/instructor/materias/${IDS.subjectOne}/clases/${IDS.lessonMain}`);
    await expect(page).toHaveURL(new RegExp(`#clase-${IDS.lessonMain}$`));
    await expect(page.getByRole('heading', { name: editor.title, exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(editor.state.none, { exact: true })).toBeVisible();
    await page.getByLabel(editor.fileLabel).setInputFiles({
      name: 'clase.vtt',
      mimeType: 'text/vtt',
      buffer: Buffer.from(
        'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nPrimera frase de relleno\n\n00:00:05.000 --> 00:00:08.000\nSegunda frase de relleno\n',
      ),
    });
    await expect(page.getByText(editor.parsed(2, 0), { exact: true })).toBeVisible();
    await page.getByRole('button', { name: editor.saveUpload, exact: true }).click();
    await expect(page.getByText(editor.saved, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: editor.publish, exact: true }).click();
    await expect(page.getByText(editor.publishedNote, { exact: true })).toBeVisible();
    expect(transcripts.transcripts).toHaveLength(1);
    expect(transcripts.transcripts[0]).toMatchObject({
      published: true,
      corrected: false,
      part: 1,
    });
    expect(transcripts.transcripts[0]?.segments).toEqual([
      { start: 1, end: 4, text: 'Primera frase de relleno' },
      { start: 5, end: 8, text: 'Segunda frase de relleno' },
    ]);
  });
});
