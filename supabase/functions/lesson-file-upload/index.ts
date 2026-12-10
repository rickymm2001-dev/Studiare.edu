// Sube un PDF o una imagen de una clase al bucket privado lesson-files y lo registra. Solo quien administra esa clase.
// Verifica el JWT de Supabase. No usa secretos propios, sube con la llave de servicio que Supabase ya inyecta. Ver docs/PANEL-INSTRUCTOR.md.
//   supabase functions deploy lesson-file-upload
import { handleLessonFileUpload } from '../_shared/lessonFileUpload.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { lessonFileUploadDeps, monitoringDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'lesson-file-upload',
    (request) => handleLessonFileUpload(request, lessonFileUploadDeps()),
    monitoringDeps,
  ),
);
