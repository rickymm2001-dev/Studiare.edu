// Seguimiento del instructor por WhatsApp y Meet. Lee y escribe solo con las funciones de la migración
// 20270116000001_course_support.sql, nunca las tablas. Lo público (public_course_support) no trae número ni enlaces. El
// número de WhatsApp solo llega con compra vigente de la materia, y los enlaces de Meet solo con el porcentaje del Meet.
// Aquí se vuelve a exigir el formato del número y que los enlaces sean https antes de ponerlos en un botón. Nada lanza.
// Desde 20270122000006 la base dice si de verdad hay sesión en vivo (un enlace guardado) y el equipo puede renombrar un
// grupo, sacar a un integrante y deshacerlo. Sin esa migración todo se porta como antes
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { classifySessionError, type SessionFailure } from './rpcError';

const E164 = /^\+[1-9][0-9]{7,14}$/;

function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Un enlace raro se descarta, no tumba la fila */
const SafeUrl = z
  .string()
  .nullable()
  .transform((value) =>
    value !== null && value.length <= 300 && isHttpsUrl(value) ? value : null,
  );

/** Hora como 20:00, o null */
const LiveTime = z
  .string()
  .nullable()
  .transform((value) =>
    value !== null && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value) ? value : null,
  );

/** Cuándo es la sesión semanal. weekday 0 es domingo. La hora es de la Ciudad de México */
export interface LiveSlot {
  weekday: number;
  time: string;
  minutes: number;
}

function slotOf(weekday: number | null, time: string | null, minutes: number): LiveSlot | null {
  return weekday === null || time === null ? null : { weekday, time, minutes };
}

const ShortText = z
  .string()
  .nullable()
  .transform((value) => (value === null || value.trim() === '' ? null : value.trim()));

function hintOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const hint = (error as { hint?: unknown }).hint;
  return typeof hint === 'string' ? hint : null;
}

// ---------------------------------------------------------------------------------------------------
// Lo público
// ---------------------------------------------------------------------------------------------------

const PublicRowSchema = z.object({
  active: z.boolean(),
  reply_hours_min: z.int().min(1).max(72),
  reply_hours_max: z.int().min(1).max(72),
  service_hours: ShortText,
  live_threshold_pct: z.int().min(1).max(100),
  has_live: z.boolean(),
  group_max: z.int().min(2).max(30),
  instructor_name: z.string().min(1).max(80),
  instructor_credential: ShortText,
  live_weekday: z.int().min(0).max(6).nullable(),
  live_time: LiveTime,
  live_minutes: z.int().min(15).max(240),
});

export interface PublicSupport {
  replyHoursMin: number;
  replyHoursMax: number;
  serviceHours: string | null;
  liveThresholdPct: number;
  /** Falso si el instructor no ha guardado el enlace de la sesión. Entonces solo se ofrece el WhatsApp */
  hasLive: boolean;
  groupMax: number;
  instructorName: string;
  instructorCredential: string | null;
  liveSlot: LiveSlot | null;
}

/** support es null si la materia no tiene seguimiento prendido. Entonces la ficha no pinta nada */
export type PublicSupportResult =
  { ok: true; support: PublicSupport | null } | { ok: false; reason: 'failed' };

export async function loadPublicSupport(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<PublicSupportResult> {
  try {
    const reply = await cloud.rpc('public_course_support', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: 'failed' };
    const parsed = z.array(PublicRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data[0];
    if (!row?.active) return { ok: true, support: null };
    return {
      ok: true,
      support: {
        replyHoursMin: row.reply_hours_min,
        replyHoursMax: row.reply_hours_max,
        serviceHours: row.service_hours,
        liveThresholdPct: row.live_threshold_pct,
        hasLive: row.has_live,
        groupMax: row.group_max,
        instructorName: row.instructor_name,
        instructorCredential: row.instructor_credential,
        liveSlot: slotOf(row.live_weekday, row.live_time, row.live_minutes),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// El alumno
// ---------------------------------------------------------------------------------------------------

const MyRowSchema = z.object({
  subject_id: z.uuid(),
  subject_slug: z.string().min(1),
  subject_title: z.string(),
  instructor_name: z.string().min(1).max(80),
  instructor_credential: ShortText,
  coverage_pct: z.int().min(0).max(100),
  live_threshold_pct: z.int().min(1).max(100),
  tier: z.enum(['whatsapp', 'group']),
  whatsapp_e164: z.string().regex(E164),
  reply_hours_min: z.int().min(1).max(72),
  reply_hours_max: z.int().min(1).max(72),
  service_hours: ShortText,
  live_url: SafeUrl,
  live_weekday: z.int().min(0).max(6).nullable(),
  live_time: LiveTime,
  live_minutes: z.int().min(15).max(240),
  group_max: z.int().min(2).max(30),
  group_id: z.uuid().nullable(),
  group_name: z.string().nullable(),
  group_code: z.string().nullable(),
  group_live_url: SafeUrl,
  group_live_weekday: z.int().min(0).max(6).nullable(),
  group_live_time: LiveTime,
  group_live_minutes: z.int().min(15).max(240).nullable(),
  group_members: z.array(z.string()).nullable(),
  group_is_mine: z.boolean(),
  // Llega desde 20270122000006. Un servidor anterior no la manda
  has_live: z.boolean().optional(),
});

export interface MyStudyGroup {
  id: string;
  name: string;
  code: string;
  members: string[];
  isMine: boolean;
  /** El Meet del grupo, o el general de la materia si el grupo no tiene uno. Null sin el porcentaje */
  liveUrl: string | null;
  liveSlot: LiveSlot | null;
}

export interface MySubjectSupport {
  subjectId: string;
  subjectSlug: string;
  subjectTitle: string;
  instructorName: string;
  instructorCredential: string | null;
  coveragePct: number;
  liveThresholdPct: number;
  tier: 'whatsapp' | 'group';
  whatsapp: string;
  replyHoursMin: number;
  replyHoursMax: number;
  serviceHours: string | null;
  liveUrl: string | null;
  liveSlot: LiveSlot | null;
  /** Falso si ni el curso ni su grupo tienen enlace guardado. Un servidor que no lo dice cuenta como que sí hay */
  hasLive: boolean;
  groupMax: number;
  group: MyStudyGroup | null;
}

export type MySupportResult =
  { ok: true; subjects: MySubjectSupport[] } | { ok: false; reason: SessionFailure };

export async function loadMySupport(cloud: SupabaseClient): Promise<MySupportResult> {
  try {
    const reply = await cloud.rpc('my_course_support');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    if (!Array.isArray(reply.data ?? [])) return { ok: false, reason: 'failed' };
    const subjects: MySubjectSupport[] = [];
    for (const raw of (reply.data ?? []) as unknown[]) {
      const parsed = MyRowSchema.safeParse(raw);
      if (!parsed.success) continue;
      const row = parsed.data;
      subjects.push({
        subjectId: row.subject_id,
        subjectSlug: row.subject_slug,
        subjectTitle: row.subject_title,
        instructorName: row.instructor_name,
        instructorCredential: row.instructor_credential,
        coveragePct: row.coverage_pct,
        liveThresholdPct: row.live_threshold_pct,
        tier: row.tier,
        whatsapp: row.whatsapp_e164,
        replyHoursMin: row.reply_hours_min,
        replyHoursMax: row.reply_hours_max,
        serviceHours: row.service_hours,
        liveUrl: row.tier === 'group' ? row.live_url : null,
        liveSlot: slotOf(row.live_weekday, row.live_time, row.live_minutes),
        hasLive: row.has_live ?? true,
        groupMax: row.group_max,
        group:
          row.group_id !== null && row.group_name !== null && row.group_code !== null
            ? {
                id: row.group_id,
                name: row.group_name,
                code: row.group_code,
                members: row.group_members ?? [],
                isMine: row.group_is_mine,
                liveUrl: row.tier === 'group' ? row.group_live_url : null,
                liveSlot: slotOf(
                  row.group_live_weekday,
                  row.group_live_time,
                  row.group_live_minutes ?? 60,
                ),
              }
            : null,
      });
    }
    return { ok: true, subjects };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type GroupFailure =
  | SessionFailure
  | 'not_available'
  | 'needs_more'
  | 'already_in_group'
  | 'invalid_name'
  | 'not_found'
  | 'group_full';

const GROUP_HINTS: readonly GroupFailure[] = [
  'not_available',
  'needs_more',
  'already_in_group',
  'invalid_name',
  'not_found',
  'group_full',
];

function classifyGroupError(error: unknown): GroupFailure {
  const hint = hintOf(error);
  const known = GROUP_HINTS.find((value) => value === hint);
  return known ?? classifySessionError(error);
}

export type CreateGroupResult = { ok: true; code: string } | { ok: false; reason: GroupFailure };

export async function createStudyGroup(
  cloud: SupabaseClient,
  subjectId: string,
  name: string,
): Promise<CreateGroupResult> {
  try {
    const reply = await cloud.rpc('create_study_group', { p_subject: subjectId, p_name: name });
    if (reply.error) return { ok: false, reason: classifyGroupError(reply.error) };
    const code = z.string().min(8).max(8).safeParse(reply.data);
    return code.success ? { ok: true, code: code.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const PreviewRowSchema = z.object({
  group_name: z.string(),
  subject_id: z.uuid(),
  subject_slug: z.string().min(1),
  subject_title: z.string(),
  members: z.int().min(0),
  group_max: z.int().min(2),
  live_threshold_pct: z.int().min(1).max(100),
  my_coverage_pct: z.int().min(0).max(100),
  already_member: z.boolean(),
  full_group: z.boolean(),
});

export interface GroupPreview {
  groupName: string;
  subjectId: string;
  subjectSlug: string;
  subjectTitle: string;
  members: number;
  groupMax: number;
  liveThresholdPct: number;
  myCoveragePct: number;
  alreadyMember: boolean;
  full: boolean;
}

export type GroupPreviewResult =
  { ok: true; preview: GroupPreview | null } | { ok: false; reason: SessionFailure };

export async function previewStudyGroup(
  cloud: SupabaseClient,
  code: string,
): Promise<GroupPreviewResult> {
  try {
    const reply = await cloud.rpc('study_group_preview', { p_code: code });
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(PreviewRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data[0];
    if (!row) return { ok: true, preview: null };
    return {
      ok: true,
      preview: {
        groupName: row.group_name,
        subjectId: row.subject_id,
        subjectSlug: row.subject_slug,
        subjectTitle: row.subject_title,
        members: row.members,
        groupMax: row.group_max,
        liveThresholdPct: row.live_threshold_pct,
        myCoveragePct: row.my_coverage_pct,
        alreadyMember: row.already_member,
        full: row.full_group,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type JoinGroupResult = { ok: true; subjectId: string } | { ok: false; reason: GroupFailure };

export async function joinStudyGroup(
  cloud: SupabaseClient,
  code: string,
): Promise<JoinGroupResult> {
  try {
    const reply = await cloud.rpc('join_study_group', { p_code: code });
    if (reply.error) return { ok: false, reason: classifyGroupError(reply.error) };
    const id = z.uuid().safeParse(reply.data);
    return id.success ? { ok: true, subjectId: id.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type LeaveGroupResult = { ok: true } | { ok: false; reason: SessionFailure };

export async function leaveStudyGroup(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<LeaveGroupResult> {
  try {
    const reply = await cloud.rpc('leave_study_group', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Instructor y admin
// ---------------------------------------------------------------------------------------------------

const StaffRowSchema = z.object({
  active: z.boolean(),
  whatsapp_e164: z.string().nullable(),
  reply_hours_min: z.int(),
  reply_hours_max: z.int(),
  service_hours: z.string().nullable(),
  live_threshold_pct: z.int(),
  live_url: z.string().nullable(),
  live_weekday: z.int().nullable(),
  live_time: z.string().nullable(),
  live_minutes: z.int(),
  group_max: z.int(),
  instructor_credential: z.string().nullable(),
});

export interface StaffSupportSettings {
  active: boolean;
  whatsapp: string;
  replyHoursMin: number;
  replyHoursMax: number;
  serviceHours: string;
  liveThresholdPct: number;
  liveUrl: string;
  /** null sin día fijo */
  liveWeekday: number | null;
  /** Como 20:00, vacía sin hora */
  liveTime: string;
  liveMinutes: number;
  groupMax: number;
  instructorCredential: string;
}

export type StaffSupportResult =
  { ok: true; settings: StaffSupportSettings } | { ok: false; reason: SessionFailure };

export async function loadStaffSupport(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<StaffSupportResult> {
  try {
    const reply = await cloud.rpc('staff_subject_support', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(StaffRowSchema).safeParse(reply.data ?? []);
    const row = parsed.success ? parsed.data[0] : undefined;
    if (!row) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      settings: {
        active: row.active,
        whatsapp: row.whatsapp_e164 ?? '',
        replyHoursMin: row.reply_hours_min,
        replyHoursMax: row.reply_hours_max,
        serviceHours: row.service_hours ?? '',
        liveThresholdPct: row.live_threshold_pct,
        liveUrl: row.live_url ?? '',
        liveWeekday: row.live_weekday,
        liveTime: row.live_time ?? '',
        liveMinutes: row.live_minutes,
        groupMax: row.group_max,
        instructorCredential: row.instructor_credential ?? '',
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type SaveSupportFailure =
  | SessionFailure
  | 'invalid_whatsapp'
  | 'needs_whatsapp'
  | 'invalid_url'
  | 'invalid_time'
  | 'invalid';
export type SaveSupportResult = { ok: true } | { ok: false; reason: SaveSupportFailure };

export async function saveStaffSupport(
  cloud: SupabaseClient,
  subjectId: string,
  settings: StaffSupportSettings,
): Promise<SaveSupportResult> {
  try {
    const reply = await cloud.rpc('staff_set_subject_support', {
      p_subject: subjectId,
      p_active: settings.active,
      p_whatsapp: settings.whatsapp,
      p_reply_min: settings.replyHoursMin,
      p_reply_max: settings.replyHoursMax,
      p_service_hours: settings.serviceHours,
      p_live_threshold: settings.liveThresholdPct,
      p_live_url: settings.liveUrl,
      p_live_weekday: settings.liveWeekday,
      p_live_time: settings.liveTime,
      p_live_minutes: settings.liveMinutes,
      p_group_max: settings.groupMax,
      p_credential: settings.instructorCredential,
    });
    if (reply.error) {
      const hint = hintOf(reply.error);
      if (
        hint === 'invalid_whatsapp' ||
        hint === 'needs_whatsapp' ||
        hint === 'invalid_url' ||
        hint === 'invalid_time'
      ) {
        return { ok: false, reason: hint };
      }
      // Un CHECK de la tabla (23514) es un dato fuera de rango
      const code = (reply.error as { code?: unknown }).code;
      if (code === '23514' || code === '22023') return { ok: false, reason: 'invalid' };
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const StaffGroupRowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  join_code: z.string(),
  created_at: z.string(),
  live_url: z.string().nullable(),
  live_weekday: z.int().nullable(),
  live_time: z.string().nullable(),
  members: z.array(z.string()),
});

export interface StaffStudyGroup {
  id: string;
  name: string;
  code: string;
  createdAt: string;
  liveUrl: string;
  liveWeekday: number | null;
  liveTime: string;
  members: string[];
}

export type StaffGroupsResult =
  { ok: true; groups: StaffStudyGroup[] } | { ok: false; reason: SessionFailure };

export async function loadStaffGroups(
  cloud: SupabaseClient,
  subjectId: string,
): Promise<StaffGroupsResult> {
  try {
    const reply = await cloud.rpc('staff_study_groups', { p_subject: subjectId });
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(StaffGroupRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      groups: parsed.data.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.join_code,
        createdAt: row.created_at,
        liveUrl: row.live_url ?? '',
        liveWeekday: row.live_weekday,
        liveTime: row.live_time ?? '',
        members: row.members,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type SaveGroupLiveResult =
  { ok: true } | { ok: false; reason: SessionFailure | 'invalid_url' | 'invalid_time' | 'invalid' };

export async function saveGroupLive(
  cloud: SupabaseClient,
  groupId: string,
  url: string,
  weekday: number | null,
  time: string,
): Promise<SaveGroupLiveResult> {
  try {
    const reply = await cloud.rpc('staff_set_group_live', {
      p_group: groupId,
      p_url: url,
      p_weekday: weekday,
      p_time: time,
    });
    if (reply.error) {
      const hint = hintOf(reply.error);
      if (hint === 'invalid_url' || hint === 'invalid_time') return { ok: false, reason: hint };
      if ((reply.error as { code?: unknown }).code === '23514')
        return { ok: false, reason: 'invalid' };
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// Renombrar un grupo, sacar a un integrante y deshacerlo (20270122000006). Cada una pide una nota y deja su renglón en
// la bitácora. unavailable es que la base todavía no tiene la función, y la pantalla dice que llega después

export type StaffGroupFailure =
  SessionFailure | 'unavailable' | 'not_found' | 'invalid_name' | 'invalid_note';

function classifyStaffGroupError(error: unknown): StaffGroupFailure {
  const code =
    typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  // PostgREST no encuentra la función (PGRST202) o Postgres no la tiene (42883)
  if (code === 'PGRST202' || code === '42883') return 'unavailable';
  const hint = hintOf(error);
  if (hint === 'not_found' || hint === 'invalid_name' || hint === 'invalid_note') return hint;
  return classifySessionError(error);
}

/** changed es falso si el grupo ya se llamaba así. Entonces no queda renglón en la bitácora */
export type RenameGroupResult =
  { ok: true; changed: boolean } | { ok: false; reason: StaffGroupFailure };

export async function renameStaffGroup(
  cloud: SupabaseClient,
  groupId: string,
  name: string,
  note: string,
): Promise<RenameGroupResult> {
  try {
    const reply = await cloud.rpc('staff_rename_study_group', {
      p_group: groupId,
      p_name: name,
      p_note: note,
    });
    if (reply.error) return { ok: false, reason: classifyStaffGroupError(reply.error) };
    const changed = z.boolean().safeParse(reply.data);
    return changed.success ? { ok: true, changed: changed.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const StaffMemberRowSchema = z.object({
  member_key: z.string().min(1),
  alias: z.string(),
  joined_at: z.string(),
  is_creator: z.boolean(),
});

/** key vale solo dentro de su grupo. El instructor nunca recibe el id de la cuenta de un alumno */
export interface StaffGroupMember {
  key: string;
  alias: string;
  joinedAt: string;
  isCreator: boolean;
}

export type StaffGroupMembersResult =
  { ok: true; members: StaffGroupMember[] } | { ok: false; reason: StaffGroupFailure };

export async function loadStaffGroupMembers(
  cloud: SupabaseClient,
  groupId: string,
): Promise<StaffGroupMembersResult> {
  try {
    const reply = await cloud.rpc('staff_study_group_members', { p_group: groupId });
    if (reply.error) return { ok: false, reason: classifyStaffGroupError(reply.error) };
    const parsed = z.array(StaffMemberRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      members: parsed.data.map((row) => ({
        key: row.member_key,
        alias: row.alias,
        joinedAt: row.joined_at,
        isCreator: row.is_creator,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** removed es falso si esa persona ya no estaba en el grupo */
export type RemoveGroupMemberResult =
  { ok: true; removed: boolean } | { ok: false; reason: StaffGroupFailure };

export async function removeStaffGroupMember(
  cloud: SupabaseClient,
  groupId: string,
  memberKey: string,
  note: string,
): Promise<RemoveGroupMemberResult> {
  try {
    const reply = await cloud.rpc('staff_remove_group_member', {
      p_group: groupId,
      p_member_key: memberKey,
      p_note: note,
    });
    if (reply.error) return { ok: false, reason: classifyStaffGroupError(reply.error) };
    const removed = z.boolean().safeParse(reply.data);
    return removed.success ? { ok: true, removed: removed.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** members es cuántos integrantes tenía el grupo al deshacerlo */
export type DissolveGroupResult =
  { ok: true; members: number } | { ok: false; reason: StaffGroupFailure };

export async function dissolveStaffGroup(
  cloud: SupabaseClient,
  groupId: string,
  note: string,
): Promise<DissolveGroupResult> {
  try {
    const reply = await cloud.rpc('staff_dissolve_study_group', { p_group: groupId, p_note: note });
    if (reply.error) return { ok: false, reason: classifyStaffGroupError(reply.error) };
    const members = z.int().min(0).safeParse(reply.data);
    return members.success ? { ok: true, members: members.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Todo junto, para inyectarlo en las pantallas y cambiarlo en las pruebas
// ---------------------------------------------------------------------------------------------------

export interface CourseSupportApi {
  loadPublic(subjectId: string): Promise<PublicSupportResult>;
  loadMine(): Promise<MySupportResult>;
  createGroup(subjectId: string, name: string): Promise<CreateGroupResult>;
  previewGroup(code: string): Promise<GroupPreviewResult>;
  joinGroup(code: string): Promise<JoinGroupResult>;
  leaveGroup(subjectId: string): Promise<LeaveGroupResult>;
  loadStaff(subjectId: string): Promise<StaffSupportResult>;
  saveStaff(subjectId: string, settings: StaffSupportSettings): Promise<SaveSupportResult>;
  loadGroups(subjectId: string): Promise<StaffGroupsResult>;
  saveGroupLive(
    groupId: string,
    url: string,
    weekday: number | null,
    time: string,
  ): Promise<SaveGroupLiveResult>;
  renameGroup(groupId: string, name: string, note: string): Promise<RenameGroupResult>;
  loadGroupMembers(groupId: string): Promise<StaffGroupMembersResult>;
  removeGroupMember(
    groupId: string,
    memberKey: string,
    note: string,
  ): Promise<RemoveGroupMemberResult>;
  dissolveGroup(groupId: string, note: string): Promise<DissolveGroupResult>;
}

/** Arma la API con la forma de conseguir el cliente de la nube. Sin cliente, cada llamada falla sin lanzar */
export function createCourseSupportApi(
  getCloud: () => Promise<SupabaseClient | null>,
): CourseSupportApi {
  const failed = { ok: false as const, reason: 'failed' as const };
  const noSession = { ok: false as const, reason: 'unauthorized' as const };
  return {
    loadPublic: async (subjectId) => {
      const cloud = await getCloud();
      return cloud ? loadPublicSupport(cloud, subjectId) : failed;
    },
    loadMine: async () => {
      const cloud = await getCloud();
      return cloud ? loadMySupport(cloud) : noSession;
    },
    createGroup: async (subjectId, name) => {
      const cloud = await getCloud();
      return cloud ? createStudyGroup(cloud, subjectId, name) : noSession;
    },
    previewGroup: async (code) => {
      const cloud = await getCloud();
      return cloud ? previewStudyGroup(cloud, code) : noSession;
    },
    joinGroup: async (code) => {
      const cloud = await getCloud();
      return cloud ? joinStudyGroup(cloud, code) : noSession;
    },
    leaveGroup: async (subjectId) => {
      const cloud = await getCloud();
      return cloud ? leaveStudyGroup(cloud, subjectId) : noSession;
    },
    loadStaff: async (subjectId) => {
      const cloud = await getCloud();
      return cloud ? loadStaffSupport(cloud, subjectId) : noSession;
    },
    saveStaff: async (subjectId, settings) => {
      const cloud = await getCloud();
      return cloud ? saveStaffSupport(cloud, subjectId, settings) : noSession;
    },
    loadGroups: async (subjectId) => {
      const cloud = await getCloud();
      return cloud ? loadStaffGroups(cloud, subjectId) : noSession;
    },
    saveGroupLive: async (groupId, url, weekday, time) => {
      const cloud = await getCloud();
      return cloud ? saveGroupLive(cloud, groupId, url, weekday, time) : noSession;
    },
    renameGroup: async (groupId, name, note) => {
      const cloud = await getCloud();
      return cloud ? renameStaffGroup(cloud, groupId, name, note) : noSession;
    },
    loadGroupMembers: async (groupId) => {
      const cloud = await getCloud();
      return cloud ? loadStaffGroupMembers(cloud, groupId) : noSession;
    },
    removeGroupMember: async (groupId, memberKey, note) => {
      const cloud = await getCloud();
      return cloud ? removeStaffGroupMember(cloud, groupId, memberKey, note) : noSession;
    },
    dissolveGroup: async (groupId, note) => {
      const cloud = await getCloud();
      return cloud ? dissolveStaffGroup(cloud, groupId, note) : noSession;
    },
  };
}
