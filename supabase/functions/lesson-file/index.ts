// Entrega un PDF o una imagen de una clase. Verifica la sesión, el dispositivo y el acceso vigente en la base y solo entonces firma, por 60 segundos, una dirección de descarga del bucket privado lesson-files.
// Verifica el JWT de Supabase. No usa secretos propios, firma con la llave de servicio que Supabase ya inyecta. Ver docs/VIDEO.md.
//   supabase functions deploy lesson-file
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { lessonFileDeps, monitoringDeps, rateLimitDeps } from '../_shared/runtime.ts';
import { handleLessonFile } from '../_shared/video.ts';

Deno.serve(
  withMonitoring(
    'lesson-file',
    withRateLimit(
      'lesson-file',
      (request) => handleLessonFile(request, lessonFileDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
