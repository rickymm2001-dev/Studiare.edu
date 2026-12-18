// Atribución del enlace (E1, docs/ATRIBUCION.md). El navegador solo manda el token del enlace con el que llegó la
// cuenta, una vez, al terminar el alta, y pide su propio enlace con el número de personas que se registraron. Nunca
// recibe ni manda un promotor, una tasa ni un monto. Las tasas y la herencia de la cadena las decide la base. Las
// funciones del admin revisan is_admin por dentro y contestan 42501 a cualquier otro
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type Rpc = Pick<SupabaseClient, 'rpc'>;

/** El token es aleatorio y no es dato personal. 32 caracteres hexadecimales en minúsculas */
export const INVITE_TOKEN = /^[0-9a-f]{32}$/;

// ------------------------------------------------------------------ Del alumno

const MyLinkSchema = z.object({
  token: z.string().regex(INVITE_TOKEN),
  registered: z.coerce.number().int().nonnegative(),
});
export type MyReferralLink = z.infer<typeof MyLinkSchema>;
// Sin fila de atribución el servidor no da el token. Dice que primero se reclame, y el cliente reclama y vuelve a pedir
const ClaimFirstSchema = z.object({ claim_first: z.literal(true) });
export const CLAIM_FIRST = 'claim_first';

/** Mi enlace y cuántas personas se registraron con él. null si la nube no responde o no hay sesión válida */
export async function fetchMyReferralLink(
  cloud: Rpc,
): Promise<MyReferralLink | typeof CLAIM_FIRST | null> {
  try {
    const reply = await cloud.rpc('my_referral_link');
    if (reply.error) return null;
    if (ClaimFirstSchema.safeParse(reply.data).success) return CLAIM_FIRST;
    const parsed = MyLinkSchema.safeParse(reply.data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Lo que contesta el servidor al reclamar. failed es que no hubo respuesta y se puede intentar otra vez */
export type ClaimResult = 'linked' | 'alone' | 'invalid' | 'own' | 'late' | 'already' | 'failed';
const ClaimSchema = z.enum(['linked', 'alone', 'invalid', 'own', 'late', 'already']);

export async function claimAttribution(cloud: Rpc, token: string | null): Promise<ClaimResult> {
  try {
    const reply = await cloud.rpc('claim_attribution', { p_token: token });
    if (reply.error) return 'failed';
    const parsed = ClaimSchema.safeParse(reply.data);
    return parsed.success ? parsed.data : 'failed';
  } catch {
    return 'failed';
  }
}

// ------------------------------------------------------------------ Del admin

export type AttributionFailure = 'not_admin' | 'no_session' | 'network' | 'unknown';
export type AttributionResult<T> =
  { ok: true; value: T } | { ok: false; reason: AttributionFailure };

function failureOf(error: { code?: string | undefined }): AttributionFailure {
  if (error.code === '42501') return 'not_admin';
  if (error.code === '28000') return 'no_session';
  // Sin código es que la petición ni llegó al servidor
  if (!error.code) return 'network';
  return 'unknown';
}

async function call<T>(
  cloud: Rpc,
  name: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | null,
): Promise<AttributionResult<T>> {
  try {
    const reply = await cloud.rpc(name, args);
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const value = read(reply.data);
    return value === null ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const AttributionRow = z.object({
  user_id: z.string(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  source: z.enum(['link', 'alone']),
  reason: z.string().nullable(),
  inviter_id: z.string().nullable(),
  inviter_alias: z.string().nullable(),
  root_promoter_id: z.string().nullable(),
  root_alias: z.string().nullable(),
  created_at: z.string(),
  // El servidor de hoy no manda el total. Si un día lo manda, viene repetido en cada fila
  total: z.coerce.number().int().nonnegative().nullish(),
});

export interface AttributionRowView {
  userId: string;
  alias: string | null;
  email: string | null;
  source: 'link' | 'alone';
  reason: string | null;
  inviterId: string | null;
  inviterAlias: string | null;
  rootPromoterId: string | null;
  rootAlias: string | null;
  createdAt: string;
}

export const ATTRIBUTION_PAGE_SIZE = 50;

/** Una página de la lista. total es cuántos hay en todas las páginas, o null si el servidor no lo dice */
export interface AttributionPage {
  rows: AttributionRowView[];
  total: number | null;
}

/** Una página de 50, de la más reciente a la más antigua. rootPromoterId deja solo a los alumnos de ese promotor */
export function listAttribution(
  cloud: Rpc,
  options: { offset?: number; rootPromoterId?: string | null } = {},
): Promise<AttributionResult<AttributionPage>> {
  return call(
    cloud,
    'admin_list_attribution',
    {
      p_limit: ATTRIBUTION_PAGE_SIZE,
      p_offset: options.offset ?? 0,
      p_root: options.rootPromoterId ?? null,
    },
    (data) => {
      const rows = z.array(AttributionRow).safeParse(data ?? []);
      if (!rows.success) return null;
      return {
        rows: rows.data.map((row) => ({
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          source: row.source,
          reason: row.reason,
          inviterId: row.inviter_id,
          inviterAlias: row.inviter_alias,
          rootPromoterId: row.root_promoter_id,
          rootAlias: row.root_alias,
          createdAt: row.created_at,
        })),
        total: rows.data[0]?.total ?? null,
      };
    },
  );
}

const PromoterRow = z.object({
  user_id: z.string(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  direct_pct: z.coerce.number(),
  second_pct: z.coerce.number(),
  since: z.string(),
  revoked_at: z.string().nullable(),
  students: z.coerce.number().int().nonnegative(),
});

export interface PromoterView {
  userId: string;
  alias: string | null;
  email: string | null;
  /** Las tasas vienen de la fila del promotor en la base. El cliente nunca las escribe en el código */
  directPct: number;
  secondPct: number;
  since: string;
  revokedAt: string | null;
  students: number;
}

export function listPromoters(cloud: Rpc): Promise<AttributionResult<PromoterView[]>> {
  return call(cloud, 'admin_list_promoters', undefined, (data) => {
    const rows = z.array(PromoterRow).safeParse(data ?? []);
    return rows.success
      ? rows.data.map((row) => ({
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          directPct: row.direct_pct,
          secondPct: row.second_pct,
          since: row.since,
          revokedAt: row.revoked_at,
          students: row.students,
        }))
      : null;
  });
}

/**
 * Da de alta a un promotor o cambia sus tasas. Sin tasas, la base usa las de la fila o las que trae por defecto.
 * Solo se mandan si el admin las escribió
 */
export async function setPromoter(
  cloud: Rpc,
  input: {
    userId: string;
    directPct?: number | null;
    secondPct?: number | null;
    note?: string | null;
  },
): Promise<AttributionResult<true> | { ok: false; reason: 'invalid' }> {
  // 22023 es una tasa que la base no acepta. Se distingue de la falta de permiso (42501)
  try {
    const reply = await cloud.rpc('admin_set_promoter', {
      p_user: input.userId,
      p_direct_pct: input.directPct ?? null,
      p_second_pct: input.secondPct ?? null,
      p_note: input.note ?? null,
    });
    if (!reply.error) return { ok: true, value: true };
    if (reply.error.code === '22023') return { ok: false, reason: 'invalid' };
    return { ok: false, reason: failureOf(reply.error) };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Da de baja a un promotor. Es marcar, no borrar. Devuelve si había uno vigente */
export function revokePromoter(
  cloud: Rpc,
  userId: string,
  note?: string | null,
): Promise<AttributionResult<boolean>> {
  return call(cloud, 'admin_revoke_promoter', { p_user: userId, p_note: note ?? null }, (data) =>
    typeof data === 'boolean' ? data : null,
  );
}
