// Bunny y las dos funciones de la subida de un video, simulados. La subida solo queda anotada. La clase cambia de video
// cuando la página pregunta (lesson-video-status) y Bunny ya terminó, igual que el servidor de verdad. Nunca se llama a
// Bunny. Se instala después del servidor de cursos y del de contenido
import type { BrowserContext, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { ContentServer } from './contentServer';
import type { CourseServer } from './courseServer';
import { uuid } from './courseWorld';

const TUS_ORIGIN = 'https://video.bunnycdn.com';
const NEW_VIDEO = uuid(97, 1);
const JOB = uuid(96, 1);

export interface VideoServer {
  /** Los bytes que Bunny recibió */
  received: () => number;
  /** Bunny terminó de procesar lo que recibió, con esta duración */
  finish: (seconds: number) => void;
  /** El servidor de antes, sin lesson-video-status. La puerta de Supabase contesta 404 */
  unpublish: () => void;
  /** Cuántas subidas se firmaron */
  signed: () => number;
  /** Lo que se le pidió a lesson-video-status, en orden */
  actions: string[];
}

type State = 'waiting' | 'processing' | 'review' | 'live' | 'reverted';

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'POST, PATCH, HEAD, OPTIONS',
  'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
  'access-control-expose-headers': 'location, upload-offset',
  vary: 'origin',
});

export async function installVideoServer(
  context: BrowserContext,
  courses: CourseServer,
  content: ContentServer,
): Promise<VideoServer> {
  const actions: string[] = [];
  let job: {
    lessonId: string;
    expected: number | null;
    measured: number | null;
    state: State;
  } | null = null;
  let published = true;
  let signed = 0;
  let expectedBytes = 0;
  let receivedBytes = 0;
  let finished: number | null = null;

  const show = (lessonId: string, source: 'youtube' | 'bunny') => {
    content.videos.set(lessonId, source);
    if (source === 'bunny') courses.useBunny(lessonId);
    else courses.useYoutube(lessonId);
  };

  await context.route(`${FAKE_SUPABASE_URL}/functions/v1/lesson-video-*`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fallback();
      return;
    }
    const reply = (status: number, body: unknown) =>
      route.fulfill({
        status,
        headers: cors(request),
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    const body = request.postDataJSON() as {
      lessonId: string;
      action?: string;
      job?: string;
      videoId?: string;
    };
    const lesson = courses.world.lessons.find((row) => row.id === body.lessonId);
    if (!lesson) {
      await reply(403, { error: 'forbidden' });
      return;
    }
    if (new URL(request.url()).pathname.endsWith('/lesson-video-upload')) {
      signed += 1;
      job = {
        lessonId: lesson.id,
        expected: lesson.durationSeconds,
        measured: null,
        state: 'waiting',
      };
      finished = null;
      receivedBytes = 0;
      await reply(200, {
        videoId: NEW_VIDEO,
        part: 1,
        tus: {
          endpoint: `${TUS_ORIGIN}/tusupload`,
          headers: {
            AuthorizationSignature: 'firma-simulada',
            AuthorizationExpire: '4102444800',
            VideoId: NEW_VIDEO,
            LibraryId: '000000',
          },
        },
        expiresAt: '2100-01-01T00:00:00.000Z',
      });
      return;
    }
    if (!published) {
      await reply(404, { code: 'NOT_FOUND', message: 'Requested function was not found' });
      return;
    }
    const action = body.action ?? 'check';
    actions.push(action);
    if (action !== 'check' && body.job !== JOB && body.videoId !== NEW_VIDEO) {
      await reply(409, { error: 'conflict' });
      return;
    }
    if (job?.lessonId === lesson.id) {
      if (action === 'cancel') job = null;
      else if (action === 'youtube') {
        job.state = 'reverted';
        show(lesson.id, 'youtube');
      } else {
        if (job.state === 'waiting' && receivedBytes > 0) job.state = 'processing';
        const ready = job.state === 'processing' && finished !== null;
        if (ready) job.measured = finished;
        const fits =
          job.expected === null ||
          Math.abs((job.measured ?? 0) - job.expected) <= Math.max(90, job.expected * 0.03);
        if ((ready && fits) || action === 'confirm') {
          job.state = 'live';
          show(lesson.id, 'bunny');
        } else if (ready) job.state = 'review';
      }
    }
    await reply(200, {
      checked: true,
      parts:
        job?.lessonId === lesson.id
          ? [
              {
                job: JOB,
                part: 1,
                state: job.state,
                progress: job.state === 'processing' ? 40 : null,
                expectedSeconds: job.expected,
                measuredSeconds: job.measured,
                canRestore: false,
                canYoutube: job.state === 'live',
              },
            ]
          : [],
    });
  });

  await context.route(`${TUS_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const headers = { ...cors(request), 'tus-resumable': '1.0.0' };
    if (request.method() === 'POST') {
      expectedBytes = Number(request.headers()['upload-length'] ?? 0);
      await route.fulfill({
        status: 201,
        headers: { ...headers, location: `${TUS_ORIGIN}/tusupload/simulada` },
      });
      return;
    }
    // El archivo de la prueba es chico y va en una sola parte
    if (request.method() === 'PATCH') receivedBytes = expectedBytes;
    await route.fulfill({
      status: 204,
      headers: { ...headers, 'upload-offset': String(receivedBytes) },
    });
  });

  return {
    received: () => receivedBytes,
    unpublish: () => {
      published = false;
    },
    signed: () => signed,
    finish: (seconds) => {
      finished = seconds;
    },
    actions,
  };
}
