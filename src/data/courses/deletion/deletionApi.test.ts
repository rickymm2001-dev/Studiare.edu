// Eliminar un curso, la capa de datos sobre la nube simulada. Permisos por rol, doble solicitud, restaurar y los errores
import { describe, expect, it, vi } from 'vitest';
import { createCourseDeletionApi, loadMyRemovedCourses, type DeletionCloud } from './deletionApi';
import { createFakeDeletionCloud, type FakeCourse } from './fakeCloud';
import { apiAs, cloudAs } from './testing';

const S1 = '11111111-1111-4111-8111-111111111111';
const ADMIN = { user: 'admin', role: 'admin' } as const;
const OWNER = { user: 'dra', role: 'instructor' } as const;
const OTHER = { user: 'otro', role: 'instructor' } as const;
const STUDENT = { user: 'alumna', role: 'student' } as const;

function world() {
  const course: FakeCourse = { id: S1, title: 'Anatomía', status: 'published', owner: 'dra' };
  const fake = createFakeDeletionCloud({
    courses: () => [course],
    counts: () => ({ activeStudents: 4, allCoursesStudents: 2, purchases: 7, openOrders: 1 }),
    canStudy: (user) => user === 'alumna',
  });
  return { course, fake, admin: apiAs(fake, ADMIN), owner: apiAs(fake, OWNER) };
}
const replying = (reply: unknown) =>
  ({ rpc: () => Promise.resolve(reply) }) as unknown as DeletionCloud;
const failing = (code?: string, hint?: string) =>
  createCourseDeletionApi(() =>
    Promise.resolve(replying({ data: null, error: { code, hint: hint ?? null, message: 'x' } })),
  );

describe('eliminar un curso', () => {
  it('el instructor lo pide, el admin lo ve con sus conteos, lo autoriza y se le avisa', async () => {
    const { course, admin, owner } = world();
    expect((await owner.request(S1, '  Se junta con otro  ')).ok).toBe(true);
    expect(course.status).toBe('published');
    const list = await admin.list();
    if (!list.ok) throw new Error('sin lista');
    const [request] = list.value.pending;
    expect(request).toMatchObject({
      title: 'Anatomía',
      requestedBy: 'dra',
      reason: 'Se junta con otro',
      activeStudents: 4,
      allCoursesStudents: 2,
      purchases: 7,
      openOrders: 1,
    });
    expect(await admin.approve(request?.id ?? '', '')).toEqual({ ok: true, value: 'approved' });
    expect(course.status).toBe('hidden');
    const mine = await owner.mine();
    expect(mine).toMatchObject({
      ok: true,
      value: { pending: [], removed: [{ subjectId: S1 }], notices: [{ outcome: 'approved' }] },
    });
    if (!mine.ok) return;
    await owner.dismissNotice(mine.value.notices[0]?.id ?? 0);
    expect(await owner.mine()).toMatchObject({ value: { notices: [] } });
  });

  it('no deja pedirlo dos veces, y cancelar permite pedirlo otra vez', async () => {
    const { owner } = world();
    const first = await owner.request(S1, 'Motivo');
    expect(await owner.request(S1, 'Motivo')).toEqual({
      ok: false,
      reason: 'invalid',
      hint: 'already_requested',
    });
    if (first.ok) await owner.cancel(first.value);
    expect((await owner.request(S1, 'Motivo')).ok).toBe(true);
  });

  it('ni un instructor ajeno ni un alumno pueden, y el instructor no elimina directo', async () => {
    const { fake, owner, course } = world();
    expect(await apiAs(fake, OTHER).request(S1, 'Motivo')).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(await apiAs(fake, STUDENT).request(S1, 'Motivo')).toMatchObject({ reason: 'denied' });
    expect(await owner.remove(S1, 'Motivo')).toMatchObject({ reason: 'denied' });
    expect(await owner.list()).toMatchObject({ reason: 'denied' });
    expect(course.status).toBe('published');
  });

  it('el admin lo elimina directo con motivo, solo avisa, y restaurar lo regresa como estaba', async () => {
    const { fake, course, admin, owner } = world();
    expect(await admin.remove(S1, '  ')).toMatchObject({ hint: 'reason_required' });
    expect((await admin.remove(S1, 'Ya no se da')).ok).toBe(true);
    expect(await admin.impact(S1)).toMatchObject({ value: { removed: true, activeStudents: 4 } });
    expect(await owner.mine()).toMatchObject({
      value: { notices: [{ outcome: 'removed', note: 'Ya no se da' }] },
    });
    expect([...(await loadMyRemovedCourses(cloudAs(fake, STUDENT)))]).toEqual([S1]);
    expect((await admin.restore(S1)).ok).toBe(true);
    expect(course.status).toBe('published');
    expect(await admin.restore(S1)).toMatchObject({ hint: 'not_removed' });
    expect((await loadMyRemovedCourses(cloudAs(fake, STUDENT))).size).toBe(0);
  });

  it('rechazar pide una nota y no cambia el curso', async () => {
    const { course, admin, owner } = world();
    const sent = await owner.request(S1, 'Motivo');
    const id = sent.ok ? sent.value : '';
    expect(await admin.reject(id, '')).toMatchObject({ hint: 'reason_required' });
    expect((await admin.reject(id, 'Tiene alumnos nuevos')).ok).toBe(true);
    expect(course.status).toBe('published');
    expect(await admin.approve(id, '')).toMatchObject({ hint: 'not_pending' });
    expect(await owner.mine()).toMatchObject({
      value: { removed: [], notices: [{ outcome: 'rejected', note: 'Tiene alumnos nuevos' }] },
    });
  });
});

describe('si el curso cambió de instructor', () => {
  it('autorizar no lo elimina, cierra la solicitud y le avisa a quien la envió', async () => {
    const { fake, course, admin, owner } = world();
    const sent = await owner.request(S1, 'Motivo');
    course.owner = 'otro';
    expect(await admin.approve(sent.ok ? sent.value : '', '')).toEqual({
      ok: true,
      value: 'stale',
    });
    expect(course.status).toBe('published');
    expect(await admin.list()).toMatchObject({ value: { pending: [], removed: [] } });
    expect(await owner.mine()).toMatchObject({
      value: { pending: [], notices: [{ outcome: 'rejected' }] },
    });
    expect(await apiAs(fake, OTHER).mine()).toMatchObject({ value: { notices: [] } });
  });

  it('eliminar directo le avisa a quien lo da hoy y no queda a petición del anterior', async () => {
    const { fake, course, admin, owner } = world();
    await owner.request(S1, 'Motivo');
    course.owner = 'otro';
    expect((await admin.remove(S1, 'Ya no se da')).ok).toBe(true);
    expect(await admin.list()).toMatchObject({ value: { removed: [{ requested: false }] } });
    expect(await apiAs(fake, OTHER).mine()).toMatchObject({
      value: { notices: [{ outcome: 'removed' }] },
    });
    expect(await owner.mine()).toMatchObject({ value: { notices: [{ outcome: 'rejected' }] } });
  });
});

describe('las fallas', () => {
  it('traduce cada error de la base', async () => {
    expect(await failing('PGRST202').list()).toEqual({ ok: false, reason: 'unavailable' });
    expect(await failing('42501').list()).toEqual({ ok: false, reason: 'denied' });
    expect(await failing('42501', 'not_found').list()).toEqual({ ok: false, reason: 'not_found' });
    expect(await failing('28000').list()).toEqual({ ok: false, reason: 'no_session' });
    expect(await failing('XX000').list()).toEqual({ ok: false, reason: 'unknown' });
    expect(await failing().list()).toEqual({ ok: false, reason: 'network' });
  });

  it('sin nube no hay función, una respuesta con otra forma no pasa y nada lanza', async () => {
    const none = createCourseDeletionApi(() => Promise.resolve(null));
    expect(await none.mine()).toEqual({ ok: false, reason: 'unavailable' });
    const odd = createCourseDeletionApi(() =>
      Promise.resolve(replying({ data: { pending: 'no' }, error: null })),
    );
    expect(await odd.list()).toEqual({ ok: false, reason: 'unknown' });
    const broken = createCourseDeletionApi(vi.fn(() => Promise.reject(new Error('red'))));
    expect(await broken.list()).toEqual({ ok: false, reason: 'network' });
    expect((await loadMyRemovedCourses(replying({ data: ['x'], error: null }))).size).toBe(0);
  });
});
