// Crea el video en Bunny para que el instructor lo suba directo desde su navegador. Solo quien administra esa clase.
// Verifica el JWT de Supabase. Los secretos de Bunny se describen en docs/VIDEO.md.
//   supabase functions deploy lesson-video-upload
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { monitoringDeps, rateLimitDeps, videoDeps } from '../_shared/runtime.ts';
import { handleLessonVideoUpload } from '../_shared/video.ts';

Deno.serve(
  withMonitoring(
    'lesson-video-upload',
    withRateLimit(
      'lesson-video-upload',
      (request) => handleLessonVideoUpload(request, videoDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
