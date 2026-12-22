// Abre la compra de una clase, un bloque o una materia del alumno que inició sesión. Verifica el token por su
// cuenta, igual que create-checkout, y responde dónde pagar:
//   supabase functions deploy create-course-checkout
import { handleCreateCourseCheckout } from '../_shared/courseCheckout.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { courseCheckoutDeps, monitoringDeps, rateLimitDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'create-course-checkout',
    withRateLimit(
      'create-course-checkout',
      (request) => handleCreateCourseCheckout(request, courseCheckoutDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
