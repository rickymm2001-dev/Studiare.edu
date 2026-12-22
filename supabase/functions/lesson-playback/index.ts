// Entrega la reproducción de una clase. Verifica la sesión, el dispositivo y el acceso vigente en la base y solo entonces firma la dirección del reproductor de Bunny.
// Verifica el JWT de Supabase. Los secretos de Bunny se describen en docs/VIDEO.md.
//   supabase functions deploy lesson-playback
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { monitoringDeps, rateLimitDeps, videoDeps } from '../_shared/runtime.ts';
import { handleLessonPlayback } from '../_shared/video.ts';

Deno.serve(
  withMonitoring(
    'lesson-playback',
    withRateLimit(
      'lesson-playback',
      (request) => handleLessonPlayback(request, videoDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
