// @vitest-environment jsdom
// La cola Por aprobar. Qué entra, en qué orden y con qué estado, los filtros, aprobar desde el renglón y desde el detalle, lo
// que se queda esperando su precio y las solicitudes de eliminar. Los montos y nombres de aquí son valores de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApprovalApi } from '@/data/admin/approval/types';
import type { AdminProduct, AdminSubject } from '@/data/admin/courses/courseAdminApi';
import type { CourseDeletionApi, DeletionRequest } from '@/data/courses/deletion/types';
import { courseOriginOf, courseOriginSearch } from '@/features/instructor/courseOrigin';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { fail, ok } from '../courseAdminFakeApi';
import { buildSheet } from '../prices/pricesModel';
import { ApprovalQueue } from './ApprovalQueue';
import { buildQueue, filterQueue } from './approvalQueueModel';
import { queuePlaceOf } from './queueAddress';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const copy = panelsLaneText.courseAdmin.approvals;
const prices = panelsLaneText.courseAdmin.prices;
const AT = '2027-03-10T12:00:00.000Z';

const product: AdminProduct = {
  productId: 'p-l1',
  kind: 'lesson',
  plan: null,
  targetId: 'l1',
  title: 'Hombro',
  contextTitle: 'Anatomía',
  accessMonths: 6,
  visible: true,
  createdAt: AT,
  prices: [{ id: 'pr', amountMxn: 1.5, billing: 'one_time', validFrom: AT, stripePriceId: null }],
};
const sheet = buildSheet(
  { id: 's1', title: 'Anatomía', status: 'published' },
  [{ id: 'b1', title: 'Miembro superior', status: 'pending' }],
  new Map([
    [
      'b1',
      [
        { id: 'l1', title: 'Hombro', status: 'pending' },
        { id: 'l2', title: 'Codo', status: 'pending' },
        { id: 'l3', title: 'Muñeca', status: 'pending', isFreeSample: true },
        { id: 'l4', title: 'Mano', status: 'published' },
        { id: 'l5', title: 'Borrador', status: 'draft' },
      ],
    ],
  ]),
  [product],
);
const subject: AdminSubject = {
  id: 's1',
  title: 'Anatomía',
  status: 'published',
  instructorId: 'i1',
  instructorAlias: 'Dra. Pérez',
};
const request: DeletionRequest = {
  id: 'r1',
  subjectId: 's2',
  title: 'Fisiología',
  requestedBy: 'Dr. Ruiz',
  reason: 'Ya no se da',
  createdAt: AT,
  activeStudents: 1,
  allCoursesStudents: 0,
  purchases: 1,
  openOrders: 0,
};
const items = buildQueue([sheet], [subject], [request]);

function show(
  width: 'wide' | 'narrow' = 'wide',
  approve: ApprovalApi['approve'] = () => Promise.resolve(ok({ approved: 1, missingPrice: [] })),
  withDeletions = true,
  at = '/admin/cursos?tab=aprobar',
) {
  stubViewport(width);
  const spies = {
    approve: vi.fn(approve),
    reject: vi.fn<CourseDeletionApi['reject']>(() => Promise.resolve({ ok: true, value: true })),
    onNote: vi.fn(),
    onApproved: vi.fn(),
    onDeletionDone: vi.fn(),
    onPrice: vi.fn(),
  };
  // Al aprobar, la lista se vuelve a leer y llega sin lo aprobado
  function Queue() {
    const [left, setLeft] = useState(
      withDeletions ? items : items.filter((item) => item.type === 'content'),
    );
    return (
      <ApprovalQueue
        items={left}
        approval={{ approve: spies.approve } as unknown as ApprovalApi}
        deletion={{ reject: spies.reject } as unknown as CourseDeletionApi}
        withDeletions={withDeletions}
        onNote={spies.onNote}
        onApproved={() => {
          spies.onApproved();
          const [kind, id] = spies.approve.mock.lastCall ?? [];
          setTimeout(() => {
            setLeft((before) =>
              before.filter((item) => item.key !== `${String(kind)}:${String(id)}`),
            );
          }, 50);
        }}
        onDeletionDone={spies.onDeletionDone}
        onPrice={spies.onPrice}
      />
    );
  }
  render(
    <MemoryRouter initialEntries={[at]}>
      <Queue />
      <Where />
    </MemoryRouter>,
  );
  return { ...spies, user: userEvent.setup() };
}
/** La búsqueda de la dirección, ya sin codificar, y lo que lleva un enlace al abrirse */
function Where() {
  const location = useLocation();
  const state: unknown = location.state;
  return (
    <>
      <output data-testid="donde">{decodeURIComponent(location.search)}</output>
      <output data-testid="estado">{JSON.stringify(state)}</output>
    </>
  );
}
const button = (name: string) => screen.getByRole('button', { name });
/** La confirmación que sale antes de publicar */
const confirmation = () => within(screen.getByRole('alertdialog'));
type User = ReturnType<typeof userEvent.setup>;
const confirmIt = (user: User) =>
  user.click(confirmation().getByRole('button', { name: copy.confirm.yes }));

describe('buildQueue', () => {
  it('solo entra lo que espera, con su lugar, su instructor y lo que le falta', () => {
    expect(
      items.map((item) => [item.title, item.type === 'content' ? item.state : 'deletion']),
    ).toEqual([
      ['Fisiología', 'deletion'],
      ['Miembro superior', 'waiting'],
      ['Hombro', 'ready'],
      ['Codo', 'noPrice'],
      ['Muñeca', 'sample'],
    ]);
    expect(items[1]).toMatchObject({ instructor: 'Dra. Pérez', course: 'Anatomía', inside: 3 });
    expect(items[2]).toMatchObject({ unit: 'Miembro superior', inside: 0 });
  });

  it('filtra por tipo y busca sin acentos en la clase, el curso y el instructor', () => {
    const names = (...args: [Parameters<typeof filterQueue>[1], string]) =>
      filterQueue(items, ...args).map((item) => item.title);
    expect(names('deletions', '')).toEqual(['Fisiología']);
    expect(names('content', 'muneca')).toEqual(['Muñeca']);
    expect(names('all', 'ruiz')).toEqual(['Fisiología']);
    expect(names('content', 'ANATOMIA')).toHaveLength(4);
  });
});

describe('ApprovalQueue', () => {
  it('antes de publicar confirma con la unidad, el curso y el precio, y Cancelar no hace nada', async () => {
    const { user, approve } = show();
    // Lo que pasa al aprobar se lee antes que la lista
    const queue = screen.getByRole('region', { name: copy.caption });
    const table = within(queue).getByRole('table');
    expect(
      within(queue).getByText(copy.note).compareDocumentPosition(table) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(button(copy.approveFor('Hombro')));
    expect(approve).not.toHaveBeenCalled();
    const asked = screen.getByRole('alertdialog', { name: copy.confirm.title('Hombro') });
    expect(asked).toHaveAccessibleDescription(copy.confirm.body.lesson);
    for (const fact of ['Anatomía', 'Miembro superior', '$1.50'])
      expect(within(asked).getByText(fact)).toBeVisible();
    await user.click(within(asked).getByRole('button', { name: copy.confirm.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(approve).not.toHaveBeenCalled();
    expect(button(copy.approveFor('Hombro'))).toHaveFocus();
  });

  it('aprueba desde el renglón, y una sin precio lleva a ponérselo', async () => {
    const { user, approve, onNote, onApproved, onPrice } = show();
    await user.click(button(copy.approveFor('Hombro')));
    await confirmIt(user);
    expect(approve).toHaveBeenCalledWith('lesson', 'l1');
    expect(onApproved).toHaveBeenCalledTimes(1);
    expect(onNote).toHaveBeenLastCalledWith({ kind: 'ok', text: prices.approved('Hombro', 1) });
    // El renglón se quita con su botón, así que el foco se queda en la cola
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: copy.approveFor('Hombro') })).toBeNull();
    });
    // React mueve el foco un instante después de quitar el renglón
    await waitFor(() => {
      expect(screen.getByRole('region', { name: copy.caption })).toHaveFocus();
    });
    await user.click(button(copy.goToPriceFor('Codo')));
    expect(onPrice).toHaveBeenCalledWith(expect.objectContaining({ key: 'lesson:l2' }));
  });

  it('una unidad aprueba lo que tiene y dice qué se quedó esperando su precio', async () => {
    const { user, approve, onNote } = show('wide', () =>
      Promise.resolve(ok({ approved: 2, missingPrice: [{ lessonId: 'l2', title: 'Codo' }] })),
    );
    await user.click(button('Miembro superior Unidad de Anatomía'));
    const detail = within(screen.getByRole('region', { name: 'Miembro superior' }));
    expect(detail.getByText(copy.pendingInside(3))).toBeInTheDocument();
    await user.click(detail.getByRole('button', { name: prices.approve }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(copy.confirm.body.block);
    await confirmIt(user);
    expect(approve).toHaveBeenCalledWith('block', 'b1');
    const [note] = onNote.mock.lastCall as [{ kind: string; text: string }];
    expect(note.kind).toBe('error');
    expect(note.text).toContain(prices.approveMissing(['Codo']));
  });

  it('si la base no la aprueba dice por qué y no vuelve a leer', async () => {
    const { user, onNote, onApproved } = show('wide', () =>
      Promise.resolve(fail('invalid', 'Sube un video o un archivo')),
    );
    await user.click(button(copy.approveFor('Hombro')));
    await confirmIt(user);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onNote).toHaveBeenLastCalledWith({ kind: 'error', text: 'Sube un video o un archivo' });
    expect(onApproved).not.toHaveBeenCalled();
  });

  it('una solicitud de eliminar se revisa y se rechaza con su nota', async () => {
    const { user, reject, onDeletionDone } = show();
    const { admin } = courseDeletionText;
    await user.click(button(copy.reviewFor('Fisiología')));
    expect(screen.getByText(admin.reason('Ya no se da'))).toBeInTheDocument();
    await user.click(button(admin.rejectFor('Fisiología')));
    await user.type(screen.getByRole('textbox', { name: admin.rejectNote }), 'Sigue abierto');
    await user.click(button(admin.rejectConfirm));
    expect(reject).toHaveBeenCalledWith('r1', 'Sigue abierto');
    expect(onDeletionDone).toHaveBeenCalledWith(admin.rejected('Fisiología'));
  });

  it('en el teléfono el detalle sale en un cajón, con el enlace a su contenido', async () => {
    const { user } = show('narrow');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(button('Hombro Clase de Anatomía'));
    const drawer = within(screen.getByRole('dialog', { name: 'Hombro' }));
    expect(drawer.getByText('$1.50')).toBeInTheDocument();
    expect(drawer.getByRole('link', { name: copy.openContent })).toHaveAttribute(
      'href',
      panelsLaneText.instructor.lessonPath('s1', 'l1'),
    );
    await user.click(drawer.getByRole('button', { name: copy.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('si falla al aprobar desde el cajón, el error sale ahí mismo y se puede repetir', async () => {
    const replies = [fail('invalid', 'Sube un video o un archivo')];
    const { user, onNote, onApproved } = show('narrow', () =>
      Promise.resolve(replies.pop() ?? ok({ approved: 1, missingPrice: [] })),
    );
    await user.click(button('Hombro Clase de Anatomía'));
    const drawer = within(screen.getByRole('dialog', { name: 'Hombro' }));
    await user.click(drawer.getByRole('button', { name: prices.approve }));
    await confirmIt(user);
    expect(await drawer.findByRole('alert')).toHaveTextContent('Sube un video o un archivo');
    // El aviso de la página queda detrás del velo
    expect(onNote).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));
    expect(onApproved).not.toHaveBeenCalled();
    await user.click(drawer.getByRole('button', { name: prices.approve }));
    await confirmIt(user);
    expect(onApproved).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('el filtro y el renglón elegido van en la dirección, y desde ella se abren', async () => {
    const first = show('wide', undefined, true, '/admin/cursos?otra=1&tab=aprobar');
    await first.user.click(
      within(screen.getByRole('group', { name: copy.filtersLabel })).getByRole('button', {
        name: new RegExp(`^${copy.filters.deletions}`),
      }),
    );
    await first.user.click(button(copy.reviewFor('Fisiología')));
    const at = screen.getByTestId('donde').textContent;
    expect(at).toMatch(/^\?otra=1&tab=aprobar&filtro=eliminaciones&renglon=.+/);
    cleanup();
    show('wide', undefined, true, `/admin/cursos${at}`);
    expect(screen.getByText(courseDeletionText.admin.reason('Ya no se da'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.approveFor('Hombro') })).toBeNull();
  });

  it('Ver contenido se lleva el renglón, para que Volver regrese a él', async () => {
    const { user } = show('wide', undefined, true, '/admin/cursos?tab=aprobar&filtro=contenido');
    await user.click(button('Codo Clase de Anatomía'));
    await user.click(screen.getByRole('link', { name: copy.openContent }));
    const state: unknown = JSON.parse(screen.getByTestId('estado').textContent);
    const search = courseOriginSearch(state);
    const back = queuePlaceOf(new URLSearchParams(search));
    expect(courseOriginOf(state)).toBe('admin');
    expect(back?.filter).toBe('content');
    expect(items.find((item) => item.key === back?.item)?.title).toBe('Codo');
  });

  it('un producto sin meses dice que están sin definir', async () => {
    stubViewport('wide');
    const open = { ...product, accessMonths: null } as unknown as AdminProduct;
    const only = buildSheet(
      { id: 's1', title: 'Anatomía', status: 'published' },
      [{ id: 'b1', title: 'Miembro superior', status: 'published' }],
      new Map([['b1', [{ id: 'l1', title: 'Hombro', status: 'pending' }]]]),
      [open],
    );
    render(
      <MemoryRouter>
        <ApprovalQueue
          items={buildQueue([only], [subject], [])}
          approval={{} as ApprovalApi}
          deletion={{} as CourseDeletionApi}
          withDeletions={false}
          onNote={vi.fn()}
          onApproved={vi.fn()}
          onDeletionDone={vi.fn()}
          onPrice={vi.fn()}
        />
      </MemoryRouter>,
    );
    await userEvent.setup().click(button('Hombro Clase de Anatomía'));
    expect(screen.getByText(copy.noMonths)).toBeInTheDocument();
  });

  it('con eliminar cursos apagado no sale su filtro, y lo que no coincide se dice', async () => {
    const { user } = show('wide', undefined, false);
    expect(screen.queryByRole('group', { name: copy.filtersLabel })).toBeNull();
    await user.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'nada así');
    expect(screen.getByText(copy.noMatch)).toBeInTheDocument();
  });
});
