// El aviso general que el admin prende desde Configuración (migración 20270122000005_opening_tools.sql). site_notice
// es la única lectura pública, para quien tiene sesión y para quien no, y devuelve solo el texto, si está prendido y el
// tono. Nada lanza. Si el servidor todavía no tiene la función, o la nube no está configurada, la respuesta es missing
// y quien pregunta no vuelve a preguntar. Cualquier otra falla es failed y se intenta en la siguiente vuelta, sin prisa
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadCloud } from '@/data/cloud/client';

export type SiteNoticeTone = 'notice' | 'urgent';

export interface SiteNotice {
  enabled: boolean;
  text: string;
  tone: SiteNoticeTone;
}

export type SiteNoticeRead =
  { status: 'ok'; notice: SiteNotice } | { status: 'missing' } | { status: 'failed' };

/** Lo más largo que puede ser el aviso. La base también lo recorta */
export const SITE_NOTICE_MAX = 280;

const NoticeSchema = z.looseObject({
  enabled: z.boolean(),
  text: z.string(),
  tone: z.enum(['notice', 'urgent']),
});

/** El aviso como lo manda la base, ya limpio. null si no tiene la forma esperada. Sin texto cuenta como apagado */
export function parseSiteNotice(data: unknown): SiteNotice | null {
  const parsed = NoticeSchema.safeParse(data);
  if (!parsed.success) return null;
  const text = parsed.data.text.trim().slice(0, SITE_NOTICE_MAX);
  return { enabled: parsed.data.enabled && text !== '', text, tone: parsed.data.tone };
}

/** PostgREST no encuentra la función, o la base dice que no existe */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

export async function readSiteNotice(
  getCloud: () => Promise<Pick<SupabaseClient, 'rpc'> | null> = loadCloud,
): Promise<SiteNoticeRead> {
  try {
    const cloud = await getCloud();
    if (!cloud) return { status: 'missing' };
    const reply = await cloud.rpc('site_notice');
    if (reply.error) {
      const missing = MISSING_FUNCTION_CODES.has(reply.error.code) || reply.status === 404;
      return { status: missing ? 'missing' : 'failed' };
    }
    const notice = parseSiteNotice(reply.data);
    return notice === null ? { status: 'failed' } : { status: 'ok', notice };
  } catch {
    return { status: 'failed' };
  }
}
