import { describe, expect, it, vi } from 'vitest';
import { createCourseAdminApi } from './api';
import * as api from './courseAdminApi';
import type { CourseAdminCloud } from './courseAdminApi';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const AT = '2026-12-01T10:00:00.000Z';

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
    const result = await api.listInstructors(cloud);
    expect(result).toEqual({ ok: false, reason });
  });

  it('deja pasar el texto de un dato inválido (22023) para decirle qué corregir', async () => {
    const { cloud } = rpcCloud({
      error: { code: '22023', message: 'Primero reasigna sus materias' },
    });
    expect(await api.setInstructorRole(cloud, U1, false)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Primero reasigna sus materias',
    });
  });

  it('al nombrar instructor conserva el motivo con el que set_user_role rechaza (42501)', async () => {
    const { cloud } = rpcCloud({ error: { code: '42501', message: 'Nadie cambia su propio rol' } });
    expect(await api.setInstructorRole(cloud, U1, true)).toEqual({
      ok: false,
      reason: 'not_admin',
      message: 'Nadie cambia su propio rol',
    });
  });

  it('una excepción de red no lanza', async () => {
    const cloud = { rpc: vi.fn().mockRejectedValue(new Error('x')) } as unknown as CourseAdminCloud;
    expect(await api.listSubjects(cloud)).toEqual({ ok: false, reason: 'network' });
  });

  it('una respuesta que no se entiende es unknown', async () => {
    const { cloud } = rpcCloud({ data: [{ nada: 1 }] });
    expect(await api.listSubjects(cloud)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('alumnos y accesos', () => {
  it('busca por correo en el cuerpo de la petición', async () => {
    const { cloud, rpc } = rpcCloud({
      data: [{ user_id: U1, alias: 'Ana', email: 'ana@x.mx', role: 'student', created_at: AT }],
    });
    const result = await api.findStudent(cloud, 'ana@x');
    expect(rpc).toHaveBeenCalledWith('admin_find_student', { p_email: 'ana@x' });
    expect(result).toEqual({
      ok: true,
      value: [{ userId: U1, alias: 'Ana', email: 'ana@x.mx', role: 'student', createdAt: AT }],
    });
  });

  it('da acceso con nota vacía como null y pasa el alcance', async () => {
    const { cloud, rpc } = rpcCloud({ data: U2 });
    const result = await api.giveAccess(cloud, {
      userId: U1,
      scope: 'tools',
      targetId: null,
      endsAt: AT,
      note: '  ',
    });
    expect(result).toEqual({ ok: true, value: U2 });
    expect(rpc).toHaveBeenCalledWith('admin_give_course_access', {
      p_user: U1,
      p_scope: 'tools',
      p_target: null,
      p_ends_at: AT,
      p_note: null,
    });
  });

  it('avisar de un acceso manda solo el acceso y dice si el correo quedó en la cola', async () => {
    const sent = rpcCloud({ data: { ok: true } });
    expect(await api.notifyAccess(sent.cloud, U2)).toEqual({ ok: true, value: { sent: true } });
    expect(sent.rpc).toHaveBeenCalledWith('admin_notify_course_access', { p_grant: U2 });
    const off = rpcCloud({ data: { ok: false, reason: 'delivery_off' } });
    expect(await api.notifyAccess(off.cloud, U2)).toEqual({
      ok: true,
      value: { sent: false, reason: 'delivery_off' },
    });
    // Una respuesta que no se entiende no pasa por un correo mandado
    for (const data of [true, null, { ok: false, reason: 'otra' }]) {
      expect(await api.notifyAccess(rpcCloud({ data }).cloud, U2)).toEqual({
        ok: false,
        reason: 'unknown',
      });
    }
  });

  it('quita con el motivo recortado', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    expect(await api.revokeAccess(cloud, U2, ' pidió la baja ')).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_revoke_course_access', {
      p_grant: U2,
      p_reason: 'pidió la baja',
    });
  });

  it('lista los accesos con su estado', async () => {
    const { cloud } = rpcCloud({
      data: [
        {
          id: U2,
          scope: 'subject',
          title: 'Anatomía',
          source: 'manual',
          state: 'revoked',
          starts_at: AT,
          ends_at: AT,
          created_at: AT,
          note: null,
          revoked_at: AT,
          revoke_reason: 'admin',
        },
      ],
    });
    const result = await api.listUserAccess(cloud, U1);
    expect(result.ok && result.value[0]).toMatchObject({ state: 'revoked', source: 'manual' });
  });
});

describe('compras', () => {
  const ORDER = {
    id: U1,
    user_id: U2,
    alias: 'Ana',
    email: 'ana@x.mx',
    kind: 'lesson',
    title: 'Mediastino',
    list_price_mxn: '1.50',
    credits_applied_mxn: 0,
    charged_mxn: '1.50',
    method: 'card',
    status: 'paid',
    created_at: AT,
    paid_at: AT,
    incident_count: 1,
    total: '7',
  };

  it('pagina con el estado y trae el total', async () => {
    const { cloud, rpc } = rpcCloud({ data: [ORDER] });
    const result = await api.listOrders(cloud, { status: 'paid', page: 2 });
    expect(rpc).toHaveBeenCalledWith('admin_list_orders', {
      p_status: 'paid',
      p_limit: api.COURSE_ADMIN_PAGE_SIZE,
      p_offset: 2 * api.COURSE_ADMIN_PAGE_SIZE,
    });
    expect(result.ok && result.value.total).toBe(7);
    expect(result.ok && result.value.rows[0]).toMatchObject({ chargedMxn: 1.5, incidentCount: 1 });
  });

  it('el vencimiento solo sale si el servidor lo manda, para no suponer que una pendiente no tiene ficha', async () => {
    const without = await api.listOrders(rpcCloud({ data: [ORDER] }).cloud, {
      status: null,
      page: 0,
    });
    expect(without.ok && 'expiresAt' in (without.value.rows[0] ?? {})).toBe(false);
    const sent = await api.listOrders(
      rpcCloud({
        data: [
          { ...ORDER, expires_at: AT },
          { ...ORDER, expires_at: null },
        ],
      }).cloud,
      { status: null, page: 0 },
    );
    expect(sent.ok && sent.value.rows.map((row) => row.expiresAt)).toEqual([AT, null]);
  });

  it('una lista vacía da total cero', async () => {
    const { cloud } = rpcCloud({ data: [] });
    expect(await api.listIncidents(cloud, 0)).toEqual({ ok: true, value: { rows: [], total: 0 } });
  });
});

describe('productos y precios', () => {
  const row = (patch: Record<string, unknown>) => ({
    product_id: U1,
    kind: 'subject',
    plan: null,
    target_id: U2,
    title: 'Anatomía',
    context_title: null,
    access_months: 6,
    visible: true,
    price_id: null,
    amount_mxn: null,
    billing: null,
    valid_from: null,
    stripe_price_id: null,
    created_at: AT,
    ...patch,
  });

  it('junta los precios vigentes por producto y deja sin precio al que no lo tiene', async () => {
    const { cloud } = rpcCloud({
      data: [
        row({ price_id: U2, amount_mxn: '2.50', billing: 'one_time', valid_from: AT }),
        row({
          product_id: U2,
          kind: 'plan',
          plan: 'pro',
          target_id: null,
          access_months: null,
          price_id: U1,
          amount_mxn: 3,
          billing: 'month',
          valid_from: AT,
          stripe_price_id: 'price_abc',
        }),
        row({
          product_id: U2,
          kind: 'plan',
          plan: 'pro',
          target_id: null,
          access_months: null,
          price_id: U2,
          amount_mxn: 4,
          billing: 'year',
          valid_from: AT,
          stripe_price_id: 'price_def',
        }),
        row({ product_id: '33333333-3333-4333-8333-333333333333' }),
      ],
    });
    const result = await api.listProducts(cloud);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(3);
    expect(result.value[0]?.prices).toEqual([
      { id: U2, amountMxn: 2.5, billing: 'one_time', validFrom: AT, stripePriceId: null },
    ]);
    expect(result.value[1]?.prices.map((price) => price.billing)).toEqual(['month', 'year']);
    expect(result.value[2]?.prices).toEqual([]);
  });

  it('agrega un precio con los argumentos de la función y sin cifras propias', async () => {
    const { cloud, rpc } = rpcCloud({ data: U2 });
    await api.setProductPrice(cloud, {
      productId: U1,
      amountMxn: 1.23,
      billing: 'one_time',
      stripePriceId: null,
    });
    expect(rpc).toHaveBeenCalledWith('admin_set_product_price', {
      p_product: U1,
      p_amount_mxn: 1.23,
      p_billing: 'one_time',
      p_stripe_price_id: null,
    });
  });

  it('crea, actualiza y lee la historia', async () => {
    const created = rpcCloud({ data: U2 });
    expect(
      await api.createProduct(created.cloud, { kind: 'block', targetId: U1, accessMonths: 6 }),
    ).toEqual({
      ok: true,
      value: U2,
    });
    expect(created.rpc).toHaveBeenCalledWith('admin_create_product', {
      p_kind: 'block',
      p_target: U1,
      p_access_months: 6,
    });
    const updated = rpcCloud({ data: null });
    expect(
      await api.updateProduct(updated.cloud, { productId: U1, accessMonths: 12, visible: true }),
    ).toEqual({
      ok: true,
      value: true,
    });
    const history = rpcCloud({
      data: [
        {
          id: U1,
          amount_mxn: 5,
          billing: 'one_time',
          stripe_price_id: null,
          valid_from: AT,
          created_by: U2,
          is_current: true,
        },
      ],
    });
    const result = await api.listPriceHistory(history.cloud, U1);
    expect(result.ok && result.value[0]).toMatchObject({ amountMxn: 5, isCurrent: true });
  });
});

describe('instructores y avisos', () => {
  it('asigna la materia o la deja sin dueño', async () => {
    const { cloud, rpc } = rpcCloud({ data: null });
    await api.assignSubjectInstructor(cloud, U1, null);
    expect(rpc).toHaveBeenCalledWith('admin_assign_subject_instructor', {
      p_subject: U1,
      p_instructor: null,
    });
  });

  it('lista avisos y marca uno como atendido', async () => {
    const { cloud } = rpcCloud({
      data: [
        {
          id: '5',
          kind: 'device_switching',
          user_id: U1,
          alias: 'Ana',
          email: null,
          detail: { n: 3 },
          created_at: AT,
          resolved_at: null,
          total: 1,
        },
      ],
    });
    const result = await api.listAlerts(cloud, { includeResolved: false, page: 0 });
    expect(result.ok && result.value.rows[0]).toMatchObject({ id: 5, kind: 'device_switching' });
    const attended = rpcCloud({ data: true });
    expect(await api.attendAlert(attended.cloud, 5)).toEqual({ ok: true, value: true });
    expect(attended.rpc).toHaveBeenCalledWith('admin_attend_alert', { p_id: 5 });
  });
});

describe('catálogo para elegir destinos', () => {
  function fromCloud(reply: { data?: unknown; error?: { code?: string } | null }) {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: reply.data ?? [], error: reply.error ?? null }),
    };
    const from = vi.fn().mockReturnValue(chain);
    return { cloud: { from, rpc: vi.fn() } as unknown as CourseAdminCloud, from, chain };
  }

  it('lista columnas, nunca select *', async () => {
    const { cloud, from, chain } = fromCloud({
      data: [{ id: U1, title: 'Tórax', status: 'pending' }],
    });
    const result = await api.listBlocks(cloud, U2);
    expect(from).toHaveBeenCalledWith('blocks');
    expect(chain.select).toHaveBeenCalledWith('id, title, status');
    expect(chain.eq).toHaveBeenCalledWith('subject_id', U2);
    expect(result).toEqual({ ok: true, value: [{ id: U1, title: 'Tórax', status: 'pending' }] });
  });

  it('las clases se piden por bloque y un error se traduce', async () => {
    const { cloud, chain } = fromCloud({ error: { code: '42501' } });
    expect(await api.listLessons(cloud, U2)).toEqual({ ok: false, reason: 'not_admin' });
    expect(chain.eq).toHaveBeenCalledWith('block_id', U2);
  });
});

describe('createCourseAdminApi', () => {
  it('sin nube cada llamada regresa network', async () => {
    const bundle = createCourseAdminApi(() => Promise.resolve(null));
    expect(await bundle.listProducts()).toEqual({ ok: false, reason: 'network' });
  });

  it('con nube llama a la función con el cliente', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const bundle = createCourseAdminApi(() => Promise.resolve({ rpc } as never));
    expect(await bundle.listInstructors()).toEqual({ ok: true, value: [] });
    expect(rpc).toHaveBeenCalledWith('admin_list_instructors', undefined);
  });
});

describe('reseñas (G3)', () => {
  const REVIEW_ID = '33333333-3333-4333-8333-333333333333';
  const row = {
    id: REVIEW_ID,
    subject_id: U1,
    subject_title: 'Materia de prueba',
    rating: 4,
    body: 'Bien',
    author_alias: 'Ana',
    created_at: AT,
    updated_at: AT,
    hidden_at: null,
    hidden_reason: null,
    total: '1',
  };

  it('lista con el filtro y la página, y arma el modelo sin correos', async () => {
    const { cloud, rpc } = rpcCloud({ data: [row] });
    const result = await api.listReviews(cloud, { status: 'hidden', page: 1 });
    expect(rpc).toHaveBeenCalledWith('admin_list_reviews', {
      p_status: 'hidden',
      p_limit: api.COURSE_ADMIN_PAGE_SIZE,
      p_offset: api.COURSE_ADMIN_PAGE_SIZE,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        total: 1,
        rows: [
          {
            id: REVIEW_ID,
            subjectId: U1,
            subjectTitle: 'Materia de prueba',
            rating: 4,
            body: 'Bien',
            authorAlias: 'Ana',
            createdAt: AT,
            updatedAt: AT,
            hiddenAt: null,
            hiddenReason: null,
          },
        ],
      },
    });
  });

  it('esconde con motivo y devuelve si cambió', async () => {
    const { cloud, rpc } = rpcCloud({ data: true });
    expect(await api.setReviewHidden(cloud, REVIEW_ID, true, 'Motivo de prueba')).toEqual({
      ok: true,
      value: true,
    });
    expect(rpc).toHaveBeenCalledWith('admin_set_review_hidden', {
      p_review: REVIEW_ID,
      p_hidden: true,
      p_reason: 'Motivo de prueba',
    });
  });

  it('un motivo inválido deja pasar el texto de la base', async () => {
    const { cloud } = rpcCloud({
      error: { code: '22023', message: 'Escribe el motivo, de 3 a 300 letras' },
    });
    expect(await api.setReviewHidden(cloud, REVIEW_ID, true, 'x')).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Escribe el motivo, de 3 a 300 letras',
    });
  });
});
