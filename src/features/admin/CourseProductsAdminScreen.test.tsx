// @vitest-environment jsdom
// Productos y precios (D2). Lista con precio vigente, crear un producto, cambiar un precio con confirmación y
// que el precio sale de lo que teclea el admin. Los montos de estas pruebas son valores de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { CourseProductsAdminScreen } from './CourseProductsAdminScreen';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';
const AT = '2027-03-10T12:00:00.000Z';

const PRODUCT = (patch: object = {}) => ({
  productId: P1,
  kind: 'subject',
  plan: null,
  targetId: S1,
  title: 'Anatomía',
  contextTitle: null,
  accessMonths: 6,
  visible: true,
  createdAt: AT,
  prices: [{ id: P2, amountMxn: 1.11, billing: 'one_time', validFrom: AT, stripePriceId: null }],
  ...patch,
});

describe('CourseProductsAdminScreen', () => {
  it('lista productos con precio vigente, meses y visibilidad, y los planes por su nombre', async () => {
    const api = fakeApi({
      listProducts: () =>
        Promise.resolve(
          ok([
            PRODUCT(),
            PRODUCT({ productId: P2, prices: [], visible: false, title: 'Sin precio aún' }),
            PRODUCT({
              productId: 'p3',
              kind: 'plan',
              plan: 'pro',
              title: null,
              accessMonths: null,
              prices: [
                {
                  id: 'a',
                  amountMxn: 2.22,
                  billing: 'month',
                  validFrom: AT,
                  stripePriceId: 'price_x',
                },
                {
                  id: 'b',
                  amountMxn: 3.33,
                  billing: 'year',
                  validFrom: AT,
                  stripePriceId: 'price_y',
                },
              ],
            }),
          ]),
        ),
    });
    render(<CourseProductsAdminScreen api={api} />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Anatomía')).toBeInTheDocument();
    expect(within(table).getAllByText('Materia').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('6 meses').length).toBeGreaterThan(0);
    expect(within(table).getByText('Sin precio')).toBeInTheDocument();
    expect(within(table).getByText('Ultra')).toBeInTheDocument();
    expect(within(table).getByText(/2\.22 mensual/)).toBeInTheDocument();
    expect(within(table).getByText(/3\.33 anual/)).toBeInTheDocument();
    expect(within(table).getByText('Sigue a la suscripción')).toBeInTheDocument();
  });

  it('en el teléfono cada producto es una tarjeta con el tipo aparte y su botón a la vista', async () => {
    stubViewport('narrow');
    const api = fakeApi({
      listProducts: () =>
        Promise.resolve(ok([PRODUCT({ kind: 'block', title: 'Bloque de prueba A' })])),
    });
    render(<CourseProductsAdminScreen api={api} />);
    const list = await screen.findByRole('list', { name: 'Productos y precios' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByText('Bloque de prueba A')).toBeInTheDocument();
    expect(within(list).queryByText('Bloque Bloque de prueba A')).not.toBeInTheDocument();
    expect(
      within(list).getByRole('button', { name: 'Cambiar Bloque de prueba A' }),
    ).toBeInTheDocument();
  });

  it('un precio inválido no se manda ni pide confirmar', async () => {
    const api = fakeApi({ listProducts: () => Promise.resolve(ok([PRODUCT()])) });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    await user.type(screen.getByLabelText('Precio en pesos con IVA'), '0');
    await user.click(screen.getByRole('button', { name: 'Agregar precio' }));
    expect(await screen.findByText(/Escribe un monto mayor a cero/)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.setProductPrice).not.toHaveBeenCalled();
  });

  it('cambiar el precio muestra el anterior y el nuevo, y solo llama al confirmar con lo tecleado', async () => {
    const api = fakeApi({ listProducts: () => Promise.resolve(ok([PRODUCT()])) });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    await user.type(screen.getByLabelText('Precio en pesos con IVA'), '2,50');
    await user.click(screen.getByRole('button', { name: 'Agregar precio' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('1.11');
    expect(dialog).toHaveTextContent('2.50');
    expect(api.setProductPrice).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, cambiar precio' }));
    await waitFor(() => {
      expect(api.setProductPrice).toHaveBeenCalledTimes(1);
    });
    expect(api.setProductPrice).toHaveBeenCalledWith({
      productId: P1,
      amountMxn: 2.5,
      billing: 'one_time',
      stripePriceId: null,
    });
    expect(await screen.findByText('El precio nuevo quedó vigente.')).toBeInTheDocument();
  });

  it('Cancelar no cambia nada y un error del servidor se muestra en la confirmación', async () => {
    const api = fakeApi({
      listProducts: () => Promise.resolve(ok([PRODUCT()])),
      setProductPrice: () => Promise.resolve(fail('invalid', 'Ya hay un precio que empieza ahora')),
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    await user.type(screen.getByLabelText('Precio en pesos con IVA'), '4');
    await user.click(screen.getByRole('button', { name: 'Agregar precio' }));
    let dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Agregar precio' }));
    dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Sí, cambiar precio' }));
    expect(
      await within(dialog).findByText('Ya hay un precio que empieza ahora'),
    ).toBeInTheDocument();
  });

  it('un plan no ofrece poner precio y dice que se configura después', async () => {
    const api = fakeApi({
      listProducts: () =>
        Promise.resolve(
          ok([
            PRODUCT({ kind: 'plan', plan: 'plus', title: null, accessMonths: null, prices: [] }),
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Pro' }));
    expect(
      screen.getByText('Los precios de los planes se configuran después.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar precio' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Price de Stripe')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tipo de cobro')).not.toBeInTheDocument();
    expect(api.setProductPrice).not.toHaveBeenCalled();
  });

  it('guarda los meses de acceso y la visibilidad, y rechaza meses fuera de rango', async () => {
    const api = fakeApi({ listProducts: () => Promise.resolve(ok([PRODUCT({ visible: false })])) });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    const months = screen.getAllByLabelText('Meses de acceso').at(0) as HTMLElement;
    await user.clear(months);
    await user.type(months, '40');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Escribe un número de 1 a 36.')).toBeInTheDocument();
    expect(api.updateProduct).not.toHaveBeenCalled();
    await user.clear(months);
    await user.type(months, '12');
    await user.click(screen.getByLabelText('Mostrar en la tienda'));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => {
      expect(api.updateProduct).toHaveBeenCalledWith({
        productId: P1,
        accessMonths: 12,
        visible: true,
      });
    });
  });

  it('mientras guarda los ajustes el botón dice Guardando y no se pulsa otra vez', async () => {
    let finish: () => void = () => undefined;
    const api = fakeApi({
      listProducts: () => Promise.resolve(ok([PRODUCT({ visible: false })])),
      updateProduct: vi.fn(
        () =>
          new Promise((resolve) => {
            finish = () => {
              resolve(ok(true));
            };
          }),
      ),
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const busy = await screen.findByRole('button', { name: 'Guardando' });
    expect(busy).toBeDisabled();
    finish();
    expect(await screen.findByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
  });

  it('muestra la historia de precios con el vigente marcado', async () => {
    const api = fakeApi({
      listProducts: () => Promise.resolve(ok([PRODUCT()])),
      listPriceHistory: () =>
        Promise.resolve(
          ok([
            {
              id: 'a',
              amountMxn: 2.5,
              billing: 'one_time',
              stripePriceId: null,
              validFrom: AT,
              createdBy: null,
              isCurrent: true,
            },
            {
              id: 'b',
              amountMxn: 1.11,
              billing: 'one_time',
              stripePriceId: null,
              validFrom: '2027-01-01T12:00:00.000Z',
              createdBy: null,
              isCurrent: false,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Cambiar Materia Anatomía' }));
    const history = await screen.findByRole('region', { name: 'Historia de precios' });
    expect(await within(history).findAllByRole('listitem')).toHaveLength(2);
    expect(within(history).getAllByText('Vigente')).toHaveLength(1);
  });

  it('crea el producto de una materia con sus meses de acceso', async () => {
    const api = fakeApi({
      listSubjects: () =>
        Promise.resolve(
          ok([
            {
              id: S1,
              title: 'Anatomía',
              status: 'published',
              instructorId: null,
              instructorAlias: null,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    expect(await screen.findByText('Todavía no hay productos.')).toBeInTheDocument();
    await user.selectOptions(await screen.findByLabelText('Materia'), S1);
    await user.click(screen.getByRole('button', { name: 'Crear producto' }));
    expect(await screen.findByText('Escribe un número de 1 a 36.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Meses de acceso'), '6');
    await user.click(screen.getByRole('button', { name: 'Crear producto' }));
    await waitFor(() => {
      expect(api.createProduct).toHaveBeenCalledWith({
        kind: 'subject',
        targetId: S1,
        accessMonths: 6,
      });
    });
    expect(await screen.findByText(/El producto quedó creado/)).toBeInTheDocument();
  });

  it('dice la falla de la lista y la reintenta', async () => {
    let calls = 0;
    const api = fakeApi({
      listProducts: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('unknown') : ok([PRODUCT()]));
      },
    });
    const user = userEvent.setup();
    render(<CourseProductsAdminScreen api={api} />);
    expect(await screen.findByText(/No se pudo completar/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
