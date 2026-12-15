// @vitest-environment jsdom
// El panel de cupones del admin. Los montos y porcentajes los teclea la prueba, como los teclearía el admin. La base se
// simula con un objeto en memoria
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { Coupon, CouponsApi, NewCoupon } from '@/data/commerce/couponsAdmin';
import { t } from '@/i18n/es-MX';
import { CouponsAdminScreen } from './CouponsAdminScreen';
import type { LoadTargets } from './CouponForm';

afterEach(cleanup);

const copy = t.lanes.cart.admin;
const P1 = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
const S1 = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e91';
const NOW = Date.parse('2027-01-10T12:00:00Z');

const coupon = (patch: Partial<Coupon> = {}): Coupon => ({
  id: '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e01',
  code: 'ENERO',
  kind: 'percent',
  value: 15,
  validFrom: '2027-01-01T06:00:00Z',
  validUntil: '2027-02-01T06:00:00Z',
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
  ...patch,
});

function fakeApi(rows: Coupon[] = [coupon()]) {
  const state = { rows: [...rows] };
  const api: CouponsApi = {
    list: vi.fn(() => Promise.resolve({ ok: true as const, value: [...state.rows] })),
    create: vi.fn((input: NewCoupon) => {
      state.rows.push(
        coupon({
          id: '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e02',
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
      return Promise.resolve({ ok: true as const, value: '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e02' });
    }),
    update: vi.fn((id: string, patch: Partial<Coupon>) => {
      state.rows = state.rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
      return Promise.resolve({ ok: true as const, value: true });
    }),
  };
  return api;
}

const targets: LoadTargets = () =>
  Promise.resolve({
    ok: true,
    targets: {
      products: [{ id: P1, title: 'Materia Uno, Curso de prueba' }],
      subjects: [{ id: S1, title: 'Materia Uno' }],
    },
  });

const mount = (api: CouponsApi) =>
  render(<CouponsAdminScreen api={api} loadTargets={targets} now={() => NOW} />);

const typeInto = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
};

describe('lista de cupones', () => {
  it('muestra el código, el descuento, los usos pagados, en espera y fuera del tope, y lo descontado', async () => {
    mount(fakeApi());
    expect(await screen.findByText('ENERO')).toBeVisible();
    expect(screen.getByText(copy.percentOf('15'))).toBeVisible();
    expect(screen.getByText(copy.uses.paid(12, 50))).toBeVisible();
    expect(screen.getByText(copy.uses.pending(2))).toBeVisible();
    expect(screen.getByText(copy.uses.overLimit(1))).toBeVisible();
    expect(screen.getByText(copy.uses.given(formatMxn(345.5)))).toBeVisible();
    expect(screen.getByText(copy.status.active)).toBeVisible();
  });

  it('un cupón de monto fijo muestra pesos, y uno con fecha pasada sale vencido', async () => {
    mount(
      fakeApi([
        coupon({ kind: 'fixed', value: 80, validUntil: '2027-01-05T06:00:00Z', code: 'FIJO80' }),
      ]),
    );
    expect(await screen.findByText(formatMxn(80))).toBeVisible();
    expect(screen.getByText(copy.status.ended)).toBeVisible();
  });

  it('sin cupones lo dice', async () => {
    mount(fakeApi([]));
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('un fallo de la lectura se dice y se puede reintentar', async () => {
    const api = fakeApi();
    (api.list as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue({ ok: true, value: [coupon()] });
    mount(api);
    expect(await screen.findByText(copy.failed.network)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText('ENERO')).toBeVisible();
  });

  it('apaga y vuelve a activar un cupón', async () => {
    const api = fakeApi();
    mount(api);
    fireEvent.click(await screen.findByRole('button', { name: copy.deactivateLabel('ENERO') }));
    await waitFor(() => {
      expect(api.update).toHaveBeenCalledWith(coupon().id, { active: false });
    });
    expect(await screen.findByText(copy.updated('ENERO'))).toBeVisible();
    expect(await screen.findByText(copy.status.inactive)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.activateLabel('ENERO') }));
    await waitFor(() => {
      expect(api.update).toHaveBeenLastCalledWith(coupon().id, { active: true });
    });
  });

  it('si el servidor rechaza el cambio muestra su mensaje', async () => {
    const api = fakeApi();
    (api.update as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      reason: 'invalid',
      message: 'El cambio no es válido',
    });
    mount(api);
    fireEvent.click(await screen.findByRole('button', { name: copy.deactivateLabel('ENERO') }));
    expect(await screen.findByText('El cambio no es válido')).toBeVisible();
  });
});

describe('crear un cupón', () => {
  it('manda lo que tecleó el admin y deja la lista al día', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    typeInto(copy.form.code, 'verano-20');
    typeInto(copy.form.value, '20');
    typeInto(copy.form.maxRedemptions, '100');
    typeInto(copy.form.maxPerUser, '2');
    typeInto(copy.form.validUntil, '2027-03-01');
    typeInto(copy.form.note, 'Para la campaña');
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    await waitFor(() => {
      expect(api.create).toHaveBeenCalled();
    });
    expect(api.create).toHaveBeenCalledWith({
      code: 'VERANO-20',
      kind: 'percent',
      value: 20,
      validFrom: null,
      validUntil: new Date('2027-03-01T23:59:59-06:00').toISOString(),
      maxRedemptions: 100,
      maxPerUser: 2,
      scope: 'all',
      productIds: [],
      subjectIds: [],
      note: 'Para la campaña',
    });
    expect(await screen.findByText(copy.form.created('VERANO-20'))).toBeVisible();
    expect(await screen.findByText('VERANO-20')).toBeVisible();
  });

  it('con monto fijo acepta centavos con coma', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    fireEvent.change(screen.getByLabelText(copy.form.kind), { target: { value: 'fixed' } });
    typeInto(copy.form.code, 'MONTO');
    typeInto(copy.form.value, '49,50');
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'fixed', value: 49.5 }),
      );
    });
  });

  it('con alcance de productos pide elegir y manda los elegidos', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    typeInto(copy.form.code, 'SOLOUNO');
    typeInto(copy.form.value, '10');
    fireEvent.change(screen.getByLabelText(copy.form.scope), { target: { value: 'products' } });
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText(copy.form.errors.targets)).toBeVisible();
    expect(api.create).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Materia Uno, Curso de prueba' }));
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'products', productIds: [P1], subjectIds: [] }),
      );
    });
  });

  it('con alcance de materias manda las materias', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    typeInto(copy.form.code, 'MATERIAS');
    typeInto(copy.form.value, '10');
    fireEvent.change(screen.getByLabelText(copy.form.scope), { target: { value: 'subjects' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Materia Uno' }));
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    await waitFor(() => {
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'subjects', subjectIds: [S1], productIds: [] }),
      );
    });
  });

  it('vigencia, topes y alcance van plegados, y se abren solos si algo de ahí está mal', async () => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    const options = () =>
      screen.getByText(copy.form.moreTitle, { selector: 'summary span' }).closest('details');
    expect(options()).not.toHaveAttribute('open');
    expect(screen.getByLabelText(copy.form.maxPerUser)).not.toBeVisible();
    // Un error de lo que ya está a la vista no abre nada
    typeInto(copy.form.code, 'VALIDO');
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText(copy.form.errors.value)).toBeVisible();
    expect(options()).not.toHaveAttribute('open');
    typeInto(copy.form.value, '10');
    typeInto(copy.form.maxPerUser, '0');
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText(copy.form.errors.maxPerUser)).toBeVisible();
    expect(options()).toHaveAttribute('open');
    expect(screen.getByLabelText(copy.form.maxPerUser)).toHaveValue('0');
    expect(api.create).not.toHaveBeenCalled();
  });

  it.each([
    [
      'código corto',
      () => {
        typeInto(copy.form.code, 'AB');
        typeInto(copy.form.value, '10');
      },
      copy.form.errors.code,
    ],
    [
      'sin valor',
      () => {
        typeInto(copy.form.code, 'VALIDO');
      },
      copy.form.errors.value,
    ],
    [
      'porcentaje de 100',
      () => {
        typeInto(copy.form.code, 'VALIDO');
        typeInto(copy.form.value, '100');
      },
      copy.form.errors.valuePercent,
    ],
    [
      'fecha final antes de la inicial',
      () => {
        typeInto(copy.form.code, 'VALIDO');
        typeInto(copy.form.value, '10');
        typeInto(copy.form.validFrom, '2027-03-01');
        typeInto(copy.form.validUntil, '2027-02-01');
      },
      copy.form.errors.dates,
    ],
    [
      'tope total en cero',
      () => {
        typeInto(copy.form.code, 'VALIDO');
        typeInto(copy.form.value, '10');
        typeInto(copy.form.maxRedemptions, '0');
      },
      copy.form.errors.maxRedemptions,
    ],
  ])('no manda nada con %s y lo explica', async (_name, fillIn, message) => {
    const api = fakeApi([]);
    mount(api);
    await screen.findByText(copy.empty);
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText(message)).toBeVisible();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('un código repetido o un mensaje de la base se dicen al admin', async () => {
    const api = fakeApi([]);
    (api.create as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: false, reason: 'duplicate' })
      .mockResolvedValueOnce({
        ok: false,
        reason: 'invalid',
        message: 'El descuento no es válido',
      });
    mount(api);
    await screen.findByText(copy.empty);
    typeInto(copy.form.code, 'REPETIDO');
    typeInto(copy.form.value, '10');
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByRole('alert', { name: '' })).toBeDefined();
    expect(await screen.findByText(copy.form.errors.duplicate)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText('El descuento no es válido')).toBeVisible();
  });

  it('el panel no trae ningún monto ni porcentaje de cupón en su estado inicial', async () => {
    mount(fakeApi([]));
    await screen.findByText(copy.empty);
    const form = screen.getByRole('heading', { name: copy.form.title }).closest('section');
    expect(form).not.toBeNull();
    expect(
      within(form as HTMLElement).getByLabelText(new RegExp(`^${copy.form.value}`)),
    ).toHaveValue('');
  });
});
