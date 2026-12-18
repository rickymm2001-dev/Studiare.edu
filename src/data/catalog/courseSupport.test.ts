// El seguimiento por WhatsApp y Meet contra un cliente falso. Lo que cambia con 20270122000006: has_live dice si de
// verdad hay sesión en vivo, y el equipo renombra un grupo, saca a un integrante y lo deshace. Sin esa migración la
// lectura se porta como antes y las tres acciones dicen que todavía no están
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  dissolveStaffGroup,
  loadMySupport,
  loadPublicSupport,
  loadStaffGroupMembers,
  removeStaffGroupMember,
  renameStaffGroup,
} from './courseSupport';

const SUBJECT = '11111111-1111-4111-8111-111111111111';
const GROUP = '22222222-2222-4222-8222-222222222222';

function cloudWith(reply: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
}

const publicRow = (patch: object = {}) => ({
  active: true,
  reply_hours_min: 4,
  reply_hours_max: 6,
  service_hours: 'de 8 a 22 h',
  live_threshold_pct: 50,
  has_live: true,
  group_max: 8,
  instructor_name: 'Dra. Prueba',
  instructor_credential: null,
  live_weekday: 4,
  live_time: '20:00',
  live_minutes: 60,
  ...patch,
});

const myRow = (patch: object = {}) => ({
  subject_id: SUBJECT,
  subject_slug: 'biologia',
  subject_title: 'Biología',
  instructor_name: 'Dra. Prueba',
  instructor_credential: null,
  coverage_pct: 80,
  live_threshold_pct: 50,
  tier: 'group',
  whatsapp_e164: '+525512345678',
  reply_hours_min: 4,
  reply_hours_max: 6,
  service_hours: null,
  live_url: null,
  live_weekday: 4,
  live_time: '20:00',
  live_minutes: 60,
  group_max: 8,
  group_id: null,
  group_name: null,
  group_code: null,
  group_live_url: null,
  group_live_weekday: null,
  group_live_time: null,
  group_live_minutes: null,
  group_members: null,
  group_is_mine: false,
  ...patch,
});

describe('has_live en lo público', () => {
  it('pasa tal cual lo que dice la base', async () => {
    const yes = await loadPublicSupport(cloudWith({ data: [publicRow()] }).cloud, SUBJECT);
    expect(yes.ok && yes.support?.hasLive).toBe(true);
    const no = await loadPublicSupport(
      cloudWith({ data: [publicRow({ has_live: false })] }).cloud,
      SUBJECT,
    );
    expect(no.ok && no.support?.hasLive).toBe(false);
    // Lo demás no cambia
    expect(no.ok && no.support?.liveThresholdPct).toBe(50);
  });
});

describe('has_live en lo del alumno', () => {
  it('una base anterior no lo manda y cuenta como que sí hay sesión', async () => {
    const result = await loadMySupport(cloudWith({ data: [myRow()] }).cloud);
    expect(result.ok && result.subjects[0]?.hasLive).toBe(true);
  });

  it('con la base al día dice lo que hay', async () => {
    const result = await loadMySupport(
      cloudWith({ data: [myRow({ has_live: false }), myRow({ has_live: true })] }).cloud,
    );
    expect(result.ok && result.subjects.map((subject) => subject.hasLive)).toEqual([false, true]);
  });
});

describe('renombrar un grupo', () => {
  it('manda el grupo, el nombre y la nota, y dice si cambió', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await renameStaffGroup(cloud, GROUP, 'Los Ribosomas', 'Nombre ofensivo')).toEqual({
      ok: true,
      changed: true,
    });
    expect(rpc).toHaveBeenCalledWith('staff_rename_study_group', {
      p_group: GROUP,
      p_name: 'Los Ribosomas',
      p_note: 'Nombre ofensivo',
    });
    expect(
      await renameStaffGroup(cloudWith({ data: false }).cloud, GROUP, 'Igual', 'nota'),
    ).toEqual({ ok: true, changed: false });
  });

  it('sin la función en la base dice que todavía no está', async () => {
    for (const code of ['PGRST202', '42883']) {
      expect(
        await renameStaffGroup(cloudWith({ error: { code } }).cloud, GROUP, 'Nombre', 'nota'),
      ).toEqual({ ok: false, reason: 'unavailable' });
    }
  });

  it('lee lo que la base rechaza', async () => {
    const failing = (error: object) =>
      renameStaffGroup(cloudWith({ error }).cloud, GROUP, 'N', 'n');
    expect(await failing({ code: '22023', hint: 'invalid_name' })).toEqual({
      ok: false,
      reason: 'invalid_name',
    });
    expect(await failing({ code: '22023', hint: 'invalid_note' })).toEqual({
      ok: false,
      reason: 'invalid_note',
    });
    expect(await failing({ code: '22023', hint: 'not_found' })).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(await failing({ code: '28000' })).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await failing({ code: '42501', message: 'no es su curso' })).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await failing({ code: 'XX000' })).toEqual({ ok: false, reason: 'failed' });
    // Una respuesta que no es sí o no tampoco se da por buena
    expect(await renameStaffGroup(cloudWith({ data: 'ok' }).cloud, GROUP, 'N', 'n')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('integrantes de un grupo', () => {
  it('trae la llave de cada integrante, nunca el id de su cuenta', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        { member_key: 'k1', alias: 'Ana', joined_at: '2026-12-01T00:00:00Z', is_creator: true },
        { member_key: 'k2', alias: 'Beto', joined_at: '2026-12-02T00:00:00Z', is_creator: false },
      ],
    });
    expect(await loadStaffGroupMembers(cloud, GROUP)).toEqual({
      ok: true,
      members: [
        { key: 'k1', alias: 'Ana', joinedAt: '2026-12-01T00:00:00Z', isCreator: true },
        { key: 'k2', alias: 'Beto', joinedAt: '2026-12-02T00:00:00Z', isCreator: false },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('staff_study_group_members', { p_group: GROUP });
  });

  it('sin la función dice que todavía no está, y una forma rara es un fallo', async () => {
    expect(
      await loadStaffGroupMembers(cloudWith({ error: { code: 'PGRST202' } }).cloud, GROUP),
    ).toEqual({ ok: false, reason: 'unavailable' });
    expect(
      await loadStaffGroupMembers(cloudWith({ data: [{ alias: 'Ana' }] }).cloud, GROUP),
    ).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('sacar a un integrante', () => {
  it('manda la llave y la nota, y dice si de verdad salió', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await removeStaffGroupMember(cloud, GROUP, 'k2', 'Ya no cursa')).toEqual({
      ok: true,
      removed: true,
    });
    expect(rpc).toHaveBeenCalledWith('staff_remove_group_member', {
      p_group: GROUP,
      p_member_key: 'k2',
      p_note: 'Ya no cursa',
    });
    expect(
      await removeStaffGroupMember(cloudWith({ data: false }).cloud, GROUP, 'k9', 'nota'),
    ).toEqual({ ok: true, removed: false });
    expect(
      await removeStaffGroupMember(cloudWith({ error: { code: '42883' } }).cloud, GROUP, 'k', 'n'),
    ).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('deshacer un grupo', () => {
  it('manda la nota y devuelve cuántos integrantes tenía', async () => {
    const { cloud, rpc } = cloudWith({ data: 3 });
    expect(await dissolveStaffGroup(cloud, GROUP, 'Grupo duplicado')).toEqual({
      ok: true,
      members: 3,
    });
    expect(rpc).toHaveBeenCalledWith('staff_dissolve_study_group', {
      p_group: GROUP,
      p_note: 'Grupo duplicado',
    });
    expect(
      await dissolveStaffGroup(cloudWith({ error: { code: 'PGRST202' } }).cloud, GROUP, 'nota'),
    ).toEqual({ ok: false, reason: 'unavailable' });
    expect(
      await dissolveStaffGroup(
        cloudWith({ error: { code: '22023', hint: 'not_found' } }).cloud,
        GROUP,
        'nota',
      ),
    ).toEqual({ ok: false, reason: 'not_found' });
  });
});
