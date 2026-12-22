// Abre la compra de varios cursos del carrito, con el cupón que aplica la base, en una sola sesión de Stripe
// (card, oxxo, spei) o en una preferencia de Checkout Pro de Mercado Pago (mercadopago, con la bandera
// courseMercadoPago y MERCADOPAGO_ACCESS_TOKEN). Verifica el token por su cuenta, igual que
// create-course-checkout, y responde dónde pagar:
//   supabase functions deploy create-cart-checkout
import { handleCreateCartCheckout } from '../_shared/courseCart.ts';
import { withMonitoring } from '../_shared/monitoring.ts';
import { withRateLimit } from '../_shared/rateLimit.ts';
import { courseCheckoutDeps, monitoringDeps, rateLimitDeps } from '../_shared/runtime.ts';

Deno.serve(
  withMonitoring(
    'create-cart-checkout',
    withRateLimit(
      'create-cart-checkout',
      (request) => handleCreateCartCheckout(request, courseCheckoutDeps()),
      rateLimitDeps,
    ),
    monitoringDeps,
  ),
);
