// @vitest-environment jsdom
// Cursos (lámina 3), un apartado de Administración, en sus pestañas Precios y Por aprobar. Elegir un curso, aprobarlo, quién lo da, un precio y unos meses
// para todas sus clases, la tabla con cada renglón, guardar con una confirmación, el borrador que solo ve el admin, las
// clases de muestra y el buscador. Los montos de estas pruebas son valores de prueba
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApprovalApi } from '@/data/admin/approval/types';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { fail, fakeApi, ok } from './courseAdminFakeApi';
import { CoursesSection } from './courses/CoursesSection';
import { targetState } from './panelTarget';
import { AdminPlace } from './placeFixture';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AT = '2027-03-10T12:00:00.000Z';
const admin = panelsLaneText.courseAdmin;
const copy = admin.prices;
const owners = admin.instructors;
const INSTRUCTOR = {
  userId: '11111111-1111-4111-8111-111111111111',
  alias: 'Dra. Pérez',
  email: 'perez@ejemplo.mx',
  subjectCount: 1,
};

function fakeApproval() {
  return {
    approve: vi.fn<ApprovalApi['approve']>(() =>
      Promise.resolve(ok({ approved: 1, missingPrice: [] })),
    ),
    pendingCount: vi.fn<ApprovalApi['pendingCount']>(() =>
      Promise.resolve(ok({ lessons: 0, subjects: 0 })),
    ),
    setVisible: vi.fn<ApprovalApi['setVisible']>(() => Promise.resolve(ok(true as const))),
    setSample: vi.fn<ApprovalApi['setSample']>(() => Promise.resolve(ok(1))),
    readDraft: vi.fn<ApprovalApi['readDraft']>(() => Promise.resolve(ok(null))),
    saveDraft: vi.fn<ApprovalApi['saveDraft']>(() => Promise.resolve(ok(true as const))),
    clearDraft: vi.fn<ApprovalApi['clearDraft']>(() => Promise.resolve(ok(true as const))),
  };
}

/** A dónde mandó la pantalla, con lo que lleva consigo */
function Where() {
  const { pathname, search, state } = useLocation() as {
    pathname: string;
    search: string;
    state: unknown;
  };
  return <output data-testid="donde">{JSON.stringify({ to: pathname + search, state })}</output>;
}

const show = (
  api: CourseAdminApi,
  approval = fakeApproval(),
  recount = vi.fn<() => void>(),
  at = '/admin/cursos',
) => {
  render(
    <MemoryRouter initialEntries={[at]}>
      <RecountContext value={recount}>
        <AdminPlace id={panelsNav.adminPanels.courses}>
          <CoursesSection api={api} approval={approval} />
        </AdminPlace>
      </RecountContext>
      <Where />
    </MemoryRouter>,
  );
  return { approval, recount, user: userEvent.setup() };
};

const subject = (id: string, title: string, patch: object = {}) => ({
  id,
  title,
  status: 'published',
  instructorId: null,
  instructorAlias: null,
  ...patch,
});
const lesson = (id: string, title: string, patch: object = {}) => ({
  id,
  title,
  status: 'published',
  isFreeSample: false,
  ...patch,
});
const product = (patch: Partial<AdminProduct>): AdminProduct => ({
  productId: 'p-l1',
  kind: 'lesson',
  plan: null,
  targetId: 'l1',
  title: 'Hombro',
  contextTitle: 'Anatomía',
  accessMonths: 6,
  visible: true,
  createdAt: AT,
  prices: [],
  ...patch,
});
const price = (amountMxn: number) => [
  {
    id: `pr-${String(amountMxn)}`,
    amountMxn,
    billing: 'one_time' as const,
    validFrom: AT,
    stripePriceId: null,
  },
];
const CODO = { productId: 'p-l2', targetId: 'l2', title: 'Codo' };

function anatomyApi(products: AdminProduct[], overrides: Record<string, unknown> = {}) {
  return fakeApi({
    listSubjects: () =>
      Promise.resolve(ok([subject('s1', 'Anatomía'), subject('s2', 'Fisiología')])),
    listProducts: () => Promise.resolve(ok(products)),
    listBlocks: (id: string) =>
      Promise.resolve(
        ok(id === 's1' ? [{ id: 'b1', title: 'Miembro superior', status: 'published' }] : []),
      ),
    listLessons: () => Promise.resolve(ok([lesson('l1', 'Hombro'), lesson('l2', 'Codo')])),
    ...overrides,
  });
}

const priceBox = (name: string) => screen.findByRole('textbox', { name: copy.priceFor(name) });
const monthsBox = (name: string) => screen.getByRole('textbox', { name: copy.monthsFor(name) });
const sampleBox = (name: string) => screen.getByRole('checkbox', { name: copy.sampleFor(name) });
const rowOf = (name: string) =>
  within(
    screen.getByRole('link', { name: copy.openContentFor(name) }).closest('tr') as HTMLElement,
  );
const quickPrice = () => screen.findByRole('textbox', { name: copy.quick.priceLabel('Anatomía') });
const quickMonths = () =>
  screen.findByRole('textbox', { name: copy.quick.monthsLabel('Anatomía') });
const button = (name: string) => screen.getByRole('button', { name });
const tabs = boardsText.admin.tabs;
const tab = (name: string) => screen.getByRole('tab', { name });
const ask = () => within(screen.getByRole('alertdialog'));
const publicSwitch = () => screen.findByRole('switch', { name: copy.visibility.public });
const saleSwitch = (name: string) => screen.findByRole('switch', { name: copy.onSaleFor(name) });
const openRow = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(await screen.findByRole('button', { name: copy.rowMenu(name) }));
};
const inMenu = (name: string) => screen.getByRole('menuitem', { name });

describe('CoursesPanel. La hoja del curso', () => {
  it('abre el curso al que le faltan precios, con su tabla y sin nada por guardar', async () => {
    show(anatomyApi([product({ prices: price(1.5) }), product(CODO)]));
    const courses = within(await screen.findByRole('navigation', { name: copy.coursesTitle }));
    // Anatomía cuenta curso completo, unidad y Codo. Fisiología no tiene unidades, solo le falta el curso completo
    expect(courses.getByText(copy.status.missing(3))).toBeInTheDocument();
    expect(courses.getByText(copy.status.missing(1))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Anatomía', level: 2 })).toBeInTheDocument();
    expect(screen.getByText(copy.counts(1, 2))).toBeInTheDocument();
    expect(screen.getByRole('table', { name: copy.tableCaption('Anatomía') })).toBeInTheDocument();
    expect(await priceBox('Hombro')).toHaveValue('1.50');
    expect(await priceBox('Codo')).toHaveValue('');
    expect(await priceBox(copy.wholeCourse)).toHaveValue('');
    expect(monthsBox('Hombro')).toHaveValue('6');
    expect(rowOf('Hombro').getByText(copy.statusNames.published)).toBeInTheDocument();
    expect(await publicSwitch()).toBeChecked();
    expect(button(copy.nothing)).toBeDisabled();
    expect(button(copy.draft.save)).toBeDisabled();
  });

  it('el nombre de cada renglón abre su contenido, y dice cómo nace un curso nuevo', async () => {
    show(anatomyApi([]));
    await priceBox('Hombro');
    const link = (name: string) => screen.getByRole('link', { name: copy.openContentFor(name) });
    expect(link('Hombro')).toHaveAttribute(
      'href',
      panelsLaneText.instructor.lessonPath('s1', 'l1'),
    );
    expect(link(copy.wholeCourse)).toHaveAttribute(
      'href',
      panelsLaneText.instructor.subjectPath('s1'),
    );
    expect(screen.getByRole('link', { name: copy.newCourseLink })).toHaveAttribute(
      'href',
      panelsNav.paths.adminPeople,
    );
    // Un administrador también da cursos, así que puede crear uno a su nombre
    expect(screen.getByRole('link', { name: copy.newCourseOwnLink })).toHaveAttribute(
      'href',
      panelsNav.paths.instructorCourses,
    );
  });

  it('sin cursos lo dice, y una falla de la lista se reintenta', async () => {
    show(fakeApi());
    expect(await screen.findByText(copy.coursesEmpty)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    cleanup();
    const listProducts = vi.fn().mockResolvedValueOnce(fail('network')).mockResolvedValue(ok([]));
    const { user } = show(anatomyApi([], { listProducts }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(button(admin.retry));
    expect(await screen.findByRole('heading', { name: 'Anatomía' })).toBeInTheDocument();
  });
});

describe('CoursesPanel. Un valor para todo el curso', () => {
  it('Guardar pone el precio en todas las clases de una vez, y avisa si alguna costaba otra cosa', async () => {
    const api = anatomyApi([product({ prices: price(1.5) }), product(CODO)]);
    const { user, recount } = show(api);
    await user.clear(await quickPrice());
    await user.type(await quickPrice(), '2');
    await user.click(button(copy.quick.savePrice('Anatomía')));
    expect(ask().getByText(copy.quick.confirmTitle('2 MXN'))).toBeInTheDocument();
    expect(ask().getByText(copy.quick.confirmBody(1, 2, '2 MXN'))).toBeInTheDocument();
    expect(api.setProductPrice).not.toHaveBeenCalled();
    await user.click(ask().getByRole('button', { name: copy.quick.confirm }));
    expect(await screen.findByText(copy.saved(2))).toBeInTheDocument();
    expect(api.setProductPrice).toHaveBeenCalledTimes(2);
    expect(api.setProductPrice).toHaveBeenCalledWith({
      productId: 'p-l1',
      amountMxn: 2,
      billing: 'one_time',
      stripePriceId: null,
    });
    // Ni la unidad ni el curso completo cambian
    expect(api.createProduct).not.toHaveBeenCalled();
    expect(recount).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: copy.viewStore })).toHaveAttribute('href', '/cursos');
  });

  it('sin precios anteriores se guarda sin preguntar, y un monto ilegible no', async () => {
    const api = anatomyApi([]);
    const { user } = show(api);
    await user.type(await quickPrice(), 'diez');
    await user.click(button(copy.quick.savePrice('Anatomía')));
    expect(screen.getByRole('alert')).toHaveTextContent(copy.invalid);
    expect(api.createProduct).not.toHaveBeenCalled();
    await user.clear(await quickPrice());
    await user.type(await quickPrice(), '3');
    await user.click(button(copy.quick.savePrice('Anatomía')));
    expect(await screen.findByText(copy.saved(2))).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.createProduct).toHaveBeenCalledWith({
      kind: 'lesson',
      targetId: 'l1',
      accessMonths: 12,
    });
  });

  it('los meses cambian todo lo que ya se vende, y lo demás los toma al ponerle precio', async () => {
    const api = anatomyApi([product({ prices: price(1.5) })]);
    const { user } = show(api);
    await user.clear(await quickMonths());
    await user.type(await quickMonths(), '40');
    await user.click(button(copy.quick.saveMonths('Anatomía')));
    expect(screen.getByRole('alert')).toHaveTextContent(copy.monthsInvalid);
    await user.clear(await quickMonths());
    await user.type(await quickMonths(), '9');
    await user.click(button(copy.quick.saveMonths('Anatomía')));
    await waitFor(() => {
      expect(api.updateProduct).toHaveBeenCalledWith({
        productId: 'p-l1',
        accessMonths: 9,
        visible: true,
      });
    });
    expect(api.updateProduct).toHaveBeenCalledTimes(1);
    expect(monthsBox('Codo')).toHaveValue('9');
  });

  it('tocar su nombre lleva a la casilla', async () => {
    const { user } = show(anatomyApi([]));
    await quickPrice();
    await user.click(screen.getByText(copy.quick.priceTitle));
    expect(await quickPrice()).toHaveFocus();
  });
});

describe('CoursesPanel. La tabla', () => {
  it('en reposo el precio lleva miles y centavos, y al entrar queda el número limpio', async () => {
    const { user } = show(anatomyApi([product({ prices: price(1234.5) })]));
    const box = await priceBox('Hombro');
    expect(box).toHaveValue('1,234.50');
    await user.click(box);
    expect(box).toHaveValue('1234.50');
    await user.clear(box);
    await user.type(box, '2345');
    expect(box).toHaveValue('2345');
    await user.tab();
    expect(box).toHaveValue('2,345.00');
  });

  it('al entrar con el teclado lo tecleado reemplaza el precio y no se pega al que había', async () => {
    const { user } = show(anatomyApi([product({ prices: price(1234.5) })]));
    for (const box of [await priceBox('Hombro'), await quickPrice()]) {
      // Así entra Tab en el navegador, primero selecciona todo y luego da el foco
      act(() => {
        (box as HTMLInputElement).select();
        box.focus();
      });
      expect(box).toHaveValue('1234.50');
      await user.keyboard('67.5');
      expect(box).toHaveValue('67.5');
    }
  });

  it('la suma también está en el menú del renglón, que es donde la tiene el teléfono', async () => {
    const { user } = show(
      anatomyApi([product({ prices: price(1.5) }), product({ ...CODO, prices: price(2.5) })]),
    );
    await priceBox('Hombro');
    await user.click(button(copy.rowMenu('Miembro superior')));
    await user.click(screen.getByRole('menuitem', { name: copy.useSumFor('Miembro superior') }));
    expect(await priceBox('Miembro superior')).toHaveValue('4.00');
  });

  it('la suma, el precio de cada renglón y una sola confirmación con lo que cambia', async () => {
    const api = anatomyApi([
      product({ prices: price(1.5) }),
      product({ ...CODO, prices: price(2.5) }),
    ]);
    const { user } = show(api);
    await priceBox('Hombro');
    await user.click(button(copy.useSumFor('Miembro superior')));
    expect(await priceBox('Miembro superior')).toHaveValue('4.00');
    await user.type(await priceBox(copy.wholeCourse), '3.5');
    await user.clear(await priceBox('Hombro'));
    await user.type(await priceBox('Hombro'), '2');
    await user.click(button(copy.save(3)));
    const confirm = ask();
    expect(confirm.getByText(copy.confirmBody(3, 'Anatomía'))).toBeInTheDocument();
    expect(confirm.getByText(copy.changeFromTo('1.50 MXN', '2 MXN'))).toBeInTheDocument();
    expect(confirm.getByText(copy.changeNew('3.50 MXN'))).toBeInTheDocument();
    // Avisa lo incoherente y lo que se pone a la venta por primera vez
    expect(
      confirm.getByText(copy.warn.cheaperThanUnit('Miembro superior', '4 MXN')),
    ).toBeInTheDocument();
    expect(confirm.getAllByText(copy.tags.newSale)).toHaveLength(2);
    expect(api.setProductPrice).not.toHaveBeenCalled();
    await user.click(confirm.getByRole('button', { name: copy.confirm }));
    expect(await screen.findByText(copy.saved(3))).toBeInTheDocument();
    expect(api.setProductPrice).toHaveBeenCalledTimes(3);
    // La unidad y el curso aún no se vendían. Salen a la venta con los meses de las clases
    for (const [kind, targetId] of [
      ['block', 'b1'],
      ['subject', 's1'],
    ]) {
      expect(api.createProduct).toHaveBeenCalledWith({ kind, targetId, accessMonths: 6 });
    }
    expect(api.updateProduct).toHaveBeenCalledTimes(2);
    expect(api.updateProduct).toHaveBeenCalledWith(
      expect.objectContaining({ accessMonths: 6, visible: true }),
    );
  });

  it('sin todas las clases con precio no propone una suma, y dice cuántas faltan', async () => {
    show(anatomyApi([product({ prices: price(1.5) })]));
    await priceBox('Hombro');
    expect(button(copy.useSumFor('Miembro superior'))).toBeDisabled();
    expect(button(copy.useSumFor('Miembro superior'))).toHaveAttribute(
      'title',
      copy.sum.missing(1),
    );
  });

  it('el precio para todas quita lo tecleado a medias, para que la suma no use otra cifra', async () => {
    const api = anatomyApi([product({ prices: price(2) }), product({ ...CODO, prices: price(2) })]);
    const { user } = show(api);
    await user.clear(await priceBox('Codo'));
    await user.type(await priceBox('Codo'), '9');
    // Guardar sale al tocar la casilla, aunque quede el mismo precio
    expect(screen.queryByRole('button', { name: copy.quick.savePrice('Anatomía') })).toBeNull();
    await user.clear(await quickPrice());
    await user.type(await quickPrice(), '2');
    await user.click(button(copy.quick.savePrice('Anatomía')));
    expect(await quickPrice()).toHaveFocus();
    expect(await screen.findByText(copy.quick.samePrice)).toBeInTheDocument();
    expect(await priceBox('Codo')).toHaveValue('2.00');
    await user.click(button(copy.useSumFor('Miembro superior')));
    expect(await priceBox('Miembro superior')).toHaveValue('4.00');
  });

  it('los meses de un renglón se guardan sin tocar su precio', async () => {
    const api = anatomyApi([product({ prices: price(1.5) })]);
    const { user } = show(api);
    await priceBox('Hombro');
    await user.clear(monthsBox('Hombro'));
    await user.type(monthsBox('Hombro'), '3');
    await user.click(button(copy.save(1)));
    expect(ask().getByText(copy.changeMonths(3))).toBeInTheDocument();
    await user.click(ask().getByRole('button', { name: copy.confirm }));
    await waitFor(() => {
      expect(api.updateProduct).toHaveBeenCalledWith({
        productId: 'p-l1',
        accessMonths: 3,
        visible: true,
      });
    });
    expect(api.setProductPrice).not.toHaveBeenCalled();
  });

  it('un monto ilegible no se guarda y se marca, y Deshacer lo quita', async () => {
    const api = anatomyApi([product({})]);
    const { user } = show(api);
    await user.type(await priceBox('Codo'), '0');
    await user.type(await priceBox('Hombro'), '3');
    await user.click(button(copy.save(1)));
    expect(await screen.findByText(copy.fixInvalid)).toBeInTheDocument();
    expect(await priceBox('Codo')).toBeInvalid();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.setProductPrice).not.toHaveBeenCalled();
    await user.click(button(copy.undo));
    expect(await priceBox('Codo')).toHaveValue('');
    expect(button(copy.nothing)).toBeDisabled();
  });

  it('si el servidor falla a la mitad dice cuántos quedaron y lo que falta sigue en su casilla', async () => {
    const setProductPrice = vi
      .fn()
      .mockResolvedValueOnce(ok('x'))
      .mockResolvedValue(fail('network'));
    const api = anatomyApi([product({}), product(CODO)], { setProductPrice });
    const { user } = show(api);
    await user.type(await priceBox('Hombro'), '3');
    await user.type(await priceBox('Codo'), '4');
    await user.click(button(copy.save(2)));
    await user.click(ask().getByRole('button', { name: copy.confirm }));
    expect((await screen.findAllByText(copy.partial(1, 2))).length).toBeGreaterThan(0);
    expect(await priceBox('Codo')).toHaveValue('4.00');
  });

  it('lo escondido sin precio sale a la venta, lo escondido con precio sigue así hasta que se pida', async () => {
    const api = anatomyApi([
      product({ visible: false, accessMonths: 3 }),
      product({ ...CODO, visible: false, prices: price(5) }),
    ]);
    const { user } = show(api);
    await user.type(await priceBox('Hombro'), '2');
    await user.clear(await priceBox('Codo'));
    await user.type(await priceBox('Codo'), '6');
    await user.click(button(copy.save(2)));
    expect(ask().getByText(copy.tags.newSale)).toBeInTheDocument();
    expect(ask().getByText(copy.tags.stillHidden)).toBeInTheDocument();
    await user.click(ask().getByRole('button', { name: copy.confirm }));
    expect(await screen.findByText(copy.saved(2))).toBeInTheDocument();
    expect(api.updateProduct).toHaveBeenCalledTimes(1);
    expect(api.updateProduct).toHaveBeenCalledWith({
      productId: 'p-l1',
      accessMonths: 3,
      visible: true,
    });
    // Su estatus lo dice y con su interruptor vuelve a la tienda
    expect(rowOf('Codo').getByText(copy.statusNames.offStore)).toBeInTheDocument();
    await user.click(await saleSwitch('Codo'));
    expect(await screen.findByText(copy.shown('Codo'))).toBeInTheDocument();
    expect(api.updateProduct).toHaveBeenLastCalledWith({
      productId: 'p-l2',
      accessMonths: 6,
      visible: true,
    });
  });
});

describe('CoursesPanel. El borrador', () => {
  it('guarda lo tecleado sin cambiar lo que se cobra', async () => {
    const api = anatomyApi([product({ prices: price(1.5) })]);
    const { user, approval } = show(api);
    await user.type(await priceBox('Codo'), '4');
    await user.click(button(copy.draft.save));
    expect(await screen.findByText(copy.draft.saved)).toBeInTheDocument();
    expect(approval.saveDraft).toHaveBeenCalledWith('s1', [
      { key: 'lesson:l2', amountMxn: 4, months: null },
    ]);
    expect(api.setProductPrice).not.toHaveBeenCalled();
    expect(await priceBox('Codo')).toHaveValue('4.00');
  });

  it('al volver el borrador sale en sus casillas, y descartarlo lo borra', async () => {
    const approval = fakeApproval();
    approval.readDraft.mockResolvedValue(
      ok({ rows: [{ key: 'lesson:l2', amountMxn: 4.5, months: 3 }], savedAt: AT }),
    );
    const { user } = show(anatomyApi([]), approval);
    await waitFor(async () => {
      expect(await priceBox('Codo')).toHaveValue('4.50');
    });
    expect(monthsBox('Codo')).toHaveValue('3');
    expect(screen.getByText(/^Borrador del .+ Solo tú lo ves\.$/)).toBeInTheDocument();
    await user.click(button(copy.draft.discard));
    expect(approval.clearDraft).toHaveBeenCalledWith('s1');
    expect(await priceBox('Codo')).toHaveValue('');
  });

  it('guardar los precios del borrador lo cierra', async () => {
    const approval = fakeApproval();
    approval.readDraft.mockResolvedValue(
      ok({ rows: [{ key: 'lesson:l2', amountMxn: 4, months: null }], savedAt: AT }),
    );
    const { user } = show(anatomyApi([]), approval);
    await user.click(await screen.findByRole('button', { name: copy.save(1) }));
    await user.click(ask().getByRole('button', { name: copy.confirm }));
    expect(await screen.findByText(copy.saved(1))).toBeInTheDocument();
    expect(approval.clearDraft).toHaveBeenCalledWith('s1');
  });
});

describe('CoursesPanel. Aprobar', () => {
  const waiting = () =>
    anatomyApi([product({ prices: price(1.5) })], {
      listLessons: () =>
        Promise.resolve(ok([lesson('l1', 'Hombro'), lesson('l2', 'Codo', { status: 'pending' })])),
    });

  it('lo pendiente se ve en la lista y en su renglón, y un clic lo aprueba', async () => {
    const api = waiting();
    const { user, approval, recount } = show(api);
    const courses = within(await screen.findByRole('navigation', { name: copy.coursesTitle }));
    expect(courses.getByText(/1 por aprobar/)).toBeInTheDocument();
    expect(screen.getByText(copy.pendingHint)).toBeInTheDocument();
    await user.click(button(copy.approveFor('Codo')));
    expect(await screen.findByText(copy.approved('Codo', 1))).toBeInTheDocument();
    expect(approval.approve).toHaveBeenCalledWith('lesson', 'l2');
    expect(recount).toHaveBeenCalled();
    await waitFor(() => {
      expect(api.listSubjects).toHaveBeenCalledTimes(2);
    });
  });

  it('Aprobar curso aprueba todo y dice qué se quedó esperando su precio', async () => {
    const approval = fakeApproval();
    approval.approve.mockResolvedValue(
      ok({ approved: 2, missingPrice: [{ lessonId: 'l2', title: 'Codo' }] }),
    );
    const { user } = show(waiting(), approval);
    await user.click(await screen.findByRole('button', { name: copy.approveCourse }));
    const note = await screen.findByText(new RegExp(copy.approveMissing(['Codo']).slice(0, 40)));
    expect(note).toHaveTextContent(copy.approved(copy.wholeCourse, 2));
    expect(approval.approve).toHaveBeenCalledWith('subject', 's1');
    // Ya está publicado, así que también se puede ocultar mientras algo espera
    expect(await publicSwitch()).toBeChecked();
  });
});

describe('CoursesSection. La pestaña Por aprobar', () => {
  it('lleva al precio de una clase que lo necesita, sin perder lo tecleado', async () => {
    const queue = admin.approvals;
    const { user } = show(
      anatomyApi([product({})], {
        listLessons: () =>
          Promise.resolve(
            ok([lesson('l1', 'Hombro'), lesson('l2', 'Codo', { status: 'pending' })]),
          ),
      }),
    );
    await user.type(await priceBox('Hombro'), '3');
    await user.click(tab(`${tabs.approvals} 1`));
    await user.click(await screen.findByRole('button', { name: queue.goToPriceFor('Codo') }));
    await waitFor(async () => {
      expect(await priceBox('Codo')).toHaveFocus();
    });
    expect(await priceBox('Hombro')).toHaveValue('3.00');
  });

  it('va en la dirección sin quitar lo demás, y desde ella se abre', async () => {
    const waiting = anatomyApi([product({ prices: price(1.5) })], {
      listLessons: () =>
        Promise.resolve(ok([lesson('l1', 'Hombro', { status: 'pending' }), lesson('l2', 'Codo')])),
    });
    const { user } = show(waiting, undefined, undefined, '/admin/cursos?otra=1');
    await priceBox('Hombro');
    await user.click(tab(`${tabs.approvals} 1`));
    expect(screen.getByTestId('donde')).toHaveTextContent('/admin/cursos?otra=1&tab=aprobar');
    // El renglón elegido va en la dirección, y es solo de la cola
    await user.click(await screen.findByRole('button', { name: 'Hombro Clase de Anatomía' }));
    expect(screen.getByTestId('donde')).toHaveTextContent('renglon=');
    await user.click(tab(tabs.prices));
    expect(screen.getByTestId('donde')).toHaveTextContent('/admin/cursos?otra=1"');
    expect(await priceBox('Hombro')).toBeVisible();
    // Las dos pestañas salen de la misma lectura
    expect(waiting.listSubjects).toHaveBeenCalledTimes(1);
    cleanup();
    show(waiting, undefined, undefined, '/admin/cursos?tab=aprobar');
    expect(
      await screen.findByRole('button', { name: admin.approvals.approveFor('Hombro') }),
    ).toBeVisible();
    expect(tab(`${tabs.approvals} 1`)).toHaveAttribute('aria-selected', 'true');
  });

  it('Próximos cursos y Cupones no leen el catálogo', async () => {
    const api = anatomyApi([]);
    const { user } = show(api, undefined, undefined, '/admin/cursos?tab=proximos');
    expect(tab(tabs.waitlist)).toHaveAttribute('aria-selected', 'true');
    expect(api.listSubjects).not.toHaveBeenCalled();
    await user.click(tab(tabs.prices));
    await priceBox('Hombro');
    expect(api.listSubjects).toHaveBeenCalledTimes(1);
  });
});

describe('CoursesPanel. Curso público y curso oculto', () => {
  /** Anatomía con el estado que le va dejando la base */
  const world = (first: string) => {
    let status = first;
    const approval = fakeApproval();
    approval.setVisible.mockImplementation((_kind, _id, visible) => {
      status = visible ? 'published' : 'hidden';
      return Promise.resolve(ok(true as const));
    });
    const api = anatomyApi([], {
      listSubjects: () => Promise.resolve(ok([subject('s1', 'Anatomía', { status })])),
    });
    return { approval, api };
  };

  it('ocultar pregunta antes, lo dice en la hoja y en la lista, y vuelve a público de un clic', async () => {
    const { approval, api } = world('published');
    const { user, recount } = show(api, approval);
    await user.click(await publicSwitch());
    expect(ask().getByText(copy.visibility.hideBody('Anatomía'))).toBeInTheDocument();
    expect(approval.setVisible).not.toHaveBeenCalled();
    await user.click(ask().getByRole('button', { name: copy.visibility.hide }));
    expect(await screen.findByText(copy.visibility.nowHidden('Anatomía'))).toBeInTheDocument();
    expect(approval.setVisible).toHaveBeenLastCalledWith('subject', 's1', false);
    expect(await screen.findByText(copy.visibility.hiddenHint)).toBeInTheDocument();
    expect(await publicSwitch()).not.toBeChecked();
    const courses = within(screen.getByRole('navigation', { name: copy.coursesTitle }));
    expect(courses.getByText(copy.status.hidden)).toBeInTheDocument();
    expect(recount).toHaveBeenCalled();

    await user.click(await publicSwitch());
    expect(await screen.findByText(copy.visibility.nowPublic('Anatomía'))).toBeInTheDocument();
    expect(approval.setVisible).toHaveBeenLastCalledWith('subject', 's1', true);
    await waitFor(() => {
      expect(screen.queryByText(copy.visibility.hiddenHint)).not.toBeInTheDocument();
    });
  });

  it('cancelar lo deja público', async () => {
    const { approval, api } = world('published');
    const { user } = show(api, approval);
    await user.click(await publicSwitch());
    await user.click(ask().getByRole('button', { name: admin.cancel }));
    expect(approval.setVisible).not.toHaveBeenCalled();
    expect(await publicSwitch()).toBeChecked();
  });

  it('si la base no lo deja publicar dice por qué y sigue oculto', async () => {
    const { approval, api } = world('hidden');
    approval.setVisible.mockResolvedValue(fail('invalid', 'Publica al menos un bloque'));
    const { user } = show(api, approval);
    await user.click(await publicSwitch());
    expect(await screen.findByText('Publica al menos un bloque')).toBeInTheDocument();
    expect(await publicSwitch()).not.toBeChecked();
  });

  it.each(['draft', 'pending'])(
    'un curso en %s todavía no tiene el interruptor',
    async (status) => {
      show(world(status).api);
      await screen.findByRole('heading', { name: 'Anatomía', level: 2 });
      expect(
        screen.queryByRole('switch', { name: copy.visibility.public }),
      ).not.toBeInTheDocument();
    },
  );
});

describe('CoursesPanel. Las clases de muestra', () => {
  const sampled = () =>
    anatomyApi([], {
      listLessons: () =>
        Promise.resolve(ok([lesson('l1', 'Hombro', { isFreeSample: true }), lesson('l2', 'Codo')])),
    });

  it('se ven gratis, no cuentan como precio faltante y el precio para todas no las toca', async () => {
    const api = sampled();
    const { user } = show(api);
    const courses = within(await screen.findByRole('navigation', { name: copy.coursesTitle }));
    // Curso completo, unidad y Codo
    expect(courses.getByText(copy.status.missing(3))).toBeInTheDocument();
    expect(sampleBox('Hombro')).toBeChecked();
    expect(sampleBox('Miembro superior')).toBePartiallyChecked();
    expect(await priceBox('Hombro')).toHaveAttribute('placeholder', copy.samplePrice);
    await user.type(await quickPrice(), '2');
    await user.click(button(copy.quick.savePrice('Anatomía')));
    expect(await screen.findByText(copy.saved(1))).toBeInTheDocument();
    expect(api.createProduct).toHaveBeenCalledTimes(1);
    expect(api.createProduct).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'l2' }));
  });

  it('la suma dice qué clases deja fuera, y una de muestra sale gratis aunque conserve su precio', async () => {
    const api = anatomyApi(
      [
        product({ prices: price(2.5) }),
        product({ ...CODO, prices: price(2.5) }),
        product({ ...CODO, productId: 'p9', targetId: 'l9', title: 'Muñeca', prices: price(2.5) }),
      ],
      {
        listLessons: () =>
          Promise.resolve(
            ok([
              lesson('l1', 'Hombro', { isFreeSample: true }),
              lesson('l2', 'Codo'),
              lesson('l9', 'Muñeca', { status: 'hidden' }),
            ]),
          ),
      },
    );
    const { user } = show(api);
    expect(await priceBox('Hombro')).toHaveValue('');
    expect(await priceBox('Hombro')).toHaveAttribute('readonly');
    expect(await priceBox('Codo')).toHaveValue('2.50');
    const left = copy.sum.note(1, 3, [copy.sum.samples(1), copy.sum.hidden(1)]);
    expect(rowOf('Miembro superior').getByText(left)).toBeInTheDocument();
    expect(rowOf(copy.wholeCourse).getByText(left)).toBeInTheDocument();
    const sum = button(copy.useSumFor('Miembro superior'));
    expect(sum).toHaveAttribute('title', copy.sum.use('2.50 MXN'));
    await user.click(sum);
    expect(await priceBox('Miembro superior')).toHaveValue('2.50');
  });

  it('una clase y una unidad cambian de una vez, y el curso completo pide confirmación', async () => {
    const { user, approval } = show(sampled());
    await priceBox('Hombro');
    await user.click(sampleBox('Hombro'));
    expect(approval.setSample).toHaveBeenLastCalledWith('lesson', 'l1', false);
    expect(await screen.findByText(copy.sampleOff('Hombro'))).toBeInTheDocument();
    await user.click(sampleBox('Miembro superior'));
    await waitFor(() => {
      expect(approval.setSample).toHaveBeenLastCalledWith('block', 'b1', true);
    });
    await waitFor(() => {
      expect(sampleBox(copy.wholeCourse)).toBeEnabled();
    });
    await user.click(sampleBox(copy.wholeCourse));
    expect(ask().getByText(copy.sampleCourse.onBody('Anatomía'))).toBeInTheDocument();
    expect(approval.setSample).toHaveBeenCalledTimes(2);
    await user.click(ask().getByRole('button', { name: copy.sampleCourse.on }));
    await waitFor(() => {
      expect(approval.setSample).toHaveBeenLastCalledWith('subject', 's1', true);
    });
  });
});

describe('CoursesPanel. Clases ocultas', () => {
  /** Anatomía con Hombro y Codo, en el estado que le va dejando la base */
  const world = (status: Record<string, string> = {}, unit = 'published') => {
    const now: Record<string, string> = { l1: 'published', l2: 'published', b1: unit, ...status };
    const approval = fakeApproval();
    approval.setVisible.mockImplementation((_kind, id, visible) => {
      now[id] = visible ? 'published' : 'hidden';
      return Promise.resolve(ok(true as const));
    });
    const api = anatomyApi([], {
      listBlocks: (id: string) =>
        Promise.resolve(
          ok(id === 's1' ? [{ id: 'b1', title: 'Miembro superior', status: now.b1 }] : []),
        ),
      listLessons: () =>
        Promise.resolve(
          ok([
            lesson('l1', 'Hombro', { status: now.l1 }),
            lesson('l2', 'Codo', { status: now.l2 }),
          ]),
        ),
    });
    return { approval, api };
  };
  const hiding = copy.hiding;

  it('se oculta desde su menú, queda marcada en la tabla y en la lista, y se regresa igual', async () => {
    const { approval, api } = world();
    const { user } = show(api, approval);
    await openRow(user, 'Codo');
    await user.click(inMenu(hiding.hideFor('Codo')));
    expect(approval.setVisible).toHaveBeenLastCalledWith('lesson', 'l2', false);
    expect(await screen.findByText(hiding.hidden('Codo'))).toBeInTheDocument();
    expect(await rowOf('Codo').findByText(hiding.badge)).toBeInTheDocument();
    expect(rowOf('Hombro').queryByText(hiding.badge)).not.toBeInTheDocument();
    expect(screen.getByText(hiding.alert(1))).toBeInTheDocument();
    const courses = within(screen.getByRole('navigation', { name: copy.coursesTitle }));
    expect(courses.getByText(copy.status.hiddenLessons(1))).toBeInTheDocument();

    await openRow(user, 'Codo');
    await user.click(inMenu(hiding.showFor('Codo')));
    expect(approval.setVisible).toHaveBeenLastCalledWith('lesson', 'l2', true);
    expect(await screen.findByText(hiding.shown('Codo'))).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(hiding.badge)).not.toBeInTheDocument();
    });
    expect(screen.queryByText(hiding.alert(1))).not.toBeInTheDocument();
  });

  it('las clases de una unidad oculta lo dicen y se muestran desde su unidad', async () => {
    const { approval, api } = world({}, 'hidden');
    const { user } = show(api, approval);
    await priceBox('Hombro');
    expect(rowOf('Hombro').getByText(hiding.withUnit)).toBeInTheDocument();
    await openRow(user, 'Hombro');
    expect(inMenu(copy.openContent)).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: hiding.showFor('Hombro') })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.getByText(hiding.alert(2))).toBeInTheDocument();
    await openRow(user, 'Miembro superior');
    await user.click(inMenu(hiding.showFor('Miembro superior')));
    expect(approval.setVisible).toHaveBeenLastCalledWith('block', 'b1', true);
    expect(await screen.findByText(hiding.shown('Miembro superior'))).toBeInTheDocument();
  });

  it('una clase vacía no se puede mostrar y la base dice por qué', async () => {
    const { approval, api } = world({ l2: 'hidden' });
    approval.setVisible.mockResolvedValue(fail('invalid', 'Sube un video o un archivo'));
    const { user } = show(api, approval);
    await openRow(user, 'Codo');
    await user.click(inMenu(hiding.showFor('Codo')));
    expect(await screen.findByText('Sube un video o un archivo')).toBeInTheDocument();
    expect(rowOf('Codo').getByText(hiding.badge)).toBeInTheDocument();
  });

  it('lo pendiente y el curso completo no se ocultan desde su menú', async () => {
    const { approval, api } = world({ l1: 'pending' });
    const { user } = show(api, approval);
    await openRow(user, 'Hombro');
    expect(screen.queryByRole('menuitem', { name: hiding.hideFor('Hombro') })).toBeNull();
    await user.click(inMenu(copy.approve));
    expect(approval.approve).toHaveBeenCalledWith('lesson', 'l1');
    await openRow(user, copy.wholeCourse);
    expect(screen.queryByRole('menuitem', { name: hiding.hideFor(copy.wholeCourse) })).toBeNull();
    await user.keyboard('{Escape}');
    await openRow(user, 'Codo');
    expect(inMenu(hiding.hideFor('Codo'))).toBeInTheDocument();
  });
});

describe('CoursesPanel. El instructor y el buscador', () => {
  it('el menú del curso lleva a crear el perfil de quien lo da, y sin instructor no sale', async () => {
    const api = anatomyApi([], {
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
      listSubjects: () =>
        Promise.resolve(
          ok([
            subject('s1', 'Anatomía', {
              instructorId: INSTRUCTOR.userId,
              instructorAlias: INSTRUCTOR.alias,
            }),
            subject('s2', 'Fisiología'),
          ]),
        ),
    });
    const { user } = show(api);
    await screen.findByLabelText(owners.ownerLabelFor('Anatomía'));
    const courses = within(screen.getByRole('navigation', { name: copy.coursesTitle }));
    await user.click(courses.getByRole('button', { name: /Fisiología/ }));
    expect(screen.queryByRole('button', { name: copy.courseMenu('Fisiología') })).toBeNull();
    await user.click(courses.getByRole('button', { name: /Anatomía/ }));
    await user.click(button(copy.courseMenu('Anatomía')));
    await user.click(inMenu(owners.createProfile));
    const { userId, email, alias } = INSTRUCTOR;
    expect(screen.getByTestId('donde')).toHaveTextContent(
      JSON.stringify({
        to: panelsNav.paths.adminPeople,
        state: targetState({ person: { userId, email, alias }, instructorFile: true }),
      }),
    );
  });

  it('asigna al instructor sin borrar lo tecleado, y al volver al curso sigue ahí', async () => {
    let owner: object = {};
    const api = anatomyApi([product({})], {
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
      listSubjects: () =>
        Promise.resolve(ok([subject('s1', 'Anatomía', owner), subject('s2', 'Fisiología')])),
      assignSubjectInstructor: () => {
        owner = { instructorId: INSTRUCTOR.userId, instructorAlias: INSTRUCTOR.alias };
        return Promise.resolve(ok(true as const));
      },
    });
    const { user } = show(api);
    await user.type(await priceBox('Hombro'), '3');
    await user.selectOptions(
      screen.getByLabelText(owners.ownerLabelFor('Anatomía')),
      INSTRUCTOR.userId,
    );
    await user.click(button(owners.assignFor('Anatomía')));
    expect(await screen.findByText(owners.assigned)).toBeInTheDocument();
    expect(api.assignSubjectInstructor).toHaveBeenCalledWith('s1', INSTRUCTOR.userId);
    expect(await priceBox('Hombro')).toHaveValue('3.00');
    const courses = within(screen.getByRole('navigation', { name: copy.coursesTitle }));
    await user.click(courses.getByRole('button', { name: /Fisiología/ }));
    // El precio a medias se pierde al cambiar, así que se pregunta
    await user.click(ask().getByRole('button', { name: copy.leaveCourse.leave }));
    expect(screen.getByLabelText(owners.ownerLabelFor('Fisiología'))).toHaveValue('');
    await user.click(courses.getByRole('button', { name: /Anatomía/ }));
    expect(screen.getByLabelText(owners.ownerLabelFor('Anatomía'))).toHaveValue(INSTRUCTOR.userId);
  });

  it('al regresar al panel vuelve a leer los instructores, por si en Personas se nombró a alguien', async () => {
    const api = anatomyApi([product({})]);
    const approval = fakeApproval();
    const board = (visit: number) => (
      <MemoryRouter>
        <AdminPlace id={panelsNav.adminPanels.courses} visit={visit}>
          <CoursesSection api={api} approval={approval} />
        </AdminPlace>
      </MemoryRouter>
    );
    const user = userEvent.setup();
    const { rerender } = render(board(1));
    await user.type(await priceBox('Hombro'), '3');
    expect(screen.getByText(owners.listEmpty)).toBeInTheDocument();
    api.listInstructors.mockResolvedValue(ok([INSTRUCTOR]));
    rerender(board(2));
    expect(await screen.findByRole('option', { name: 'Dra. Pérez' })).toBeInTheDocument();
    expect(api.listInstructors).toHaveBeenCalledTimes(2);
    // Lo demás no se vuelve a leer y lo tecleado sigue ahí
    expect(api.listSubjects).toHaveBeenCalledTimes(1);
    expect(await priceBox('Hombro')).toHaveValue('3');
    // El apartado ya lleva el h1, así que el título del curso es el siguiente nivel
    expect(screen.getByRole('heading', { name: 'Anatomía', level: 2 })).toBeInTheDocument();
  });

  it('si la lista de instructores falla, dice quién da el curso y deja intentarlo otra vez', async () => {
    const api = anatomyApi([], {
      listSubjects: () =>
        Promise.resolve(
          ok([
            subject('s1', 'Anatomía', {
              instructorId: INSTRUCTOR.userId,
              instructorAlias: INSTRUCTOR.alias,
            }),
          ]),
        ),
      listInstructors: vi
        .fn()
        .mockResolvedValueOnce(fail('network'))
        .mockResolvedValue(ok([INSTRUCTOR])),
    });
    const { user } = show(api);
    expect(await screen.findByText(owners.current('Dra. Pérez'))).toBeInTheDocument();
    expect(screen.queryByText(owners.listEmpty)).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: admin.retry }));
    expect(
      await screen.findByRole('combobox', { name: owners.ownerLabelFor('Anatomía') }),
    ).toHaveValue(INSTRUCTOR.userId);
  });

  it('el buscador sugiere mientras se escribe y lleva a la clase de otro curso', async () => {
    const other = (id: string) => id === 's2' || id === 'fb';
    const api = anatomyApi([product({ prices: price(1.5) })], {
      listBlocks: (id: string) =>
        Promise.resolve(
          ok([
            other(id)
              ? { id: 'fb', title: 'Neurofisiología', status: 'published' }
              : { id: 'b1', title: 'Miembro superior', status: 'published' },
          ]),
        ),
      listLessons: (id: string) =>
        Promise.resolve(
          ok([other(id) ? lesson('f1', 'Potencial de acción') : lesson('l1', 'Hombro')]),
        ),
    });
    const { user } = show(api);
    expect(await screen.findByRole('heading', { name: 'Anatomía' })).toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: copy.searchLabel }), 'potenc');
    const options = await within(
      screen.getByRole('listbox', { name: copy.searchLabel }),
    ).findAllByRole('option');
    expect(options[0]).toHaveTextContent('Potencial de acción');
    expect(options[0]).toHaveTextContent('Clase de Fisiología');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Fisiología' })).toBeInTheDocument();
    await waitFor(async () => {
      expect(await priceBox('Potencial de acción')).toHaveFocus();
    });
  });
});

describe('CoursesPanel. Dejar de vender', () => {
  it('saca de la venta un renglón con confirmación, y con el mismo interruptor regresa', async () => {
    let onSale = true;
    const api = anatomyApi([], {
      listProducts: () =>
        Promise.resolve(
          ok([
            product({ prices: price(1.5) }),
            product({ ...CODO, visible: onSale, prices: price(2) }),
          ]),
        ),
      updateProduct: (input: { visible: boolean }) => {
        onSale = input.visible;
        return Promise.resolve(ok(true as const));
      },
    });
    const { user } = show(api);
    await user.click(await saleSwitch('Codo'));
    // Nada cambia hasta confirmar
    expect(api.updateProduct).not.toHaveBeenCalled();
    expect(ask().getByText(copy.selling.body('Codo'))).toBeInTheDocument();
    await user.click(ask().getByRole('button', { name: copy.selling.stop }));
    expect(api.updateProduct).toHaveBeenCalledWith({
      productId: 'p-l2',
      accessMonths: 6,
      visible: false,
    });
    expect(await screen.findByText(copy.selling.stopped('Codo'))).toBeInTheDocument();
    await waitFor(async () => {
      expect(await saleSwitch('Codo')).not.toBeChecked();
    });
    expect(rowOf('Codo').getByText(copy.statusNames.offStore)).toBeInTheDocument();
    await user.click(await saleSwitch('Codo'));
    expect(api.updateProduct).toHaveBeenLastCalledWith({
      productId: 'p-l2',
      accessMonths: 6,
      visible: true,
    });
    expect(await screen.findByText(copy.shown('Codo'))).toBeInTheDocument();
    await waitFor(async () => {
      expect(await saleSwitch('Codo')).toBeChecked();
    });
  });

  it('cancelar la confirmación no cambia nada', async () => {
    const api = anatomyApi([product({ prices: price(1.5) })]);
    const { user } = show(api);
    await user.click(await saleSwitch('Hombro'));
    await user.click(ask().getByRole('button', { name: admin.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.updateProduct).not.toHaveBeenCalled();
  });

  it('si la base no lo acepta, lo dice y el renglón sigue a la venta', async () => {
    const api = anatomyApi([product({ prices: price(1.5) })], {
      updateProduct: () => Promise.resolve(fail('invalid', 'El producto no existe')),
    });
    const { user } = show(api);
    await user.click(await saleSwitch('Hombro'));
    await user.click(ask().getByRole('button', { name: copy.selling.stop }));
    expect(await screen.findByText('El producto no existe')).toBeInTheDocument();
    expect(await saleSwitch('Hombro')).toBeChecked();
  });

  it('lo que no tiene precio no lleva el interruptor, y lo escondido lo lleva apagado', async () => {
    // Hombro sin precio, Codo escondido de la tienda y el curso completo sin producto
    show(anatomyApi([product({}), product({ ...CODO, visible: false, prices: price(2) })]));
    await priceBox('Hombro');
    expect(screen.queryByRole('switch', { name: copy.onSaleFor('Hombro') })).toBeNull();
    expect(await saleSwitch('Codo')).not.toBeChecked();
    expect(screen.queryByRole('switch', { name: copy.onSaleFor(copy.wholeCourse) })).toBeNull();
  });
});

describe('CoursesPanel. Las unidades se abren y se cierran', () => {
  const unit = () => button(copy.units.toggle('Miembro superior'));

  it('cerrada dice qué tiene adentro, y se abre sola si hay un precio por corregir', async () => {
    const { user } = show(anatomyApi([product({ prices: price(1.5) })]));
    await user.type(await priceBox('Codo'), 'x');
    expect(unit()).toHaveAttribute('aria-expanded', 'true');
    await user.click(unit());
    expect(unit()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: copy.priceFor('Codo') })).toBeNull();
    expect(
      rowOf('Miembro superior').getByText(`${copy.units.lessons(2)} • ${copy.status.missing(1)}`),
    ).toBeInTheDocument();
    await user.click(button(copy.nothing));
    expect(await priceBox('Codo')).toBeInvalid();
  });

  it('cerrada cuenta sus cambios sin guardar', async () => {
    const { user } = show(
      anatomyApi([product({ prices: price(1.5) }), product({ ...CODO, prices: price(2) })]),
    );
    await user.clear(await priceBox('Codo'));
    await user.type(await priceBox('Codo'), '3');
    await user.click(unit());
    expect(
      rowOf('Miembro superior').getByText(`${copy.units.lessons(2)} • ${copy.units.unsaved(1)}`),
    ).toBeInTheDocument();
  });

  it('en el teléfono empieza abierta si una clase pide algo, o si trae un borrador', async () => {
    stubViewport('narrow');
    show(anatomyApi([product({ prices: price(1.5) })]));
    await priceBox('Miembro superior');
    expect(unit()).toHaveAttribute('aria-expanded', 'true');
    cleanup();
    const approval = fakeApproval();
    approval.readDraft.mockResolvedValue(
      ok({ rows: [{ key: 'lesson:l2', amountMxn: 4.5, months: null }], savedAt: AT }),
    );
    show(
      anatomyApi([product({ prices: price(1.5) }), product({ ...CODO, prices: price(2) })]),
      approval,
    );
    expect(await priceBox('Codo')).toHaveValue('4.50');
    expect(unit()).toHaveAttribute('aria-expanded', 'true');
  });

  it('en el teléfono empieza cerrada si nada falta, y el buscador abre la de la clase elegida', async () => {
    stubViewport('narrow');
    const { user } = show(
      anatomyApi([product({ prices: price(1.5) }), product({ ...CODO, prices: price(2) })]),
    );
    await priceBox('Miembro superior');
    expect(unit()).toHaveAttribute('aria-expanded', 'false');
    await user.type(screen.getByRole('combobox', { name: copy.searchLabel }), 'codo');
    await user.keyboard('{Enter}');
    await waitFor(async () => {
      expect(await priceBox('Codo')).toHaveFocus();
    });
  });
});

describe('CoursesPanel. Precios escritos sin guardar', () => {
  const asksBeforeUnload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const other = () =>
    within(screen.getByRole('navigation', { name: copy.coursesTitle })).getByRole('button', {
      name: /Fisiología/,
    });
  const heading = (name: string) => screen.findByRole('heading', { name, level: 2 });

  it('sin nada escrito cambia de curso sin preguntar', async () => {
    const { user } = show(anatomyApi([]));
    await priceBox('Hombro');
    expect(asksBeforeUnload()).toBe(false);
    await user.click(other());
    expect(await heading('Fisiología')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('con un precio escrito pregunta antes de recargar y antes de cambiar de curso', async () => {
    const { user } = show(anatomyApi([]));
    await user.type(await priceBox('Codo'), '25');
    expect(asksBeforeUnload()).toBe(true);
    await user.click(other());
    await user.click(ask().getByRole('button', { name: copy.leaveCourse.stay }));
    expect(await heading('Anatomía')).toBeInTheDocument();
    expect(await priceBox('Codo')).toHaveValue('25.00');
    await user.click(other());
    await user.click(ask().getByRole('button', { name: copy.leaveCourse.leave }));
    expect(await heading('Fisiología')).toBeInTheDocument();
    expect(asksBeforeUnload()).toBe(false);
  });

  it('con la cifra de todas las clases escrita también pregunta', async () => {
    const { user } = show(anatomyApi([]));
    await user.type(await quickPrice(), '30');
    expect(asksBeforeUnload()).toBe(true);
    await user.click(other());
    expect(ask().getByRole('button', { name: copy.leaveCourse.stay })).toBeInTheDocument();
  });

  it('ya guardado como borrador cambia sin preguntar', async () => {
    const { user } = show(anatomyApi([]));
    await user.type(await priceBox('Codo'), '25');
    await user.click(button(copy.draft.save));
    expect(await screen.findByText(copy.draft.saved)).toBeInTheDocument();
    expect(asksBeforeUnload()).toBe(false);
    await user.click(other());
    expect(await heading('Fisiología')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
