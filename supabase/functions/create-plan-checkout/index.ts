// Abre la suscripción Plus, Pro o Premium del alumno que inició sesión. Verifica el token por su cuenta, igual que
// create-course-checkout, y responde dónde pagar. Solo funciona con la bandera coursePlans prendida en el servidor:
//   supabase functions deploy create-plan-checkout
import { handleCreatePlanCheckout } from '../_shared/coursePlans.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { monitoringDeps, planCheckoutDeps, rateLimitDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'create-plan-checkout',
    withRateLimit(
      'create-plan-checkout',
      (request) => handleCreatePlanCheckout(request, planCheckoutDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
