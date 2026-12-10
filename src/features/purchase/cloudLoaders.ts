// Cargadores de la compra con la nube. Al volver de Stripe la página se abre de cero y la pantalla de resultado pide la
// orden antes de que el SDK de la nube termine de bajar y de que la sesión se restaure. Sin esa espera la petición salía
// con la llave pública y la pantalla decía que la cuenta estaba en otro dispositivo. El botón de pagar espera igual
import { whenSessionChecked } from '@/app/cloudState';
import { getCloud, loadCloud } from '@/data/cloud/client';
import {
  fetchOrderStatus,
  startCourseCheckout,
  type CourseCheckoutResult,
  type CourseMethod,
  type OrderStatusResult,
} from '@/data/commerce/courseCheckout';

/** Por omisión llama a la función del servidor con la nube de la sesión */
export async function startWithCloud(
  productId: string,
  method: CourseMethod,
): Promise<CourseCheckoutResult> {
  await whenSessionChecked();
  const cloud = getCloud() ?? (await loadCloud());
  if (!cloud) return { ok: false, reason: 'not_configured' };
  return startCourseCheckout(cloud, productId, method);
}

export async function loadWithCloud(orderId: string): Promise<OrderStatusResult> {
  await whenSessionChecked();
  const cloud = getCloud() ?? (await loadCloud());
  if (!cloud) return { ok: false, reason: 'failed' };
  return fetchOrderStatus(cloud, orderId);
}
