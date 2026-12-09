// Pantalla de demostración del reproductor (C1). Usa datos de demostración, con su etiqueta visible, y no llama a
// ninguna función ni a Bunny. Sirve para ver la marca de agua moverse y la pantalla completa. No se publica en
// producción (src/app/routes/content.ts). La página de clase real es de C2
import { useCallback } from 'react';
import type { PlaybackResult } from '@/data/video/lessonVideo';
import { t } from '@/i18n/es-MX';
import { LessonPlayer } from './LessonPlayer';

const text = t.lanes.content.video;

export function VideoDemoScreen() {
  const load = useCallback(
    (): Promise<PlaybackResult> =>
      Promise.resolve({
        ok: true,
        playback: {
          mode: 'bunny',
          embedUrl: 'https://player.mediadelivery.net/embed/0/demostracion',
          expiresAt: null,
          part: 1,
          parts: [{ part: 1, title: '', durationSeconds: 600 }],
          durationSeconds: 600,
          watermark: { email: text.demo.email, code: 'DEMO0001' },
          resumeSeconds: 0,
          progressTracking: false,
          fallback: false,
          staff: false,
        },
      }),
    [],
  );
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold text-fg">{text.demo.title}</h1>
      <LessonPlayer lessonId="demostracion" demo load={load} />
    </main>
  );
}
