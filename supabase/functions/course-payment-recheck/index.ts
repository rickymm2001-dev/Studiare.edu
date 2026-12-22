// Vuelve a consultar en la pasarela el pago de una compra del carrito que se quedó pendiente o que se cerró, por si el
// aviso de Stripe o de Mercado Pago se perdió. Solo admin, y lo revisa la base con el token de quien pide. Verifica el JWT de Supabase y
// guarda la llave de Stripe y el token de Mercado Pago, los mismos de los avisos. Si la pasarela dice pagada, liquida
// por el mismo camino que el aviso. Nunca devuelve datos del pagador ni de la tarjeta.
//   supabase functions deploy course-payment-recheck
import { handleCoursePaymentRecheck } from '../_shared/coursePaymentRecheck.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { coursePaymentRecheckDeps, monitoringDeps, rateLimitDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'course-payment-recheck',
    withRateLimit(
      'course-payment-recheck',
      (request) => handleCoursePaymentRecheck(request, coursePaymentRecheckDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
