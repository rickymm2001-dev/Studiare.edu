// @vitest-environment jsdom
// Piezas de la página de clase que se prueban solas. La invitación que va en el lugar del video de una clase de
// muestra sin sesión, que regresa a la misma clase después de crear la cuenta o de entrar, y la compra de la clase sola
// desde la clase con candado, que con el carrito prendido pasa por el carrito (cupón y créditos)
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import { addToCart, readCart, removeFromCart, resetCartMemory } from '@/data/commerce/cartStore';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { resolveLesson, type LessonPage } from '../store/lessonView';
import { lessonPath } from '../store/paths';
import { CATALOG, IDS, NOW, TEST_PRICES } from '../store/testFixtures';
import { LessonHeader, LessonPurchase, SampleSignedOut } from './LessonPieces';

afterEach(() => {
  cleanup();
  useCloud.getState().set({ status: 'off' });
});

const text = contentLaneText.lesson;

function pageOf(lessonId: string): LessonPage {
  const resolved = resolveLesson(
    lessonId,
    {
      courses: { ok: false, reason: 'unauthorized' },
      catalog: { ok: true, catalog: CATALOG },
      access: { ok: false, reason: 'unauthorized' },
    },
    NOW,
  );
  if (resolved.kind !== 'ready') throw new Error('La clase de prueba no se armó');
  return resolved.page;
}

function Arrived({ label }: { label: string }) {
  const state = useLocation().state as { from?: string } | null;
  return (
    <p>
      {label} y regresa a {state?.from}
    </p>
  );
}

const renderInvite = () =>
  render(
    <MemoryRouter initialEntries={[lessonPath(IDS.lesson1)]}>
      <Routes>
        <Route path="/clase/:lessonId" element={<SampleSignedOut page={pageOf(IDS.lesson1)} />} />
        <Route path="/acceso/registro" element={<Arrived label="Registro" />} />
        <Route path="/acceso/entrar" element={<Arrived label="Entrar" />} />
      </Routes>
    </MemoryRouter>,
  );

describe('LessonHeader con la barra de la vista', () => {
  const header = (canWatch: boolean) => {
    const node = document.body.appendChild(document.createElement('div'));
    const view = render(
      <MemoryRouter>
        <ViewBarSlotContext value={{ node }}>
          <LessonHeader
            page={{ ...pageOf(IDS.lesson2), canWatch }}
            tools={<button type="button">Enfoque</button>}
          />
        </ViewBarSlotContext>
      </MemoryRouter>,
    );
    return { bar: within(node), rest: within(view.container) };
  };

  it('con acceso el título y los controles van juntos en la barra, sin otro renglón', () => {
    const { bar, rest } = header(true);
    expect(bar.getByRole('heading', { level: 1 })).toBeVisible();
    expect(bar.getByRole('button', { name: 'Enfoque' })).toBeVisible();
    expect(rest.queryByRole('button')).toBeNull();
    expect(rest.queryByRole('navigation')).toBeNull();
  });

  it('sin acceso los controles se quedan en su renglón', () => {
    const { bar, rest } = header(false);
    expect(bar.getByRole('heading', { level: 1 })).toBeVisible();
    expect(rest.getByRole('button', { name: 'Enfoque' })).toBeVisible();
  });
});

describe('SampleSignedOut', () => {
  it('dice que la cuenta es gratis y que no hay que comprar', () => {
    renderInvite();
    expect(screen.getByRole('heading', { name: text.sampleSignedOut.title })).toBeVisible();
    expect(screen.getByText(text.sampleSignedOut.body)).toBeVisible();
  });

  it('Crear cuenta regresa a la misma clase', async () => {
    renderInvite();
    fireEvent.click(screen.getByRole('link', { name: text.sampleSignedOut.signUp }));
    expect(
      await screen.findByText(`Registro y regresa a ${lessonPath(IDS.lesson1)}`),
    ).toBeVisible();
  });

  it('Entrar regresa a la misma clase', async () => {
    renderInvite();
    fireEvent.click(screen.getByRole('link', { name: text.sampleSignedOut.signIn }));
    expect(await screen.findByText(`Entrar y regresa a ${lessonPath(IDS.lesson1)}`)).toBeVisible();
  });
});

describe('LessonPurchase', () => {
  const cart = t.lanes.cart;
  const purchase = t.lanes.commerce.purchase;
  // La clase dos se vende sola y su unidad y su curso también
  const page = () => pageOf(IDS.lesson2);
  const renderPurchase = (cartEnabled: boolean) =>
    render(
      <MemoryRouter>
        <LessonPurchase page={page()} cartEnabled={cartEnabled} />
      </MemoryRouter>,
    );
  const region = () => screen.getByRole('region', { name: purchase.regionLabel });

  beforeEach(() => {
    localStorage.clear();
    resetCartMemory();
    useCloud.getState().set({ status: 'off' });
  });

  it('con el carrito prendido la clase sola se agrega al carrito, sin la compra directa', () => {
    renderPurchase(true);
    expect(region()).toHaveAttribute('data-lesson-cart-buy');
    expect(within(region()).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    expect(within(region()).getByText(text.cartIntro, { exact: false })).toBeVisible();
    expect(screen.queryByRole('button', { name: purchase.submit })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: cart.add.add }));
    expect(readCart()).toEqual([IDS.lessonProduct]);
    const link = screen.getByRole('link', { name: cart.add.inCart });
    expect(link).toHaveAttribute('href', cart.paths.cart);
    expect(link).toHaveFocus();
    expect(screen.getByText(cart.add.listed)).toBeVisible();
  });

  it('una clase que ya está en el carrito dice En tu carrito y se quita ahí mismo', () => {
    addToCart(IDS.lessonProduct);
    renderPurchase(true);
    expect(screen.queryByRole('button', { name: cart.add.add })).toBeNull();
    expect(screen.getByText(cart.add.listed)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: cart.screen.removeLabel('Clase dos') }));
    expect(readCart()).toEqual([]);
    expect(screen.getByRole('button', { name: cart.add.add })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(cart.screen.removed('Clase dos'));
  });

  it('con el curso completo en el carrito la clase ya va incluida y no se ofrece agregarla', () => {
    addToCart(IDS.subjectProduct);
    renderPurchase(true);
    expect(screen.queryByRole('button', { name: cart.add.add })).toBeNull();
    expect(within(region()).getByText(courseDetailLaneText.units.inCourse)).toBeVisible();
    expect(document.querySelector('[data-covered-by]')).toHaveAttribute(
      'data-covered-by',
      'course',
    );
    expect(screen.getByRole('link', { name: cart.add.inCart })).toHaveAttribute(
      'href',
      cart.paths.cart,
    );
    // Ya no invita a agregarla, y el precio de la clase sigue a la vista
    expect(screen.queryByText(text.cartIntro, { exact: false })).toBeNull();
    expect(within(region()).getByText(t.billing.price(TEST_PRICES.lesson))).toBeVisible();
    expect(readCart()).toEqual([IDS.subjectProduct]);
  });

  it('con la unidad en el carrito dice que va incluida en la unidad', () => {
    addToCart(IDS.blockProduct);
    renderPurchase(true);
    expect(screen.queryByRole('button', { name: cart.add.add })).toBeNull();
    expect(within(region()).getByText(courseDetailLaneText.units.inUnit)).toBeVisible();
    expect(screen.queryByText(courseDetailLaneText.units.inCourse)).toBeNull();
  });

  it('con la unidad y el curso en el carrito manda el curso, como en la ficha', () => {
    addToCart(IDS.blockProduct);
    addToCart(IDS.subjectProduct);
    renderPurchase(true);
    expect(within(region()).getByText(courseDetailLaneText.units.inCourse)).toBeVisible();
    expect(screen.queryByText(courseDetailLaneText.units.inUnit)).toBeNull();
  });

  it('compara los ids sin importar mayúsculas', () => {
    // Un id con letras, porque los de testFixtures son solo números y toUpperCase no les cambia nada
    const mixed = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAA1';
    expect(mixed).not.toBe(mixed.toLowerCase());
    // El carrito lo guarda en minúsculas y la página lo trae en mayúsculas
    addToCart(mixed);
    expect(readCart()).toEqual([mixed.toLowerCase()]);
    const base = page();
    if (!base.subjectOffer) throw new Error('La clase de prueba trae curso a la venta');
    const upper: LessonPage = {
      ...base,
      subjectOffer: { ...base.subjectOffer, productId: mixed },
    };
    render(
      <MemoryRouter>
        <LessonPurchase page={upper} cartEnabled />
      </MemoryRouter>,
    );
    expect(within(region()).getByText(courseDetailLaneText.units.inCourse)).toBeVisible();
  });

  it('si la unidad sale del carrito vuelve Agregar al carrito', () => {
    addToCart(IDS.blockProduct);
    renderPurchase(true);
    expect(screen.queryByRole('button', { name: cart.add.add })).toBeNull();
    act(() => {
      removeFromCart(IDS.blockProduct);
    });
    expect(screen.getByRole('button', { name: cart.add.add })).toBeVisible();
    expect(screen.queryByText(courseDetailLaneText.units.inUnit)).toBeNull();
    expect(within(region()).getByText(text.cartIntro, { exact: false })).toBeVisible();
  });

  it('con el carrito apagado queda la compra directa de siempre', () => {
    renderPurchase(false);
    // Es PurchasePanel. Sus formas de pago dependen de otras banderas y aquí no importan
    expect(region()).toBeVisible();
    expect(document.querySelector('[data-lesson-cart-buy]')).toBeNull();
    expect(screen.queryByText(text.cartIntro, { exact: false })).toBeNull();
    expect(screen.queryByRole('button', { name: cart.add.add })).toBeNull();
  });

  it('con o sin carrito el botón Ver el curso sigue debajo de la compra', () => {
    for (const cartEnabled of [true, false]) {
      const { unmount } = renderPurchase(cartEnabled);
      expect(screen.getByRole('link', { name: text.seeCourse })).toBeVisible();
      unmount();
    }
  });
});
