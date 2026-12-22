// Devuelve el dinero de una solicitud de devolución aprobada o de un incidente de dinero fuera de lugar. Solo
// admin, y lo revisa la base con el token de quien pide. Verifica el JWT de Supabase y guarda la llave de Stripe,
// nada más. No quita ningún acceso, eso lo hace el aviso de reembolso del webhook.
//   supabase functions deploy course-refund
import { handleCourseRefund } from '../_shared/courseRefund.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { courseRefundDeps, monitoringDeps, rateLimitDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'course-refund',
    withRateLimit(
      'course-refund',
      (request) => handleCourseRefund(request, courseRefundDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
