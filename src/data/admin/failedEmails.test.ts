import { describe, expect, it, vi } from 'vitest';
import { loadFailedEmails, requeueFailedEmail } from './failedEmails';

const cloudWith = (reply: { data: unknown; error: unknown } | Error) => {
  const rpc = vi.fn(() =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
  );
  return { cloud: { rpc } as never, rpc };
};

const ROW = {
  id: '0e000000-0000-4000-8000-000000000001',
  kind: 'course_purchase',
  created_at: '2027-01-20T18:00:00+00:00',
  attempts: 5,
  last_error: ' Resend respondió 422 para [correo] ',
  recipient: 'user',
  recipient_alias: 'Alumna Uno',
  exhausted: true,
  total: '7',
};

describe('loadFailedEmails', () => {
  it('pide la lista con su tope y la regresa con el total de todos', async () => {
    const { cloud, rpc } = cloudWith({ data: [ROW], error: null });
    expect(await loadFailedEmails(cloud, 20)).toEqual({
      ok: true,
      total: 7,
      rows: [
        {
          id: ROW.id,
          kind: 'course_purchase',
          createdAt: ROW.created_at,
          attempts: 5,
          lastError: 'Resend respondió 422 para [correo]',
          recipient: 'user',
          recipientAlias: 'Alumna Uno',
          exhausted: true,
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('admin_failed_emails', { p_limit: 20 });
  });

  it('sin fallidos regresa la lista vacía y cero', async () => {
    const { cloud } = cloudWith({ data: [], error: null });
    expect(await loadFailedEmails(cloud)).toEqual({ ok: true, rows: [], total: 0 });
  });

  it('un error o un alias vacíos quedan en null', async () => {
    const { cloud } = cloudWith({
      data: [{ ...ROW, last_error: null, recipient: 'team', recipient_alias: '  ' }],
      error: null,
    });
    const result = await loadFailedEmails(cloud);
    expect(result.ok && result.rows[0]).toMatchObject({
      lastError: null,
      recipient: 'team',
      recipientAlias: null,
    });
  });

  it.each(['PGRST202', '42883'])(
    'si el servidor todavía no tiene la función (%s) lo dice como no disponible',
    async (code) => {
      const { cloud } = cloudWith({ data: null, error: { code } });
      expect(await loadFailedEmails(cloud)).toEqual({ ok: false, reason: 'unavailable' });
    },
  );

  it('sin permiso, con otro error, con una forma rara o sin red no lanza', async () => {
    expect(
      await loadFailedEmails(cloudWith({ data: null, error: { code: '42501' } }).cloud),
    ).toEqual({ ok: false, reason: 'forbidden' });
    expect(await loadFailedEmails(cloudWith({ data: null, error: { code: '500' } }).cloud)).toEqual(
      {
        ok: false,
        reason: 'failed',
      },
    );
    expect(
      await loadFailedEmails(
        cloudWith({ data: [{ ...ROW, recipient: 'otro' }], error: null }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadFailedEmails(cloudWith(new Error('sin red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('requeueFailedEmail', () => {
  it('manda el id y dice que regresó a la cola', async () => {
    const { cloud, rpc } = cloudWith({ data: { ok: true }, error: null });
    expect(await requeueFailedEmail(cloud, ROW.id)).toBe('requeued');
    expect(rpc).toHaveBeenCalledWith('admin_requeue_email', { p_id: ROW.id });
  });

  it.each(['not_found', 'not_failed'])('con %s dice que ya no estaba fallido', async (reason) => {
    const { cloud } = cloudWith({ data: { ok: false, reason }, error: null });
    expect(await requeueFailedEmail(cloud, ROW.id)).toBe('gone');
  });

  it('traduce los errores y no lanza', async () => {
    const reply = (code: string) => cloudWith({ data: null, error: { code } }).cloud;
    expect(await requeueFailedEmail(reply('PGRST202'), ROW.id)).toBe('unavailable');
    expect(await requeueFailedEmail(reply('42501'), ROW.id)).toBe('forbidden');
    expect(await requeueFailedEmail(reply('500'), ROW.id)).toBe('failed');
    expect(
      await requeueFailedEmail(
        cloudWith({ data: { ok: false, reason: 'otra' }, error: null }).cloud,
        ROW.id,
      ),
    ).toBe('failed');
    expect(await requeueFailedEmail(cloudWith({ data: null, error: null }).cloud, ROW.id)).toBe(
      'failed',
    );
    expect(await requeueFailedEmail(cloudWith(new Error('sin red')).cloud, ROW.id)).toBe('failed');
  });
});
