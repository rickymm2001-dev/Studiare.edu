// @vitest-environment jsdom
// El panel de cupones del admin (lámina 7). Los montos y porcentajes los teclea la prueba, como los teclearía el admin. La
// base se simula con un objeto en memoria. Las fechas van muy adelante para que no dependan del día en que se corre
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { Coupon, CouponPatch, CouponsApi, NewCoupon } from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { CouponsAdminScreen } from './CouponsAdminScreen';
import type { LoadTargets } from './couponTargets';

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const copy = t.lanes.cart.admin;
const P1 = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
const WHOLE = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e52';
const S1 = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e91';
const C1 = '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e01';
const C2 = '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e02';
const NOW = Date.parse('2027-01-10T12:00:00Z');
const endOf = (day: string) => new Date(`${day}T23:59:59-06:00`).toISOString();

const coupon = (patch: Partial<Coupon> = {}): Coupon => ({
  id: C1,
  code: 'ENERO',
  kind: 'percent',
  value: 15,
  validFrom: '2027-01-01T06:00:00Z',
  validUntil: endOf('2099-02-01'),
  maxRedemptions: 50,
  maxPerUser: 1,
  scope: 'all',
  active: true,
  note: null,
  createdAt: '2027-01-01T06:00:00Z',
  paidUses: 12,
  pendingUses: 2,
  overLimitUses: 1,
  discountGivenMxn: 345.5,
  targetCount: 0,
  productIds: [],
  subjectIds: [],
  ...patch,
});

function fakeApi(rows: Coupon[] = [coupon()]) {
  const state = { rows: [...rows] };
  return {
    list: vi.fn<CouponsApi['list']>(() =>
      Promise.resolve({ ok: true as const, value: [...state.rows] }),
    ),
    create: vi.fn<CouponsApi['create']>((input: NewCoupon) => {
      state.rows.push(
        coupon({
          id: C2,
          code: input.code,
          kind: input.kind,
          value: input.value,
          scope: input.scope,
          paidUses: 0,
          pendingUses: 0,
          overLimitUses: 0,
          discountGivenMxn: 0,
        }),
      );
      return Promise.resolve({ ok: true as const, value: C2 });
    }),
    update: vi.fn<CouponsApi['update']>((id: string, patch: CouponPatch) => {
      state.rows = state.rows.map((row) =>
        row.id === id ? { ...row, ...patch, validFrom: patch.validFrom ?? row.validFrom } : row,
      );
      return Promise.resolve({ ok: true as const, value: true });
    }),
    remove: vi.fn<CouponsApi['remove']>((id: string) => {
      state.rows = state.rows.filter((row) => row.id !== id);
      return Promise.resolve({ ok: true as const, value: true });
    }),
  };
}

const targets: LoadTargets = () =>
  Promise.resolve({
    ok: true,
    targets: {
      products: [
        { id: P1, title: 'Curso Uno, Unidad de prueba' },
        { id: WHOLE, title: 'Curso Uno completo', wholeCourse: true },
      ],
      subjects: [{ id: S1, title: 'Curso Uno' }],
    },
  });

const mount = (api: CouponsApi, loadTargets: LoadTargets = targets, state: unknown = null) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/admin/cupones', state }]}>
      <CouponsAdminScreen api={api} loadTargets={loadTargets} now={() => NOW} />
    </MemoryRouter>,
  );

const newForm = () => within(screen.getByRole('form', { name: copy.form.title }));
const editForm = (code: string) =>
  within(screen.getByRole('form', { name: copy.form.editTitle(code) }));
type Scope = ReturnType<typeof newForm>;

const listCopy = panelsLaneText.courseAdmin.couponList;
/** El formulario de crear sale con su botón */
const openForm = () => {
  fireEvent.click(screen.getByRole('button', { name: listCopy.create }));
};
/** Abre el menú del renglón y elige una acción. Lo que abre un panel sale cuando el menú termina de cerrarse */
const choose = async (code: string, action: string) => {
  const trigger = await screen.findByRole('button', { name: listCopy.menuFor(code) });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: action }));
};
const findEditForm = async (code: string) =>
  within(await screen.findByRole('form', { name: copy.form.editTitle(code) }));

const typeInto = (scope: Scope, label: string, value: string) => {
  fireEvent.change(scope.getByLabelText(label), { target: { value } });
};
const openTargets = (scope: Scope) => {
  fireEvent.click(scope.getByRole('button', { name: new RegExp(`^${copy.form.targets}`) }));
};
const pickAll = (scope: Scope) => {
  openTargets(scope);
  fireEvent.click(scope.getByRole('checkbox', { name: copy.form.scopeAll }));
};
const send = () => {
  fireEvent.click(newForm().getByRole('button', { name: copy.form.submit }));
};
const row = async (code: string) => {
  const cell = await screen.findByText(code);
  return within(cell.closest('tr') as HTMLElement);
};

describe('catálogo de códigos', () => {
  it('muestra el descuento, los usos pagados, en espera y fuera del tope, y lo descontado', async () => {
    mount(fakeApi());
    const line = await row('ENERO');
    expect(line.getByText(copy.percentOf('15'))).toBeVisible();
    expect(line.getByText(copy.scopes.all)).toBeVisible();
    expect(line.getByText(copy.uses.paid(12, 50))).toBeVisible();
    expect(line.getByText(copy.uses.pending(2))).toBeVisible();
    expect(line.getByText(copy.uses.overLimit(1))).toBeVisible();
    expect(line.getByText(copy.uses.given(formatMxn(345.5)))).toBeVisible();
    expect(line.getByText(copy.status.active)).toBeVisible();
  });

  it('un cupón de monto fijo muestra pesos', async () => {
    mount(fakeApi([coupon({ kind: 'fixed', value: 80, code: 'FIJO80' })]));
    expect((await row('FIJO80')).getByText(formatMxn(80))).toBeVisible();
  });

  it('sin cupones lo dice', async () => {
    mount(fakeApi([]));
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('un fallo de la lectura se dice y se puede reintentar', async () => {
    const api = fakeApi();
    api.list
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue({ ok: true, value: [coupon()] });
    mount(api);
    expect(await screen.findByText(copy.failed.network)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText('ENERO')).toBeVisible();
  });

  it('el buscador filtra por código y dice cuántos quedan', async () => {
    mount(fakeApi([coupon(), coupon({ id: C2, code: 'VERANO' })]));
    await row('ENERO');
    expect(screen.getByText(listCopy.count(2))).toBeVisible();
    const search = screen.getByRole('searchbox', { name: listCopy.searchLabel });
    fireEvent.change(search, { target: { value: 'ver' } });
    expect(screen.queryByText('ENERO')).not.toBeInTheDocument();
    expect(screen.getByText(listCopy.count(1))).toBeVisible();
    fireEvent.change(search, { target: { value: 'nada' } });
    expect(screen.getByText(listCopy.noMatch)).toBeVisible();
  });

  it('apaga y vuelve a activar un cupón', async () => {
    const api = fakeApi();
    mount(api);
    await choose('ENERO', copy.deactivateLabel('ENERO'));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, { active: false });
    });
    expect(await screen.findByText(copy.updated('ENERO'))).toBeVisible();
    expect(await screen.findByText(copy.status.inactive)).toBeVisible();
    await choose('ENERO', copy.activateLabel('ENERO'));
    await waitFor(() => {
      expect(api.update).toHaveBeenLastCalledWith(C1, { active: true });
    });
  });

  it('si el servidor rechaza el cambio muestra su mensaje', async () => {
    const api = fakeApi();
    api.update.mockResolvedValue({
      ok: false,
      reason: 'invalid',
      message: 'El cambio no es válido',
    });
    mount(api);
    await choose('ENERO', copy.deactivateLabel('ENERO'));
    expect(await screen.findByText('El cambio no es válido')).toBeVisible();
  });

  it('un cupón vencido se renueva con un día de hoy en adelante', async () => {
    const api = fakeApi([coupon({ validUntil: '2027-01-05T06:00:00Z' })]);
    mount(api);
    expect((await row('ENERO')).getByText(copy.status.ended)).toBeVisible();
    fireEvent.keyDown(screen.getByRole('button', { name: listCopy.menuFor('ENERO') }), {
      key: 'Enter',
    });
    expect(
      screen.queryByRole('menuitem', { name: copy.deactivateLabel('ENERO') }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: copy.renewLabel('ENERO') }));
    const day = await screen.findByLabelText(copy.renewUntil);
    // Se abre arriba de la tabla, con el código en su título
    expect(day.closest('table')).toBeNull();
    expect(screen.getByRole('alertdialog', { name: copy.renewTitle('ENERO') })).toContainElement(
      day,
    );
    const confirm = () => {
      fireEvent.click(screen.getByRole('button', { name: copy.renew }));
    };
    confirm();
    expect(await screen.findByText(copy.renewNeeded)).toBeVisible();
    fireEvent.change(day, { target: { value: '2020-01-01' } });
    confirm();
    expect(api.update).not.toHaveBeenCalled();
    fireEvent.change(day, { target: { value: '2099-03-01' } });
    confirm();
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, { validUntil: endOf('2099-03-01') });
    });
    expect(await screen.findByText(copy.status.active)).toBeVisible();
  });

  it('eliminar pide confirmar, y el cupón sale del catálogo', async () => {
    const api = fakeApi();
    mount(api);
    await choose('ENERO', copy.removeLabel('ENERO'));
    expect(await screen.findByText(copy.removeBody)).toBeVisible();
    // El menú no le quita el foco a la confirmación
    expect(screen.getByRole('alertdialog')).toHaveFocus();
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.removeConfirm }));
    await waitFor(() => {
      expect(api.remove).toHaveBeenCalledWith(C1);
    });
    expect(await screen.findByText(copy.removed('ENERO'))).toBeVisible();
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });
});

describe('editar un cupón', () => {
  it('manda solo lo que cambió y no deja tocar el código', async () => {
    const api = fakeApi([
      coupon({ scope: 'products', targetCount: 1, productIds: [P1], maxRedemptions: null }),
    ]);
    mount(api);
    await choose('ENERO', copy.editLabel('ENERO'));
    const form = await findEditForm('ENERO');
    expect(form.queryByLabelText(copy.form.code)).not.toBeInTheDocument();
    expect(form.getByLabelText(copy.form.value)).toHaveValue('15');
    expect(form.getByLabelText(copy.form.until)).toHaveValue('2099-02-01');
    typeInto(form, copy.form.value, '20');
    typeInto(form, copy.form.uses, '30');
    fireEvent.click(form.getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, {
        kind: 'percent',
        value: 20,
        maxRedemptions: 30,
      });
    });
    expect(await screen.findByText(copy.updated('ENERO'))).toBeVisible();
  });

  it('cambiar a qué aplica manda la lista completa', async () => {
    const api = fakeApi([coupon({ scope: 'products', targetCount: 1, productIds: [P1] })]);
    mount(api);
    await choose('ENERO', copy.editLabel('ENERO'));
    const form = await findEditForm('ENERO');
    openTargets(form);
    fireEvent.click(await form.findByRole('checkbox', { name: 'Curso Uno, Unidad de prueba' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Curso Uno' }));
    fireEvent.click(form.getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, {
        scope: 'subjects',
        productIds: [],
        subjectIds: [S1],
      });
    });
  });

  it('una fecha que ya pasó no estorba para cambiar lo demás, y sin cambios no llama a nadie', async () => {
    const api = fakeApi([coupon({ validUntil: '2020-01-05T06:00:00Z' })]);
    mount(api);
    const open = async () => {
      await choose('ENERO', copy.editLabel('ENERO'));
      await findEditForm('ENERO');
    };
    await open();
    fireEvent.click(editForm('ENERO').getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(
        screen.queryByRole('form', { name: copy.form.editTitle('ENERO') }),
      ).not.toBeInTheDocument();
    });
    expect(api.update).not.toHaveBeenCalled();
    await open();
    typeInto(editForm('ENERO'), copy.form.value, '30');
    fireEvent.click(editForm('ENERO').getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, { kind: 'percent', value: 30 });
    });
  });
});

describe('crear un cupón', () => {
  const mountEmpty = async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    openForm();
    return api;
  };

  it('manda lo que tecleó el admin, limpia el renglón y deja el catálogo al día', async () => {
    const api = await mountEmpty();
    const form = newForm();
    typeInto(form, copy.form.code, 'verano20');
    typeInto(form, copy.form.kind, 'percent');
    typeInto(form, copy.form.value, '20');
    typeInto(form, copy.form.uses, '100');
    typeInto(form, copy.form.until, '2099-03-01');
    pickAll(form);
    send();
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith({
        code: 'VERANO20',
        kind: 'percent',
        value: 20,
        validFrom: null,
        validUntil: endOf('2099-03-01'),
        maxRedemptions: 100,
        maxPerUser: 1,
        scope: 'all',
        productIds: [],
        subjectIds: [],
        note: null,
      });
    });
    expect(await screen.findByText(copy.form.created('VERANO20'))).toBeVisible();
    expect(await screen.findByText('VERANO20')).toBeVisible();
    // El formulario se cierra, y al abrirlo otra vez está limpio
    expect(screen.queryByRole('form', { name: copy.form.title })).not.toBeInTheDocument();
    openForm();
    expect(newForm().getByLabelText(copy.form.code)).toHaveValue('');
  });

  it('usos y vigencia vacíos son sin tope y sin fecha final, y el monto fijo acepta coma', async () => {
    const api = await mountEmpty();
    const form = newForm();
    typeInto(form, copy.form.code, 'MONTO');
    typeInto(form, copy.form.kind, 'fixed');
    typeInto(form, copy.form.value, '49,50');
    pickAll(form);
    send();
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'fixed',
          value: 49.5,
          validUntil: null,
          maxRedemptions: null,
        }),
      );
    });
  });

  it('aplica a lo marcado, y al marcar de un grupo los otros esperan', async () => {
    const api = await mountEmpty();
    const form = newForm();
    typeInto(form, copy.form.code, 'SOLOUNO');
    typeInto(form, copy.form.kind, 'percent');
    typeInto(form, copy.form.value, '10');
    send();
    expect(await screen.findByText(copy.form.errors.targets)).toBeVisible();
    expect(api.create).not.toHaveBeenCalled();
    openTargets(form);
    const loose = await form.findByRole('checkbox', { name: 'Curso Uno, Unidad de prueba' });
    expect(form.queryByRole('checkbox', { name: 'Curso Uno completo' })).not.toBeInTheDocument();
    fireEvent.click(loose);
    expect(form.getByRole('checkbox', { name: 'Curso Uno' })).toBeDisabled();
    expect(form.getByRole('checkbox', { name: copy.form.scopeAll })).toBeDisabled();
    send();
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'products', productIds: [P1], subjectIds: [] }),
      );
    });
  });

  it('un curso entero va por el curso', async () => {
    const api = await mountEmpty();
    const form = newForm();
    typeInto(form, copy.form.code, 'CURSOS');
    typeInto(form, copy.form.kind, 'percent');
    typeInto(form, copy.form.value, '10');
    openTargets(form);
    fireEvent.click(await form.findByRole('checkbox', { name: 'Curso Uno' }));
    send();
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'subjects', subjectIds: [S1], productIds: [] }),
      );
    });
  });

  it('si la lista de cursos no llega lo dice', async () => {
    const api = fakeApi([]);
    mount(api, () => Promise.resolve({ ok: false }));
    await screen.findByText(copy.empty);
    openForm();
    openTargets(newForm());
    expect(await screen.findByText(copy.form.targetsFailed)).toBeVisible();
  });

  it.each([
    ['código corto', { code: 'AB' }, copy.form.errors.code],
    ['sin tipo', { kind: '' }, copy.form.errors.kind],
    ['sin valor', { value: '' }, copy.form.errors.value],
    ['porcentaje de 100', { value: '100' }, copy.form.errors.valuePercent],
    ['usos en cero', { uses: '0' }, copy.form.errors.uses],
    ['una vigencia que ya pasó', { until: '2020-01-01' }, copy.form.errors.until],
  ])('no manda nada con %s y lo explica', async (_name, wrong, message) => {
    const api = await mountEmpty();
    const form = newForm();
    const values = { code: 'VALIDO', kind: 'percent', value: '10', uses: '', until: '', ...wrong };
    typeInto(form, copy.form.code, values.code);
    typeInto(form, copy.form.kind, values.kind);
    typeInto(form, copy.form.value, values.value);
    typeInto(form, copy.form.uses, values.uses);
    typeInto(form, copy.form.until, values.until);
    pickAll(form);
    send();
    expect(await screen.findByText(message)).toBeVisible();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('un código repetido o un mensaje de la base se dicen al admin', async () => {
    const api = await mountEmpty();
    api.create.mockResolvedValueOnce({ ok: false, reason: 'duplicate' }).mockResolvedValueOnce({
      ok: false,
      reason: 'invalid',
      message: 'El descuento no es válido',
    });
    const form = newForm();
    typeInto(form, copy.form.code, 'REPETIDO');
    typeInto(form, copy.form.kind, 'percent');
    typeInto(form, copy.form.value, '10');
    pickAll(form);
    send();
    expect(await screen.findByText(copy.form.errors.duplicate)).toBeVisible();
    send();
    expect(await screen.findByText('El descuento no es válido')).toBeVisible();
  });

  it('el renglón no trae ningún monto ni porcentaje al abrir', async () => {
    await mountEmpty();
    expect(newForm().getByLabelText(copy.form.value)).toHaveValue('');
    expect(newForm().getByLabelText(copy.form.kind)).toHaveValue('');
  });
});

describe('un cupón pedido desde otro panel', () => {
  it('el formulario nace con el código y el porcentaje, y lo demás lo pone el admin', () => {
    mount(fakeApi([]), targets, { panelTarget: { coupon: { code: 'eco25', percent: 25 } } });
    const form = newForm();
    expect(form.getByLabelText(copy.form.code)).toHaveValue('ECO25');
    expect(form.getByLabelText(copy.form.kind)).toHaveValue('percent');
    expect(form.getByLabelText(copy.form.value)).toHaveValue('25');
    expect(form.getByLabelText(copy.form.uses)).toHaveValue('');
    expect(form.getByLabelText(copy.form.until)).toHaveValue('');
  });

  it('ya cancelado, Crear cupón abre el formulario limpio', () => {
    mount(fakeApi([]), targets, { panelTarget: { coupon: { code: 'ECO25', percent: 25 } } });
    fireEvent.click(newForm().getByRole('button', { name: panelsLaneText.courseAdmin.cancel }));
    openForm();
    expect(newForm().getByLabelText(copy.form.code)).toHaveValue('');
    expect(newForm().getByLabelText(copy.form.value)).toHaveValue('');
  });

  it('sin porcentaje solo pone el código, y un estado raro no pone nada', () => {
    const first = mount(fakeApi([]), targets, {
      panelTarget: { coupon: { code: 'ECO25', percent: null } },
    });
    expect(newForm().getByLabelText(copy.form.code)).toHaveValue('ECO25');
    expect(newForm().getByLabelText(copy.form.kind)).toHaveValue('');
    expect(newForm().getByLabelText(copy.form.value)).toHaveValue('');
    first.unmount();
    mount(fakeApi([]), targets, { panelTarget: { coupon: { code: 7 } } });
    expect(screen.queryByRole('form', { name: copy.form.title })).not.toBeInTheDocument();
    openForm();
    expect(newForm().getByLabelText(copy.form.code)).toHaveValue('');
  });
});

describe('lo plegado de un cupón. Desde cuándo vale, usos por persona y nota', () => {
  const more = panelsLaneText.courseAdmin.couponExtras;
  const startOf = (day: string) => new Date(`${day}T00:00:00-06:00`).toISOString();
  const fill = (form: ReturnType<typeof newForm>) => {
    typeInto(form, copy.form.code, 'FUTURO');
    typeInto(form, copy.form.kind, 'percent');
    typeInto(form, copy.form.value, '10');
    pickAll(form);
  };

  it('al crear manda el día de inicio, los usos por persona y la nota, y luego los limpia', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    openForm();
    const form = newForm();
    expect(form.getByLabelText(more.perUser)).toHaveValue('1');
    fill(form);
    typeInto(form, copy.form.until, '2099-03-01');
    typeInto(form, more.from, '2099-01-15');
    typeInto(form, more.perUser, '2');
    typeInto(form, more.note, '  Campaña de prueba  ');
    send();
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'FUTURO',
          validFrom: startOf('2099-01-15'),
          validUntil: endOf('2099-03-01'),
          maxPerUser: 2,
          note: 'Campaña de prueba',
        }),
      );
    });
    await screen.findByText(copy.form.created('FUTURO'));
    openForm();
    expect(newForm().getByLabelText(more.from)).toHaveValue('');
    expect(newForm().getByLabelText(more.perUser)).toHaveValue('1');
    expect(newForm().getByLabelText(more.note)).toHaveValue('');
  });

  it('usos por persona que no son un entero mayor que cero no salen de aquí', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    openForm();
    const form = newForm();
    fill(form);
    typeInto(form, more.perUser, '0');
    send();
    expect(await form.findByText(more.errors.perUser)).toBeInTheDocument();
    // El apartado puede estar cerrado, así que también se dice abajo
    expect(form.getByText(more.errors.check)).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('un inicio después del último día se dice y no se manda', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    openForm();
    const form = newForm();
    fill(form);
    typeInto(form, copy.form.until, '2099-03-01');
    typeInto(form, more.from, '2099-03-02');
    send();
    expect(await form.findByText(more.errors.fromAfterUntil)).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('al editar manda solo lo que cambió de lo plegado', async () => {
    const api = fakeApi([coupon({ maxPerUser: 1, note: null })]);
    mount(api);
    await choose('ENERO', copy.editLabel('ENERO'));
    const form = await findEditForm('ENERO');
    expect(form.getByLabelText(more.from)).toHaveValue('2027-01-01');
    typeInto(form, more.perUser, '3');
    typeInto(form, more.note, 'Para egresados');
    fireEvent.click(form.getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, { maxPerUser: 3, note: 'Para egresados' });
    });
  });

  it('al editar, cambiar el día de inicio lo manda, y quitar la nota la manda vacía', async () => {
    const api = fakeApi([coupon({ note: 'Vieja' })]);
    mount(api);
    await choose('ENERO', copy.editLabel('ENERO'));
    const form = await findEditForm('ENERO');
    typeInto(form, more.from, '2027-01-05');
    typeInto(form, more.note, '');
    fireEvent.click(form.getByRole('button', { name: copy.form.save }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(C1, {
        validFrom: startOf('2027-01-05'),
        note: null,
      });
    });
  });
});
