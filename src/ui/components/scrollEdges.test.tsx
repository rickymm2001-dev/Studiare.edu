// @vitest-environment jsdom
// La orilla que se desvanece en las pestañas y filtros que no caben. jsdom no mide, así que aquí se dan las medidas
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { revealIn, watchEdges } from './scrollEdges';
import { Tabs } from './tabs';

afterEach(cleanup);

const measured = (element: HTMLElement, sizes: Record<string, number>) => {
  for (const [name, value] of Object.entries(sizes)) {
    Object.defineProperty(element, name, { configurable: true, value });
  }
  return element;
};
const edges = (bar: HTMLElement) => [
  bar.hasAttribute('data-more-before'),
  bar.hasAttribute('data-more-after'),
];

describe('watchEdges', () => {
  it('marca solo el lado donde hay más, y cambia al recorrer la barra', () => {
    const bar = measured(document.createElement('div'), { clientWidth: 300, scrollWidth: 500 });
    const stop = watchEdges(bar);
    expect(edges(bar)).toEqual([false, true]);
    bar.scrollLeft = 100;
    bar.dispatchEvent(new Event('scroll'));
    expect(edges(bar)).toEqual([true, true]);
    bar.scrollLeft = 200;
    bar.dispatchEvent(new Event('scroll'));
    expect(edges(bar)).toEqual([true, false]);
    stop();
    bar.scrollLeft = 0;
    bar.dispatchEvent(new Event('scroll'));
    expect(edges(bar)).toEqual([true, false]);
  });

  it('si todo cabe no desvanece nada', () => {
    const bar = measured(document.createElement('div'), { clientWidth: 300, scrollWidth: 300 });
    watchEdges(bar);
    expect(edges(bar)).toEqual([false, false]);
  });
});

describe('revealIn', () => {
  it('recorre la barra lo justo para que lo elegido quede entero', () => {
    const bar = measured(document.createElement('div'), { clientWidth: 300, scrollWidth: 500 });
    const item = measured(document.createElement('button'), { offsetLeft: 380, offsetWidth: 100 });
    revealIn(bar, item);
    expect(bar.scrollLeft).toBe(184);
    measured(item, { offsetLeft: 50 });
    revealIn(bar, item);
    expect(bar.scrollLeft).toBe(46);
  });
});

describe('el nombre corto de una pestaña', () => {
  it('solo esconde a la vista un pedazo, y el lector de pantalla oye el nombre completo', () => {
    render(
      <Tabs
        label="Pestañas de prueba"
        value="proximos"
        onChange={() => undefined}
        tabs={[
          { id: 'proximos', label: 'Próximos cursos', phoneOmits: 'cursos', panel: 'Contenido' },
        ]}
      />,
    );
    const tab = screen.getByRole('tab', { name: 'Próximos cursos' });
    expect(tab.querySelector('.max-sm\\:sr-only')).toHaveTextContent('cursos');
  });
});
