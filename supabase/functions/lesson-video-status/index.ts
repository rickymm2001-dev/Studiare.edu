// En qué va el video que se subió a una clase. Cuando Bunny lo termina lo pone en lugar del anterior, y también lo confirma,
// lo cancela o regresa al anterior. Solo quien administra esa clase. Verifica el JWT de Supabase. Los secretos de Bunny
// se describen en docs/VIDEO.md.
//   supabase functions deploy lesson-video-status
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { monitoringDeps, rateLimitDeps, videoDeps } from '../_shared/runtime.ts';
import { handleLessonVideoStatus } from '../_shared/video.ts';

Deno.serve(
  withMonitoring(
    'lesson-video-status',
    withRateLimit(
      'lesson-video-status',
      (request) => handleLessonVideoStatus(request, videoDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
