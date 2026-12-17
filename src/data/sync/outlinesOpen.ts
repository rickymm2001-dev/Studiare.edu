// Si el servidor guarda hoy los apuntes de esta cuenta (my_outlines_open, 20270118000002_outlines_course_access.sql).
// En pregrado los guarda con un plan de pago, con las herramientas o con cualquier curso vigente, la misma
// regla que hasToolsAccess (src/data/catalog/coverage.ts) más el plan. La sincronización lo pregunta al
// servidor en vez de repetir la regla, porque de la respuesta depende dar por subidos los apuntes que antes
// se ignoraron. Si el servidor todavía no tiene la función, o no contesta, no se sabe y se espera
import type { SupabaseClient } from '@supabase/supabase-js';

/** true los guarda, false los ignora y undefined no se supo. No lanza nunca */
export async function fetchOutlinesOpen(cloud: SupabaseClient): Promise<boolean | undefined> {
  try {
    const reply = await cloud.rpc('my_outlines_open');
    if (reply.error) return undefined;
    const data: unknown = reply.data;
    return typeof data === 'boolean' ? data : undefined;
  } catch {
    return undefined;
  }
}
