import { describe, expect, it, vi } from 'vitest';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { createApprovalApi } from './api';
import * as api from './approvalApi';

const S1 = '11111111-1111-4111-8111-111111111111';
const L1 = '22222222-2222-4222-8222-222222222222';
const AT = '2026-12-15T10:00:00.000Z';

function rpcCloud(reply: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
  return { cloud: { rpc } as unknown as CourseAdminCloud, rpc };
}

describe('errores', () => {
  it.each([
    ['42501', 'not_admin'],
    ['28000', 'no_session'],
    ['XX000', 'unknown'],
    [undefined, 'network'],
  ])('traduce %s como %s', async (code, reason) => {
    const { cloud } = rpcCloud({ error: { code } });
    expect(await api.pendingCount(cloud)).toEqual({ ok: false, reason });
  });

  it('deja pasar el texto de un dato inválido', async () => {
    const { cloud } = rpcCloud({ error: { code: '22023', message: 'Todavía es un borrador' } });
    expect(await api.approve(cloud, 'lesson', L1)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Todavía es un borrador',
    });
    const bare = rpcCloud({ error: { code: '22023' } });
    expect(await api.approve(bare.cloud, 'lesson', L1)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('una excepción de red no lanza', async () => {
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as CourseAdminCloud;
    expect(await api.clearDraft(cloud, S1)).toEqual({ ok: false, reason: 'network' });
  });

  it('una respuesta que no se entiende es unknown', async () => {
    const { cloud } = rpcCloud({ data: { nada: 1 } });
    expect(await api.approve(cloud, 'subject', S1)).toEqual({ ok: false, reason: 'unknown' });
    expect(await api.pendingCount(cloud)).toEqual({ ok: false, reason: 'unknown' });
    expect(await api.setSample(cloud, 'lesson', L1, true)).toEqual({
      ok: false,
      reason: 'unknown',
    });
    expect(await api.readDraft(cloud, S1)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('aprobar', () => {
  it('manda qué se aprueba y regresa las que siguen sin precio', async () => {
    const { cloud, rpc } = rpcCloud({
      data: { approved: 2, missing_price: [{ lesson_id: L1, title: 'Clase de prueba' }] },
    });
    expect(await api.approve(cloud, 'subject', S1)).toEqual({
      ok: true,
      value: { approved: 2, missingPrice: [{ lessonId: L1, title: 'Clase de prueba' }] },
    });
    expect(rpc).toHaveBeenCalledWith('admin_approve_course_node', { p_kind: 'subject', p_id: S1 });
  });

  it('cuenta lo que espera aprobación', async () => {
    const { cloud, rpc } = rpcCloud({ data: { lessons: 3, subjects: 1 } });
    expect(await api.pendingCount(cloud)).toEqual({ ok: true, value: { lessons: 3, subjects: 1 } });
    expect(rpc).toHaveBeenCalledWith('admin_pending_counts', undefined);
  });
});

describe('curso público u oculto', () => {
  it('manda el estado que pide y lo da por hecho solo si la base contesta ese mismo', async () => {
    const hidden = rpcCloud({ data: 'hidden' });
    expect(await api.setVisible(hidden.cloud, 'subject', S1, false)).toEqual({
      ok: true,
      value: true,
    });
    expect(hidden.rpc).toHaveBeenCalledWith('instr_set_status', {
      p_kind: 'subject',
      p_id: S1,
      p_status: 'hidden',
    });
    const lesson = rpcCloud({ data: 'hidden' });
    await api.setVisible(lesson.cloud, 'lesson', L1, false);
    expect(lesson.rpc).toHaveBeenCalledWith('instr_set_status', {
      p_kind: 'lesson',
      p_id: L1,
      p_status: 'hidden',
    });
    const shown = rpcCloud({ data: 'published' });
    expect(await api.setVisible(shown.cloud, 'subject', S1, true)).toEqual({
      ok: true,
      value: true,
    });
    const waiting = rpcCloud({ data: 'pending' });
    expect(await api.setVisible(waiting.cloud, 'subject', S1, true)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });
});

describe('clases de muestra', () => {
  it('regresa cuántas cambiaron, también si fue ninguna', async () => {
    const { cloud, rpc } = rpcCloud({ data: 4 });
    expect(await api.setSample(cloud, 'block', L1, false)).toEqual({ ok: true, value: 4 });
    expect(rpc).toHaveBeenCalledWith('admin_set_free_sample', {
      p_kind: 'block',
      p_id: L1,
      p_on: false,
    });
    expect(await api.setSample(rpcCloud({ data: 0 }).cloud, 'lesson', L1, true)).toEqual({
      ok: true,
      value: 0,
    });
  });
});

describe('precios en borrador', () => {
  it('un curso sin borrador regresa null y no es un error', async () => {
    const { cloud, rpc } = rpcCloud({ data: null });
    expect(await api.readDraft(cloud, S1)).toEqual({ ok: true, value: null });
    expect(rpc).toHaveBeenCalledWith('admin_read_price_draft', { p_subject: S1 });
  });

  it('lee y guarda los mismos renglones', async () => {
    const key = `lesson:${L1}`;
    const stored = { key, amount_mxn: 1.11, months: null };
    const { cloud } = rpcCloud({ data: { rows: [stored], saved_at: AT } });
    const draft = await api.readDraft(cloud, S1);
    const rows = [{ key, amountMxn: 1.11, months: null }];
    expect(draft).toEqual({ ok: true, value: { rows, savedAt: AT } });

    const save = rpcCloud({ data: null });
    expect(await api.saveDraft(save.cloud, S1, rows)).toEqual({ ok: true, value: true });
    expect(save.rpc).toHaveBeenCalledWith('admin_save_price_draft', {
      p_subject: S1,
      p_rows: [stored],
    });
  });

  it('borra el borrador', async () => {
    const { cloud, rpc } = rpcCloud({ data: null });
    expect(await api.clearDraft(cloud, S1)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_clear_price_draft', { p_subject: S1 });
  });
});

describe('el objeto de las pantallas', () => {
  it('sin la nube configurada cada llamada regresa network', async () => {
    const none = createApprovalApi(() => Promise.resolve(null));
    const down = { ok: false, reason: 'network' };
    expect(await none.approve('lesson', L1)).toEqual(down);
    expect(await none.pendingCount()).toEqual(down);
    expect(await none.setVisible('subject', S1, false)).toEqual(down);
    expect(await none.setSample('lesson', L1, true)).toEqual(down);
    expect(await none.readDraft(S1)).toEqual(down);
    expect(await none.saveDraft(S1, [])).toEqual(down);
    expect(await none.clearDraft(S1)).toEqual(down);
  });

  it('con nube pasa los argumentos en su orden', async () => {
    const { cloud, rpc } = rpcCloud({ data: 1 });
    const screen = createApprovalApi(() => Promise.resolve(cloud as never));
    expect(await screen.setSample('subject', S1, true)).toEqual({ ok: true, value: 1 });
    expect(rpc).toHaveBeenCalledWith('admin_set_free_sample', {
      p_kind: 'subject',
      p_id: S1,
      p_on: true,
    });
  });
});
