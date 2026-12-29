// @vitest-environment jsdom
// La barra de pestañas cuando no cabe. Dice en data-overflow hacia qué lado quedan pestañas fuera de la vista y trae a
// la vista la pestaña elegida, recorriendo solo la barra. jsdom no mide nada, así que las medidas se simulan con las de
// la clase en un teléfono de 360 px, con 20 px de relleno a cada lado y 4 px entre pestañas
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tabs, type TabItem } from './Tabs';

type Id = 'notes' | 'cards' | 'doubts' | 'quiz' | 'materials' | 'syllabus';

const SECTIONS: { id: Id; label: string; width: number }[] = [
  { id: 'notes', label: 'Apuntes', width: 78 },
  { id: 'cards', label: 'Tarjetas', width: 78 },
  { id: 'doubts', label: 'Mis dudas', width: 89 },
  { id: 'quiz', label: 'Cuestionario', width: 104 },
  { id: 'materials', label: 'Materiales', width: 91 },
  { id: 'syllabus', label: 'Temario', width: 78 },
];
const PAD = 20;
const GAP = 4;
const PHONE = 360;
/** Todo lo que mide la barra por dentro, 578 px */
const CONTENT =
  2 * PAD + SECTIONS.reduce((sum, item) => sum + item.width, 0) + GAP * (SECTIONS.length - 1);

const TABS: TabItem<Id>[] = SECTIONS.map(({ id, label }) => ({
  id,
  label,
  panel: <p>{`Panel de ${label}`}</p>,
}));

function Host({ initial = 'notes' }: { initial?: Id }) {
  const [active, setActive] = useState<Id>(initial);
  return (
    <Tabs label="Secciones" idPrefix="prueba" tabs={TABS} active={active} onChange={setActive} />
  );
}

/** Dónde empieza cada pestaña dentro de la barra, sin recorrer */
function startOf(id: string): number {
  let x = PAD;
  for (const item of SECTIONS) {
    if (`prueba-tab-${item.id}` === id) return x;
    x += item.width + GAP;
  }
  return 0;
}

const widthOf = (id: string) => SECTIONS.find((item) => `prueba-tab-${item.id}` === id)?.width ?? 0;

const edges = (left: number, right: number) =>
  ({
    left,
    right,
    x: left,
    y: 0,
    top: 0,
    bottom: 44,
    width: right - left,
    height: 44,
    toJSON: () => ({}),
  }) as DOMRect;

const SCROLL_LEFT = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');

/** La barra mide `view` px de ancho. El recorrido se guarda por elemento y no pasa del final, como en un navegador */
function layout(view: number) {
  const max = Math.max(CONTENT - view, 0);
  const scrolled = new WeakMap<Element, number>();
  Object.defineProperty(Element.prototype, 'scrollLeft', {
    configurable: true,
    get(this: Element) {
      return scrolled.get(this) ?? 0;
    },
    set(this: Element, value: number) {
      scrolled.set(this, Math.min(Math.max(value, 0), max));
    },
  });
  const isList = (element: Element) => element.getAttribute('role') === 'tablist';
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return isList(this) ? view : 0;
  });
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return isList(this) ? Math.max(CONTENT, view) : 0;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (isList(this)) return edges(0, view);
    if (this.getAttribute('role') === 'tab' && this.parentElement) {
      const left = startOf(this.id) - this.parentElement.scrollLeft;
      return edges(left, left + widthOf(this.id));
    }
    return edges(0, 0);
  });
}

/** El margen que la barra pide a cada lado (su scroll-padding), como lesson.css en el teléfono */
function scrollPadding(px: number) {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = real(element, pseudo);
    if (element.getAttribute('role') !== 'tablist') return style;
    return new Proxy(style, {
      get(target, key) {
        if (key === 'scrollPaddingLeft' || key === 'scrollPaddingRight') return `${String(px)}px`;
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
      },
    });
  });
}

const list = () => screen.getByRole('tablist', { name: 'Secciones' });
const tab = (name: string) => screen.getByRole('tab', { name });

afterEach(() => {
  if (SCROLL_LEFT) Object.defineProperty(Element.prototype, 'scrollLeft', SCROLL_LEFT);
});

describe('Tabs que no caben', () => {
  beforeEach(() => {
    layout(PHONE);
  });

  it('dice hacia qué lado quedan pestañas fuera de la vista mientras se recorre', () => {
    render(<Host />);
    expect(list()).toHaveAttribute('data-overflow', 'end');
    list().scrollLeft = 100;
    fireEvent.scroll(list());
    expect(list()).toHaveAttribute('data-overflow', 'both');
    list().scrollLeft = CONTENT;
    fireEvent.scroll(list());
    expect(list()).toHaveAttribute('data-overflow', 'start');
    list().scrollLeft = 0;
    fireEvent.scroll(list());
    expect(list()).toHaveAttribute('data-overflow', 'end');
  });

  it('al tocar una pestaña cortada en la orilla la barra se recorre hasta que se ve entera', () => {
    render(<Host />);
    const scrollPage = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    // Cuestionario va de 277 a 381 y la barra termina en 360
    fireEvent.click(tab('Cuestionario'));
    expect(tab('Cuestionario')).toHaveAttribute('aria-selected', 'true');
    expect(list().scrollLeft).toBe(21);
    // Una pestaña que ya se ve no mueve la barra
    fireEvent.click(tab('Mis dudas'));
    expect(list().scrollLeft).toBe(21);
    // Solo se recorre la barra, la página no se mueve
    expect(scrollPage).not.toHaveBeenCalled();
  });

  it('con el margen de la barra la pestaña queda entera a la vista y asoma la vecina', () => {
    scrollPadding(40);
    render(<Host />);
    fireEvent.click(tab('Cuestionario'));
    expect(list().scrollLeft).toBe(61);
    // Hacia atrás también deja el margen. Desde el final, Mis dudas queda a 40 px de la orilla de la barra
    fireEvent.click(tab('Temario'));
    expect(list().scrollLeft).toBe(CONTENT - PHONE);
    fireEvent.click(tab('Mis dudas'));
    expect(list().scrollLeft).toBe(144);
  });

  it('con el teclado, Fin lleva la barra hasta el final e Inicio de regreso al principio', () => {
    render(<Host />);
    tab('Apuntes').focus();
    fireEvent.keyDown(tab('Apuntes'), { key: 'End' });
    expect(tab('Temario')).toHaveAttribute('aria-selected', 'true');
    expect(list().scrollLeft).toBe(CONTENT - PHONE);
    fireEvent.keyDown(tab('Temario'), { key: 'Home' });
    expect(tab('Apuntes')).toHaveAttribute('aria-selected', 'true');
    expect(list().scrollLeft).toBe(0);
    // Con la flecha a la izquierda desde la primera se llega a la última, también a la vista
    fireEvent.keyDown(tab('Apuntes'), { key: 'ArrowLeft' });
    expect(list().scrollLeft).toBe(CONTENT - PHONE);
  });

  it('si la barra abre en una pestaña de en medio, esa pestaña ya está a la vista', () => {
    render(<Host initial="materials" />);
    expect(tab('Materiales')).toHaveAttribute('aria-selected', 'true');
    // Materiales va de 385 a 476 sin recorrer
    expect(list().scrollLeft).toBe(116);
  });
});

describe('Tabs que caben', () => {
  it('no marca ningún lado ni recorre la barra', () => {
    layout(800);
    render(<Host />);
    expect(list()).not.toHaveAttribute('data-overflow');
    fireEvent.click(tab('Temario'));
    expect(list().scrollLeft).toBe(0);
    expect(list()).not.toHaveAttribute('data-overflow');
  });

  it('la barra solo recorre a los lados, sin barrita vertical por el borde de la pestaña elegida', () => {
    render(<Host />);
    const list = screen.getByRole('tablist', { name: 'Secciones' });
    expect(list.className).toContain('overflow-x-auto');
    expect(list.className).toContain('overflow-y-hidden');
  });
});
