// Guarda el progreso que avisa el reproductor. La base pide acceso vigente y topa los segundos nuevos con el tiempo real.
// Verifica el JWT de Supabase. Los secretos de Bunny se describen en docs/VIDEO.md.
//   supabase functions deploy lesson-progress
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { monitoringDeps, rateLimitDeps, videoDeps } from '../_shared/runtime.ts';
import { handleLessonProgress } from '../_shared/video.ts';

Deno.serve(
  withMonitoring(
    'lesson-progress',
    withRateLimit(
      'lesson-progress',
      (request) => handleLessonProgress(request, videoDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
