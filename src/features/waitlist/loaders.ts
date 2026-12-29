// Cargadores por omisión del registro anticipado. Cada pantalla los recibe por props para probarse sin red. El
// cliente de la nube se baja con import dinámico, para que ni Supabase ni la capa de datos entren al JavaScript
// inicial de la portada. Sin servidor configurado no hay cursos próximos. Con un fallo tampoco, y nadie ve un error, salvo
// en la página del registro, que lo dice y deja volver a intentar
import type { SupabaseClient } from '@supabase/supabase-js';
import type { JoinWaitlistResult, UpcomingCourse, WaitlistInput } from '@/data/waitlist/waitlist';

export type LoadUpcoming = () => Promise<UpcomingCourse[]>;
export type JoinWaitlist = (slug: string, input: WaitlistInput) => Promise<JoinWaitlistResult>;

/** Espera a que la sesión se revise, para que un alta con sesión lleve la cuenta, y da el cliente o null */
async function cloudWhenChecked(): Promise<SupabaseClient | null> {
  const { whenSessionChecked } = await import('@/app/cloudState');
  await whenSessionChecked();
  const { getCloud, loadCloud } = await import('@/data/cloud/client');
  return getCloud() ?? (await loadCloud());
}

/** Los cursos próximos para la página del registro. Si no se pudieron leer lanza, para no decir que el curso no está */
export const loadUpcomingOrThrow: LoadUpcoming = async () => {
  const cloud = await cloudWhenChecked();
  if (!cloud) {
    const { cloudConfigured } = await import('@/data/cloud/client');
    // Con la nube configurada, no tener cliente es que no se pudo bajar
    if (cloudConfigured()) throw new Error('public_upcoming_courses');
    return [];
  }
  const { loadUpcomingCourses } = await import('@/data/waitlist/waitlist');
  const result = await loadUpcomingCourses(cloud);
  if (!result.ok) throw new Error('public_upcoming_courses');
  return result.courses;
};

export const defaultLoadUpcoming: LoadUpcoming = async () => {
  try {
    return await loadUpcomingOrThrow();
  } catch {
    return [];
  }
};

export const defaultJoinWaitlist: JoinWaitlist = async (slug, input) => {
  try {
    const cloud = await cloudWhenChecked();
    if (!cloud) return { ok: false, reason: 'network' };
    const { joinWaitlist } = await import('@/data/waitlist/waitlist');
    return await joinWaitlist(cloud, slug, input);
  } catch {
    return { ok: false, reason: 'network' };
  }
};

/**
 * El código de invitación con el que llegó esta persona, si llegó con una liga. Primero el token del enlace
 * /i/<token> (E1) y, si no hay, el código de referido de siempre. Solo se lee, no se cambia ni se borra nada, así la
 * atribución sigue como estaba
 */
export async function readArrivalCode(): Promise<string | null> {
  try {
    const { readPendingInvite } = await import('@/data/attribution/pendingInvite');
    const invite = readPendingInvite();
    if (invite) return invite;
    const { readPendingReferral } = await import('@/data/referrals/pendingReferral');
    return readPendingReferral();
  } catch {
    return null;
  }
}
