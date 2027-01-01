// @vitest-environment jsdom
// Eliminar un curso en las pantallas de verdad. Cursos y precios, la lista y la página del instructor. Bandera apagada,
// confirmaciones, permisos por rol y errores, sobre la nube simulada
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { ApprovalApi } from '@/data/admin/approval/types';
import { createFakeDeletionCloud, type FakeCourse } from '@/data/courses/deletion/fakeCloud';
import { apiAs } from '@/data/courses/deletion/testing';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { fakeApi as fakeInstructorApi } from '@/data/instructor/fakeApi';
import { fakeApi, ok } from '@/features/admin/courseAdminFakeApi';
import { CoursesSection } from '@/features/admin/courses/CoursesSection';
import { AdminPlace } from '@/features/admin/placeFixture';
import { CoursesListPanel } from '@/features/instructor/CoursesListPanel';
import { SubjectEditorScreen } from '@/features/instructor/SubjectEditorScreen';
import { boardsText } from '@/i18n/lanes/boards';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
  usePreferences.setState({ role: 'instructor' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const { admin, instructor, reasonLabel, hints, failed } = courseDeletionText;
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const COUNTS = { activeStudents: 4, allCoursesStudents: 2, purchases: 7, openOrders: 1 };
const LIST = panelsLaneText.instructor.subjects;

function world() {
  const courses: FakeCourse[] = [
    { id: S1, title: 'Anatomía', status: 'published', owner: 'dra' },
    { id: S2, title: 'Fisiología', status: 'published', owner: 'otro' },
  ];
  const fake = createFakeDeletionCloud({
    courses: () => courses,
    counts: () => COUNTS,
  });
  return {
    courses,
    fake,
    asAdmin: apiAs(fake, { user: 'admin', role: 'admin' }),
    asOwner: apiAs(fake, { user: 'dra', role: 'instructor' }),
  };
}
type World = ReturnType<typeof world>;
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => within(screen.getByRole('alertdialog'));
const prices = panelsLaneText.courseAdmin.prices;
const queue = panelsLaneText.courseAdmin.approvals;
type User = ReturnType<typeof userEvent.setup>;
/** Solicitar eliminación está en el menú de tres puntos del curso */
const askDeletion = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: LIST.menuFor('Anatomía') }));
  await user.click(await screen.findByRole('menuitem', { name: instructor.button }));
  await screen.findByRole('alertdialog');
};
const tabs = boardsText.admin.tabs;
/** La pestaña Por aprobar, donde se resuelven las solicitudes */
const openQueue = async (user: User) => {
  await user.click(await screen.findByRole('tab', { name: new RegExp(`^${tabs.approvals}`) }));
};
const courseMenu = async (user: User, course: string) => {
  await user.click(await screen.findByRole('button', { name: prices.courseMenu(course) }));
};

function showAdmin({ courses, asAdmin }: World, enabled = true, api: CourseDeletionApi = asAdmin) {
  const listSubjects = () =>
    Promise.resolve(
      ok(
        courses.map(({ id, title, status }) => ({
          id,
          title,
          status,
          instructorId: null,
          instructorAlias: null,
        })),
      ),
    );
  render(
    <MemoryRouter>
      <AdminPlace id={panelsNav.adminPanels.courses}>
        <CoursesSection
          api={fakeApi({ listSubjects })}
          approval={{ readDraft: () => Promise.resolve(ok(null)) } as unknown as ApprovalApi}
          deletion={api}
          deletionEnabled={enabled}
        />
      </AdminPlace>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

function showCourse(api: CourseDeletionApi, status = 'published', enabled = true) {
  const tree = { id: S1, title: 'Anatomía', description: '', status, blocks: [] };
  render(
    <MemoryRouter initialEntries={[panelsLaneText.instructor.subjectPath(S1)]}>
      <Routes>
        <Route
          path={panelsLaneText.instructor.subjectPath(':subjectId')}
          element={
            <SubjectEditorScreen
              api={fakeInstructorApi({ getSubject: () => Promise.resolve(ok(tree)) })}
              deletion={api}
              deletionEnabled={enabled}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

function showList(api: CourseDeletionApi, enabled = true) {
  const course = {
    id: S1,
    slug: 'anatomia',
    title: 'Anatomía',
    description: '',
    status: 'published',
    blockCount: 1,
    lessonCount: 2,
  };
  render(
    <MemoryRouter initialEntries={[panelsNav.paths.instructor]}>
      <CoursesListPanel
        api={fakeInstructorApi({ listSubjects: () => Promise.resolve(ok([course])) })}
        deletion={api}
        deletionEnabled={enabled}
      />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe('el administrador', () => {
  it('con la bandera apagada no sale nada y no se pide nada', async () => {
    const w = world();
    showAdmin(w, false);
    await screen.findByRole('heading', { name: 'Anatomía', level: 2 });
    expect(screen.queryByRole('button', { name: prices.courseMenu('Anatomía') })).toBeNull();
    expect(screen.queryByText(admin.removedTitle)).toBeNull();
    expect(w.fake.calls).toEqual([]);
  });

  it('elimina solo con el motivo y el nombre escrito, y dice a cuántos alumnos toca', async () => {
    const w = world();
    const user = showAdmin(w);
    await courseMenu(user, 'Anatomía');
    await user.click(screen.getByRole('menuitem', { name: admin.button }));
    // El menú no le quita el foco a la confirmación
    expect(await screen.findByRole('alertdialog')).toHaveFocus();
    expect(await dialog().findByText(courseDeletionText.counts(COUNTS))).toBeInTheDocument();
    expect(dialog().getByText(admin.openWarning)).toBeInTheDocument();
    const confirm = dialog().getByRole('button', { name: admin.confirm });
    await user.type(dialog().getByRole('textbox', { name: reasonLabel }), 'Ya no se da');
    const name = dialog().getByRole('textbox', { name: admin.typeName('Anatomía') });
    await user.type(name, 'Anatomia');
    expect(confirm).toBeDisabled();
    await user.clear(name);
    await user.type(name, 'Anatomía');
    await user.click(confirm);
    expect(await screen.findByText(admin.done('Anatomía'))).toBeInTheDocument();
    // Sale de la lista, se abre el que queda y aparece en eliminados
    expect(await screen.findByRole('heading', { name: 'Fisiología', level: 2 })).toBeVisible();
    await user.click(await screen.findByRole('button', { name: prices.removedOpen(1) }));
    const removed = within(await screen.findByRole('list', { name: admin.removedTitle }));
    expect(removed.getByText(admin.reason('Ya no se da'))).toBeInTheDocument();
    expect(w.courses[0]?.status).toBe('hidden');
  });

  it('una solicitud se avisa en el catálogo, y su enlace abre la cola en Eliminaciones', async () => {
    const w = world();
    await w.asOwner.request(S1, 'Se junta con otro');
    const user = showAdmin(w);
    expect(await screen.findByText(prices.deletionsWaiting(1))).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: prices.deletionsReview(1) }));
    expect(await screen.findByText(admin.reason('Se junta con otro'))).toBeInTheDocument();
    expect(button(`${queue.filters.deletions} 1`)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(prices.deletionsWaiting(1))).not.toBeVisible();
  });

  it('autoriza una solicitud, y la restaura', async () => {
    const w = world();
    await w.asOwner.request(S1, 'Se junta con otro');
    const user = showAdmin(w);
    await openQueue(user);
    expect(await screen.findByText(admin.reason('Se junta con otro'))).toBeInTheDocument();
    await user.click(button(admin.approveFor('Anatomía')));
    await user.click(button(admin.approveConfirm));
    expect(await screen.findByText(admin.approved('Anatomía'))).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: tabs.prices }));
    await user.click(await screen.findByRole('button', { name: prices.removedOpen(1) }));
    await user.click(await screen.findByRole('button', { name: admin.restoreFor('Anatomía') }));
    expect(screen.getByText(admin.restoreBody.published)).toBeInTheDocument();
    await user.click(button(admin.restoreConfirm));
    expect(await screen.findByText(admin.restored('Anatomía'))).toBeInTheDocument();
    expect(w.courses[0]?.status).toBe('published');
  });

  it('si quien la envió ya no da el curso, dice que se cerró sola y no lo elimina', async () => {
    const w = world();
    await w.asOwner.request(S1, 'Se junta con otro');
    const [course] = w.courses;
    if (course) course.owner = 'otro';
    const user = showAdmin(w);
    await openQueue(user);
    await user.click(await screen.findByRole('button', { name: admin.approveFor('Anatomía') }));
    await user.click(button(admin.approveConfirm));
    expect(await screen.findByText(admin.stale('Anatomía'))).toBeInTheDocument();
    expect(await screen.findByText(queue.empty)).toBeInTheDocument();
    expect(course?.status).toBe('published');
  });

  it('nunca dice 0 alumnos si alguien tiene todos los cursos', () => {
    const none = { activeStudents: 0, allCoursesStudents: 0, purchases: 0, openOrders: 0 };
    expect(courseDeletionText.counts(none)).toMatch(/^0 alumnos con acceso vigente,/);
    const all = courseDeletionText.counts({ ...none, allCoursesStudents: 3 });
    expect(all).toMatch(/^3 alumnos con acceso a todos los cursos,/);
    expect(courseDeletionText.counts(COUNTS)).toContain('2 más con acceso a todos los cursos');
  });

  it('rechaza solo con una nota', async () => {
    const w = world();
    await w.asOwner.request(S1, 'Se junta con otro');
    const user = showAdmin(w);
    await openQueue(user);
    await user.click(await screen.findByRole('button', { name: admin.rejectFor('Anatomía') }));
    expect(button(admin.rejectConfirm)).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: admin.rejectNote }), 'Hay alumnos nuevos');
    await user.click(button(admin.rejectConfirm));
    expect(await screen.findByText(admin.rejected('Anatomía'))).toBeInTheDocument();
    expect(await screen.findByText(queue.empty)).toBeInTheDocument();
    expect(w.courses[0]?.status).toBe('published');
  });

  it('una falla se dice junto a los botones y no cierra la confirmación', async () => {
    const w = world();
    await w.asOwner.request(S1, 'Se junta con otro');
    const user = showAdmin(w, true, {
      ...w.asAdmin,
      approve: () => Promise.resolve({ ok: false, reason: 'invalid', hint: 'not_pending' }),
    });
    await openQueue(user);
    await user.click(await screen.findByRole('button', { name: admin.approveFor('Anatomía') }));
    await user.click(button(admin.approveConfirm));
    expect(await dialog().findByRole('alert')).toHaveTextContent(hints.not_pending ?? '');
  });

  it('si la lista falla lo dice con su botón, y los precios siguen. Sin la función no sale nada', async () => {
    const w = world();
    let reason: 'network' | null = 'network';
    const user = showAdmin(w, true, {
      ...w.asAdmin,
      list: () => (reason ? Promise.resolve({ ok: false, reason }) : w.asAdmin.list()),
    });
    expect((await screen.findAllByText(failed.network)).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Anatomía', level: 2 })).toBeVisible();
    reason = null;
    const [retry] = screen.getAllByRole('button', { name: courseDeletionText.retry });
    if (retry) await user.click(retry);
    await waitFor(() => {
      expect(screen.queryByText(failed.network)).toBeNull();
    });
    await openQueue(user);
    expect(await screen.findByText(queue.empty)).toBeInTheDocument();
    cleanup();
    showAdmin(w, true, {
      ...w.asAdmin,
      list: () => Promise.resolve({ ok: false, reason: 'unavailable' }),
    });
    await screen.findByRole('heading', { name: 'Anatomía', level: 2 });
    expect(screen.queryByRole('button', { name: prices.courseMenu('Anatomía') })).toBeNull();
  });

  it('con todos los cursos eliminados todavía se puede restaurar', async () => {
    const w = world();
    await w.asAdmin.remove(S1, 'Motivo');
    await w.asAdmin.remove(S2, 'Motivo');
    const user = showAdmin(w);
    expect(await screen.findByText(prices.coursesEmpty)).toBeVisible();
    await user.click(button(prices.removedOpen(2)));
    expect(
      await screen.findByRole('button', { name: admin.restoreFor('Fisiología') }),
    ).toBeVisible();
  });
});

describe('el instructor', () => {
  it('solicita con motivo, ve que está en espera y cancela', async () => {
    const w = world();
    const user = showCourse(w.asOwner);
    await askDeletion(user);
    const send = button(instructor.confirm);
    // Sin motivo no se manda, y dice qué falta
    await user.click(send);
    expect(await dialog().findByRole('alert')).toHaveTextContent(hints.reason_required ?? '');
    await user.type(screen.getByRole('textbox', { name: reasonLabel }), 'Se junta con otro');
    await user.click(send);
    expect(await screen.findByText(instructor.sent)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: instructor.pendingTitle })).toBeVisible();
    expect(screen.queryByRole('button', { name: instructor.button })).toBeNull();
    expect(w.courses[0]?.status).toBe('published');
    await user.click(button(instructor.withdraw));
    expect(await screen.findByText(instructor.withdrawn)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: LIST.menuFor('Anatomía') }));
    expect(await screen.findByRole('menuitem', { name: instructor.button })).toBeVisible();
  });

  it('un rechazo del servidor se dice en la confirmación', async () => {
    const w = world();
    const user = showCourse({
      ...w.asOwner,
      request: () => Promise.resolve({ ok: false, reason: 'invalid', hint: 'already_requested' }),
    });
    await askDeletion(user);
    await user.type(screen.getByRole('textbox', { name: reasonLabel }), 'Motivo');
    await user.click(button(instructor.confirm));
    expect(await dialog().findByRole('alert')).toHaveTextContent(hints.already_requested ?? '');
  });

  it('eliminado lo explica y ya no ofrece cambiar su estado', async () => {
    const w = world();
    await w.asAdmin.remove(S1, 'Motivo');
    showCourse(w.asOwner, 'hidden');
    expect(await screen.findByText(instructor.removedBody)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Publicar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: instructor.button })).toBeNull();
  });

  it('no sale en un borrador, ni con la bandera apagada, ni al administrador', async () => {
    const w = world();
    showCourse(w.asOwner, 'draft');
    await waitFor(() => {
      expect(w.fake.calls).toHaveLength(1);
    });
    await screen.findByRole('heading', { name: 'Anatomía', level: 1 });
    expect(screen.queryByRole('button', { name: instructor.button })).toBeNull();
    cleanup();
    showCourse(w.asOwner, 'published', false);
    await screen.findByRole('heading', { name: 'Anatomía', level: 1 });
    expect(screen.queryByRole('button', { name: instructor.button })).toBeNull();
    cleanup();
    usePreferences.setState({ role: 'admin' });
    showCourse(w.asAdmin);
    await screen.findByRole('heading', { name: 'Anatomía', level: 1 });
    expect(screen.queryByRole('button', { name: instructor.button })).toBeNull();
    expect(w.fake.calls).toHaveLength(1);
  });

  it('en su lista ve el aviso con el motivo, la marca, y lo quita con Entendido', async () => {
    const w = world();
    await w.asAdmin.remove(S1, 'Ya no se da');
    const user = showList(w.asOwner);
    expect(await screen.findByText(instructor.notice.removed('Anatomía'))).toBeVisible();
    expect(screen.getByText(instructor.noticeNote('Ya no se da'))).toBeVisible();
    expect(screen.getByText(instructor.badgeRemoved)).toBeVisible();
    await user.click(button(instructor.dismissFor('Anatomía')));
    await waitFor(() => {
      expect(screen.queryByText(instructor.notice.removed('Anatomía'))).toBeNull();
    });
    expect(screen.getByText(instructor.badgeRemoved)).toBeVisible();
  });

  it('en su lista, con la bandera apagada no se pide nada', async () => {
    const w = world();
    showList(w.asOwner, false);
    expect(await screen.findByRole('list', { name: LIST.listLabel })).toBeVisible();
    expect(w.fake.calls).toEqual([]);
  });
});
