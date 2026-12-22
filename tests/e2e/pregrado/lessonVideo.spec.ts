// Pregrado, el video de una clase con Bunny simulado. Verla con acceso, no recibir nada sin acceso, el aviso cuando el
// acceso termina a media clase, y cambiar el video de una clase publicada de YouTube a Bunny sin dejarla vacía
import type { Page } from '@playwright/test';
import { t } from '@/i18n/es-MX';
import { installContentServer, type ContentServer } from './support/contentServer';
import { IDS } from './support/courseWorld';
import { expect, INSTRUCTOR, signIn, STUDENT, test as base } from './support/fixtures';
import { installVideoServer, type VideoServer } from './support/videoServer';

const test = base.extend<{ content: ContentServer; bunny: VideoServer }>({
  content: async ({ context, courses }, use) => {
    await use(await installContentServer(context, courses));
  },
  bunny: async ({ context, courses, content }, use) => {
    await use(await installVideoServer(context, courses, content));
  },
});

const player = t.lanes.content.video;
const editor = t.lanes.panels.instructor.lesson;
const editorPath = `${t.lanes.panels.instructor.subjectPath(IDS.subjectOne)}/clases/${IDS.lessonMain}`;
const classPath = `/clase/${IDS.lessonMain}`;
const access = { scope: 'block', targetId: IDS.blockA, source: 'purchase' } as const;

const frame = (page: Page) =>
  page.getByRole('region', { name: player.regionLabel }).frameLocator('iframe');

test.describe('ver el video de una clase', () => {
  test.beforeEach(async ({ page, cloud, courses }) => {
    await signIn(page, cloud, courses, STUDENT);
  });

  test('con acceso vigente se ve desde Bunny', async ({ page, courses }) => {
    courses.grantAccess(STUDENT.email, access);
    await page.goto(classPath);
    await expect(frame(page).getByText('Reproductor simulado')).toBeVisible();
  });

  test('sin acceso no llega ninguna dirección de video', async ({ page, courses }) => {
    const leaks: string[] = [];
    page.on('response', (response) => {
      if (!response.url().includes('/functions/v1/lesson-playback')) return;
      void response.text().then(
        (body) => {
          if (/embed|mediadelivery|youtube/i.test(body)) leaks.push(body);
        },
        () => undefined,
      );
    });
    await page.goto(classPath);
    await expect(page.getByText(t.lanes.content.lesson.noAccessTitle).first()).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(courses.callsTo('function', 'player')).toHaveLength(0);
    expect(leaks).toEqual([]);
  });

  test('si el acceso termina a media clase el video se detiene y dice por qué', async ({
    page,
    courses,
  }) => {
    courses.grantAccess(STUDENT.email, access);
    // El reproductor simulado manda su avance al abrir. El servidor contesta que ya no hay acceso
    courses.failNext('lesson-progress', { status: 403, body: { error: 'no_access' } });
    await page.goto(classPath);
    await expect(page.getByText(player.stopped.no_access.title)).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    // Con el acceso otra vez vigente, comprobar de nuevo lo regresa
    await page.getByRole('button', { name: player.stopped.check }).click();
    await expect(frame(page).getByText('Reproductor simulado')).toBeVisible();
  });
});

test.describe('cambiar el video de una clase publicada', () => {
  test.beforeEach(async ({ page, cloud, courses, content }) => {
    await signIn(page, cloud, courses, INSTRUCTOR, 'instructor');
    // La misma cuenta también tiene la clase como alumna, para ver lo que ve un alumno en cada momento
    courses.grantAccess(INSTRUCTOR.email, access);
    courses.useYoutube(IDS.lessonMain);
    content.videos.set(IDS.lessonMain, 'youtube');
  });

  const uploadNew = async (page: Page, bunny: VideoServer) => {
    await page.goto(editorPath);
    await expect(page.getByText(editor.videoFallback)).toBeVisible();
    await page
      .getByLabel(editor.videoFileLabel, { exact: true })
      .setInputFiles({ name: 'clase.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(64, 1) });
    await page.getByRole('button', { name: editor.videoUpload }).click();
    await expect(page.getByText(editor.videoSwap.processing(1, 40))).toBeVisible();
    // Con el original ya arriba no lo vuelve a pedir
    await expect(page.getByText(editor.videoFallback)).toHaveCount(0);
    expect(bunny.received()).toBe(64);
  };

  test('la clase sigue en YouTube hasta que Bunny termina, y se puede regresar', async ({
    page,
    bunny,
  }) => {
    await uploadNew(page, bunny);
    await page.goto(classPath);
    await expect(frame(page).getByText('YouTube simulado')).toBeVisible();

    // Bunny termina con la página cerrada. Al volver a abrir la clase en el panel se hace el cambio
    bunny.finish(1210);
    await page.goto(editorPath);
    await expect(page.getByText(editor.videoSwap.live(1))).toBeVisible();
    await expect(page.getByText(editor.videoReady)).toBeVisible();
    await page.goto(classPath);
    await expect(frame(page).getByText('Reproductor simulado')).toBeVisible();

    await page.goto(editorPath);
    await page.getByRole('button', { name: editor.videoSwap.youtube(1) }).click();
    await expect(page.getByText(editor.videoSwap.reverted(1))).toBeVisible();
    await page.goto(classPath);
    await expect(frame(page).getByText('YouTube simulado')).toBeVisible();
  });

  test('con el servidor de antes no se puede subir, y la clase sigue con su video', async ({
    page,
    bunny,
  }) => {
    bunny.unpublish();
    await page.goto(editorPath);
    await expect(page.getByText(editor.videoSwap.closedMissing)).toBeVisible();
    await expect(page.getByText(editor.videoFallbackPlain)).toBeVisible();
    await expect(page.getByRole('button', { name: editor.videoUpload })).toHaveCount(0);
    expect(bunny.signed()).toBe(0);
    await page.goto(classPath);
    await expect(frame(page).getByText('YouTube simulado')).toBeVisible();
  });

  test('un video con otra duración no entra hasta que alguien lo confirma', async ({
    page,
    bunny,
  }) => {
    await uploadNew(page, bunny);
    bunny.finish(300);
    await page.getByRole('button', { name: editor.videoSwap.check }).click();
    await expect(
      page.getByText(editor.videoSwap.review(1, editor.videoLength(300), editor.videoLength(1200))),
    ).toBeVisible();
    await page.goto(classPath);
    await expect(frame(page).getByText('YouTube simulado')).toBeVisible();
    await page.goto(editorPath);
    await page.getByRole('button', { name: editor.videoSwap.confirm(1) }).click();
    await expect(page.getByText(editor.videoSwap.live(1))).toBeVisible();
    expect(bunny.actions).toContain('confirm');
  });
});
