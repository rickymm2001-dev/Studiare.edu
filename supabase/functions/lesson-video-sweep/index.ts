// Pone los videos nuevos que Bunny ya terminó sin que nadie tenga abierta la página, y limpia las subidas que quedaron a
// medias. pg_cron la llama cada 3 minutos con la ficha video_tick_secret de Vault, solo si hay algo que revisar
// (supabase/migrations/20270207000001). Se despliega sin verificar JWT, porque Cron no manda una sesión, y la función
// verifica por su cuenta la ficha. Sin ella responde 401 sin tocar nada. Los secretos de Bunny se describen en
// docs/VIDEO.md.
//   supabase functions deploy lesson-video-sweep --no-verify-jwt
import { withMonitoring } from '../_shared/monitoring.ts';
import { monitoringDeps, videoSweepDeps } from '../_shared/runtime.ts';
import { handleLessonVideoSweep } from '../_shared/videoSweep.ts';

Deno.serve(
  withMonitoring(
    'lesson-video-sweep',
    (request) => handleLessonVideoSweep(request, videoSweepDeps()),
    monitoringDeps,
  ),
);
