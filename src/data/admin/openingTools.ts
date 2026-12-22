// Las herramientas del día de la apertura, para el admin (migración 20270122000005_opening_tools.sql). Quién no ha
// creado su contraseña, si una persona ya la creó y cuándo entró, dar acceso a varios a la vez y el aviso general. La
// base revisa por dentro que sea admin. Aquí solo se llaman, se validan y se traducen los errores. Nada lanza.
// Mientras el servidor no tenga las funciones la respuesta es unavailable, y la página dice que la herramienta llega
// con la próxima actualización del servidor. El correo de un alumno solo viaja en estas llamadas del admin, siempre en
// el cuerpo y nunca en la dirección
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadCloud } from '@/data/cloud/client';
import { parseSiteNotice, type SiteNotice, type SiteNoticeTone } from '@/data/siteNotice';

type Cloud = Pick<SupabaseClient, 'rpc'>;

export type OpeningFailure =
  /** El servidor todavía no tiene la función. La migración se aplica después */
  | 'unavailable'
  /** Sin sesión, sin ser admin o sin el segundo factor */
  | 'forbidden'
  /** La base rechazó lo que se mandó. hint dice qué */
  | 'invalid'
  | 'failed';

export type OpeningResult<T> =
  { ok: true; value: T } | { ok: false; reason: OpeningFailure; hint?: string };

/** Lo más que acepta un lote. La base rechaza uno más grande */
export const BATCH_MAX_EMAILS = 200;
export const BATCH_NOTE_MIN = 3;
export const BATCH_NOTE_MAX = 500;
export const NOTICE_MAX_LENGTH = 280;

export interface PendingAccount {
  userId: string;
  alias: string | null;
  email: string;
  createdAt: string;
  /** Cuándo se generó su último enlace para crear contraseña. null si nunca. No es lo mismo que un correo enviado */
  linkSentAt: string | null;
  /** null si nunca ha entrado */
  lastSignInAt: string | null;
}

export interface PendingAccountsPage {
  rows: PendingAccount[];
  total: number;
}

export interface SignInInfo {
  hasPassword: boolean;
  lastSignInAt: string | null;
}

export type BatchScope = 'subject' | 'block' | 'lesson';
export type BatchStatus = 'given' | 'already' | 'missing';

export interface BatchInput {
  emails: readonly string[];
  scope: BatchScope;
  targetId: string;
  /** El fin del acceso, en ISO */
  endsAt: string;
  note: string;
}

export interface BatchRow {
  email: string;
  status: BatchStatus;
}

export interface SavedNotice extends SiteNotice {
  /** Cuándo se guardó. null si nunca se ha guardado */
  updatedAt: string | null;
}

export interface NoticeInput {
  text: string;
  enabled: boolean;
  tone: SiteNoticeTone;
}

export interface OpeningToolsApi {
  withoutPassword: (page: number, pageSize: number) => Promise<OpeningResult<PendingAccountsPage>>;
  signIn: (userId: string) => Promise<OpeningResult<SignInInfo>>;
  giveBatch: (input: BatchInput) => Promise<OpeningResult<BatchRow[]>>;
  readNotice: () => Promise<OpeningResult<SavedNotice>>;
  saveNotice: (input: NoticeInput) => Promise<OpeningResult<SiteNotice>>;
}

/** PostgREST no encuentra la función, o la base dice que no existe */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

export function failureOf(error: unknown): OpeningResult<never> {
  const { code, hint } = (error ?? {}) as { code?: string; hint?: string | null };
  if (code !== undefined && MISSING_FUNCTION_CODES.has(code)) {
    return { ok: false, reason: 'unavailable' };
  }
  if (code === '42501' || code === '28000') return { ok: false, reason: 'forbidden' };
  if (code === '22023') {
    return typeof hint === 'string' && hint !== ''
      ? { ok: false, reason: 'invalid', hint }
      : { ok: false, reason: 'invalid' };
  }
  return { ok: false, reason: 'failed' };
}

const FAILED: OpeningResult<never> = { ok: false, reason: 'failed' };

const PendingRowSchema = z.object({
  user_id: z.string().min(1),
  alias: z.string().nullish(),
  email: z.string().min(1),
  created_at: z.string().min(1),
  link_sent_at: z.string().nullish(),
  last_sign_in_at: z.string().nullish(),
  total: z.coerce.number().int().min(0),
});

const SignInSchema = z.object({
  has_password: z.boolean(),
  last_sign_in_at: z.string().nullish(),
});

const BatchRowSchema = z.object({
  email: z.string().min(1),
  status: z.enum(['given', 'already', 'missing']),
});

const SavedNoticeSchema = z.looseObject({ updated_at: z.string().nullish() });

export async function loadAccountsWithoutPassword(
  cloud: Cloud,
  page: number,
  pageSize: number,
): Promise<OpeningResult<PendingAccountsPage>> {
  try {
    const reply = await cloud.rpc('admin_accounts_without_password', {
      p_limit: pageSize,
      p_offset: page * pageSize,
    });
    if (reply.error) return failureOf(reply.error);
    const parsed = z.array(PendingRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return FAILED;
    const rows = parsed.data.map((row): PendingAccount => ({
      userId: row.user_id,
      alias: row.alias?.trim() ? row.alias.trim() : null,
      email: row.email,
      createdAt: row.created_at,
      linkSentAt: row.link_sent_at ?? null,
      lastSignInAt: row.last_sign_in_at ?? null,
    }));
    return { ok: true, value: { rows, total: parsed.data[0]?.total ?? 0 } };
  } catch {
    return FAILED;
  }
}

export async function loadSignInInfo(
  cloud: Cloud,
  userId: string,
): Promise<OpeningResult<SignInInfo>> {
  try {
    const reply = await cloud.rpc('admin_person_sign_in', { p_user: userId });
    if (reply.error) return failureOf(reply.error);
    const parsed = SignInSchema.safeParse(reply.data);
    if (!parsed.success) return FAILED;
    return {
      ok: true,
      value: {
        hasPassword: parsed.data.has_password,
        lastSignInAt: parsed.data.last_sign_in_at ?? null,
      },
    };
  } catch {
    return FAILED;
  }
}

/** Da el mismo acceso a varias cuentas, con las reglas del acceso manual de uno. Todo o nada. No manda correos */
export async function giveAccessBatch(
  cloud: Cloud,
  input: BatchInput,
): Promise<OpeningResult<BatchRow[]>> {
  try {
    const reply = await cloud.rpc('admin_give_course_access_batch', {
      p_emails: [...input.emails],
      p_scope: input.scope,
      p_target: input.targetId,
      p_ends_at: input.endsAt,
      p_note: input.note,
    });
    if (reply.error) return failureOf(reply.error);
    const parsed = z.array(BatchRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return FAILED;
    return {
      ok: true,
      value: parsed.data.map((row) => ({ email: row.email, status: row.status })),
    };
  } catch {
    return FAILED;
  }
}

export async function loadSavedNotice(cloud: Cloud): Promise<OpeningResult<SavedNotice>> {
  try {
    const reply = await cloud.rpc('admin_site_notice');
    if (reply.error) return failureOf(reply.error);
    const notice = parseSiteNotice(reply.data);
    const extra = SavedNoticeSchema.safeParse(reply.data);
    if (notice === null || !extra.success) return FAILED;
    return { ok: true, value: { ...notice, updatedAt: extra.data.updated_at ?? null } };
  } catch {
    return FAILED;
  }
}

export async function saveSiteNotice(
  cloud: Cloud,
  input: NoticeInput,
): Promise<OpeningResult<SiteNotice>> {
  try {
    const reply = await cloud.rpc('admin_set_site_notice', {
      p_text: input.text,
      p_enabled: input.enabled,
      p_tone: input.tone,
    });
    if (reply.error) return failureOf(reply.error);
    const notice = parseSiteNotice(reply.data);
    return notice === null ? FAILED : { ok: true, value: notice };
  } catch {
    return FAILED;
  }
}

/** Arma el objeto que usan las pantallas. getCloud devuelve null si la nube no está configurada */
export function createOpeningToolsApi(getCloud: () => Promise<Cloud | null>): OpeningToolsApi {
  const withCloud = async <T>(
    run: (cloud: Cloud) => Promise<OpeningResult<T>>,
  ): Promise<OpeningResult<T>> => {
    try {
      const cloud = await getCloud();
      return cloud ? await run(cloud) : FAILED;
    } catch {
      return FAILED;
    }
  };
  return {
    withoutPassword: (page, pageSize) =>
      withCloud((cloud) => loadAccountsWithoutPassword(cloud, page, pageSize)),
    signIn: (userId) => withCloud((cloud) => loadSignInInfo(cloud, userId)),
    giveBatch: (input) => withCloud((cloud) => giveAccessBatch(cloud, input)),
    readNotice: () => withCloud((cloud) => loadSavedNotice(cloud)),
    saveNotice: (input) => withCloud((cloud) => saveSiteNotice(cloud, input)),
  };
}

export const openingToolsApi: OpeningToolsApi = createOpeningToolsApi(loadCloud);

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ParsedEmails {
  /** Los correos con forma de correo, en minúsculas y sin repetir, en el orden en que se pegaron */
  valid: string[];
  /** Lo que no tiene forma de correo, tal como se pegó */
  invalid: string[];
  /** Cuántos venían repetidos */
  repeated: number;
}

/** Separa lo pegado en correos. Uno por línea, o separados por comas, punto y coma o espacios */
export function parseEmails(pasted: string): ParsedEmails {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  for (const piece of pasted.split(/[\s,;]+/)) {
    const raw = piece.trim();
    if (raw === '') continue;
    const email = raw.toLowerCase();
    if (!EMAIL_SHAPE.test(email)) {
      invalid.push(raw);
      continue;
    }
    if (seen.has(email)) {
      repeated += 1;
      continue;
    }
    seen.add(email);
    valid.push(email);
  }
  return { valid, invalid, repeated };
}
