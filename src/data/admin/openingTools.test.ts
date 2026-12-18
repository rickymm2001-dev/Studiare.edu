import { describe, expect, it, vi } from 'vitest';
import {
  createOpeningToolsApi,
  giveAccessBatch,
  loadAccountsWithoutPassword,
  loadSavedNotice,
  loadSignInInfo,
  parseEmails,
  saveSiteNotice,
} from './openingTools';

const cloudWith = (reply: { data: unknown; error: unknown } | Error) => {
  const rpc = vi.fn(() =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
  );
  return { cloud: { rpc } as never, rpc };
};

const USER = '0e000000-0000-4000-8000-000000000001';
const TARGET = '0e000000-0000-4000-8000-0000000000aa';

const ROW = {
  user_id: USER,
  alias: ' Alumna Uno ',
  email: 'alumna@ejemplo.mx',
  created_at: '2027-01-05T18:00:00+00:00',
  link_sent_at: '2027-01-11T15:00:00+00:00',
  last_sign_in_at: null,
  total: '312',
};

describe('loadAccountsWithoutPassword', () => {
  it('pide la página y regresa las cuentas con el total de todas', async () => {
    const { cloud, rpc } = cloudWith({ data: [ROW], error: null });
    expect(await loadAccountsWithoutPassword(cloud, 2, 25)).toEqual({
      ok: true,
      value: {
        total: 312,
        rows: [
          {
            userId: USER,
            alias: 'Alumna Uno',
            email: 'alumna@ejemplo.mx',
            createdAt: ROW.created_at,
            linkSentAt: ROW.link_sent_at,
            lastSignInAt: null,
          },
        ],
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_accounts_without_password', {
      p_limit: 25,
      p_offset: 50,
    });
  });

  it('sin cuentas regresa la lista vacía y cero, y un alias vacío queda en null', async () => {
    expect(
      await loadAccountsWithoutPassword(cloudWith({ data: [], error: null }).cloud, 0, 10),
    ).toEqual({ ok: true, value: { rows: [], total: 0 } });
    const { cloud } = cloudWith({ data: [{ ...ROW, alias: '  ' }], error: null });
    const result = await loadAccountsWithoutPassword(cloud, 0, 10);
    expect(result.ok && result.value.rows[0]?.alias).toBeNull();
  });

  it.each([
    ['PGRST202', 'unavailable'],
    ['42883', 'unavailable'],
    ['42501', 'forbidden'],
    ['28000', 'forbidden'],
    ['57014', 'failed'],
  ])('el error %s es %s', async (code, reason) => {
    const { cloud } = cloudWith({ data: null, error: { code, message: 'x' } });
    expect(await loadAccountsWithoutPassword(cloud, 0, 10)).toEqual({ ok: false, reason });
  });

  it('una respuesta con otra forma o una red caída es failed, sin lanzar', async () => {
    expect(
      await loadAccountsWithoutPassword(
        cloudWith({ data: [{ nada: 1 }], error: null }).cloud,
        0,
        10,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadAccountsWithoutPassword(cloudWith(new Error('sin red')).cloud, 0, 10)).toEqual(
      { ok: false, reason: 'failed' },
    );
  });
});

describe('loadSignInInfo', () => {
  it('dice si ya creó su contraseña y cuándo entró', async () => {
    const { cloud, rpc } = cloudWith({
      data: { has_password: false, last_sign_in_at: null },
      error: null,
    });
    expect(await loadSignInInfo(cloud, USER)).toEqual({
      ok: true,
      value: { hasPassword: false, lastSignInAt: null },
    });
    expect(rpc).toHaveBeenCalledWith('admin_person_sign_in', { p_user: USER });
  });

  it('sin la función en el servidor es unavailable', async () => {
    const { cloud } = cloudWith({ data: null, error: { code: 'PGRST202' } });
    expect(await loadSignInInfo(cloud, USER)).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('giveAccessBatch', () => {
  const input = {
    emails: ['a@ejemplo.mx', 'b@ejemplo.mx'],
    scope: 'block' as const,
    targetId: TARGET,
    endsAt: '2027-07-01T05:59:59.000Z',
    note: 'Grupo de enero',
  };

  it('manda la lista en el cuerpo y regresa qué pasó con cada correo', async () => {
    const { cloud, rpc } = cloudWith({
      data: [
        { email: 'a@ejemplo.mx', status: 'given', user_id: USER },
        { email: 'b@ejemplo.mx', status: 'missing', user_id: null },
      ],
      error: null,
    });
    expect(await giveAccessBatch(cloud, input)).toEqual({
      ok: true,
      value: [
        { email: 'a@ejemplo.mx', status: 'given' },
        { email: 'b@ejemplo.mx', status: 'missing' },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('admin_give_course_access_batch', {
      p_emails: ['a@ejemplo.mx', 'b@ejemplo.mx'],
      p_scope: 'block',
      p_target: TARGET,
      p_ends_at: input.endsAt,
      p_note: 'Grupo de enero',
    });
  });

  it('lo que la base rechaza llega con su hint', async () => {
    const { cloud } = cloudWith({ data: null, error: { code: '22023', hint: 'too_many' } });
    expect(await giveAccessBatch(cloud, input)).toEqual({
      ok: false,
      reason: 'invalid',
      hint: 'too_many',
    });
    const bare = cloudWith({ data: null, error: { code: '22023', hint: null } });
    expect(await giveAccessBatch(bare.cloud, input)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('un estado desconocido es failed', async () => {
    const { cloud } = cloudWith({ data: [{ email: 'a@ejemplo.mx', status: 'otro' }], error: null });
    expect(await giveAccessBatch(cloud, input)).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('el aviso general del admin', () => {
  it('lee el aviso guardado con su fecha, aunque esté apagado', async () => {
    const { cloud, rpc } = cloudWith({
      data: {
        enabled: false,
        text: 'Mantenimiento',
        tone: 'urgent',
        updated_at: '2027-01-10T00:00:00Z',
      },
      error: null,
    });
    expect(await loadSavedNotice(cloud)).toEqual({
      ok: true,
      value: {
        enabled: false,
        text: 'Mantenimiento',
        tone: 'urgent',
        updatedAt: '2027-01-10T00:00:00Z',
      },
    });
    expect(rpc).toHaveBeenCalledWith('admin_site_notice');
  });

  it('guarda el texto, el tono y si está prendido', async () => {
    const { cloud, rpc } = cloudWith({
      data: { enabled: true, text: 'Volvemos a las 10', tone: 'notice' },
      error: null,
    });
    expect(
      await saveSiteNotice(cloud, { text: 'Volvemos a las 10', enabled: true, tone: 'notice' }),
    ).toEqual({ ok: true, value: { enabled: true, text: 'Volvemos a las 10', tone: 'notice' } });
    expect(rpc).toHaveBeenCalledWith('admin_set_site_notice', {
      p_text: 'Volvemos a las 10',
      p_enabled: true,
      p_tone: 'notice',
    });
  });

  it('sin la función en el servidor, leer y guardar son unavailable', async () => {
    const missing = { data: null, error: { code: '42883' } };
    expect(await loadSavedNotice(cloudWith(missing).cloud)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(
      await saveSiteNotice(cloudWith(missing).cloud, { text: 'x', enabled: false, tone: 'notice' }),
    ).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('createOpeningToolsApi', () => {
  it('sin la nube configurada todo es failed, sin lanzar', async () => {
    const api = createOpeningToolsApi(() => Promise.resolve(null));
    expect(await api.withoutPassword(0, 10)).toEqual({ ok: false, reason: 'failed' });
    expect(await api.readNotice()).toEqual({ ok: false, reason: 'failed' });
  });

  it('si la nube no carga tampoco lanza', async () => {
    const api = createOpeningToolsApi(() => Promise.reject(new Error('sin red')));
    expect(await api.signIn(USER)).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('parseEmails', () => {
  it('separa por líneas, comas, punto y coma y espacios, en minúsculas y sin repetir', () => {
    expect(
      parseEmails(' Ana@Ejemplo.mx\nbeto@ejemplo.mx, ana@ejemplo.mx ;carla@ejemplo.mx\n\n'),
    ).toEqual({
      valid: ['ana@ejemplo.mx', 'beto@ejemplo.mx', 'carla@ejemplo.mx'],
      invalid: [],
      repeated: 1,
    });
  });

  it('aparta lo que no tiene forma de correo, tal como se pegó', () => {
    expect(parseEmails('ana@ejemplo.mx, Beto, sin@punto, @ejemplo.mx')).toEqual({
      valid: ['ana@ejemplo.mx'],
      invalid: ['Beto', 'sin@punto', '@ejemplo.mx'],
      repeated: 0,
    });
  });

  it('nada pegado es nada', () => {
    expect(parseEmails('  \n ')).toEqual({ valid: [], invalid: [], repeated: 0 });
  });
});
