// @vitest-environment jsdom
// La guía de apuntes. Lo que enseña sale del mismo motor que los apuntes, y la práctica no se guarda
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { convertLine } from '@/engines/outlineLine';
import { outlinesGuideText as text } from '@/i18n/lanes/outlinesGuide';
import { writeLastLesson } from '../home/student/lastLesson';
import { myCoursesPath } from '../store/paths';
import { guideCards, guideNodes, practiceLines } from './guideModel';
import { OutlineGuide } from './OutlineGuide';

const open = (path = '/apuntes?guia') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <OutlineGuide userId="ana" />
    </MemoryRouter>,
  );
const practice = () => within(screen.getByRole('region', { name: text.practice.title }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('los ejemplos de la guía', () => {
  it('cada marca hace las tarjetas que dice, y el botón deja la línea como lo haría el editor', () => {
    const cardsOf = (key: string) => {
      const topic = text.topics.find((entry) => entry.key === key);
      if (!topic) throw new Error(`Falta el tema ${key}`);
      return guideCards(guideNodes(topic.lines)).map((card) => [card.front, card.back]);
    };
    expect(cardsOf('pregunta')).toEqual([['Unidad funcional del riñón', 'Nefrona']]);
    expect(cardsOf('dos-sentidos')).toEqual([
      ['Hola', 'Hello'],
      ['Hello', 'Hola'],
    ]);
    expect(cardsOf('hueco')).toEqual([['La unidad funcional del riñón es la […]', 'nefrona']]);
    expect(cardsOf('respuesta-abajo')).toEqual([
      ['Estaciones del año', 'Primavera\nVerano\nOtoño\nInvierno'],
    ]);
    const button = text.topics.find((entry) => entry.key === 'tarjeta');
    expect(convertLine(button?.lines[0]?.text ?? '', 'forward').text).toBe(button?.after);
  });

  it('todo tema con ejemplo termina en una tarjeta o dice qué pasa', () => {
    for (const topic of text.topics) {
      if (topic.lines.length === 0) continue;
      const nodes = guideNodes(topic.after ? [{ text: topic.after, depth: 0 }] : topic.lines);
      expect(topic.outcome !== undefined || guideCards(nodes).length > 0, topic.key).toBe(true);
    }
  });

  it('con dos huecos salen dos tarjetas y cada una esconde solo el suyo', () => {
    const cards = guideCards(guideNodes(practiceLines('{{Roma}} está en {{Italia}}')));
    expect(cards.map((card) => card.front)).toEqual(['[…] está en Italia', 'Roma está en […]']);
  });
});

describe('la pantalla de la guía', () => {
  it('abre en el tema de la dirección, lo escribe solo y enseña su tarjeta', async () => {
    const user = userEvent.setup();
    open('/apuntes?guia=dos-sentidos');
    const topic = within(screen.getByRole('region', { name: 'En los dos sentidos' }));
    await waitFor(
      () => {
        expect(topic.getByText(text.demo.manyCards).parentElement).not.toHaveClass('invisible');
      },
      { timeout: 5_000 },
    );
    expect(topic.getAllByRole('listitem')).toHaveLength(2);
    await user.click(topic.getByRole('button', { name: text.demo.again }));
    expect(topic.getByText(text.demo.manyCards).parentElement).toHaveClass('invisible');

    const topics = within(screen.getByRole('navigation', { name: text.topicsLabel }));
    await user.click(topics.getByRole('link', { name: 'Teclas del editor' }));
    const keys = within(screen.getByRole('region', { name: 'Teclas del editor' }));
    expect(keys.getByText('Mete la línea en la de arriba')).toBeVisible();
  });

  it('la práctica hace tarjetas al escribir y palomea los cuatro retos', async () => {
    const user = userEvent.setup();
    open();
    const area = practice().getByRole('textbox', { name: text.practice.label });
    expect(practice().getByText(text.practice.none)).toBeVisible();
    await user.click(area);
    await user.paste('Hueso más largo del cuerpo >> Fémur #huesos\nHola :: Hello\nEl {{sol}} sale');
    expect(practice().getByText(text.practice.count(4))).toBeVisible();
    expect(practice().getAllByText(text.practice.done)).toHaveLength(4);
    // Los retos cumplidos se quedan aunque se borre la línea
    await user.clear(area);
    expect(practice().getAllByText(text.practice.done)).toHaveLength(4);
    await user.click(practice().getByRole('button', { name: text.practice.clear }));
    expect(practice().queryByText(text.practice.done)).toBeNull();
  });

  it('usarlo en mi clase lleva a la última clase abierta, o a Mis cursos si no hay', () => {
    open();
    const link = () => practice().getByRole('link', { name: text.practice.useInLesson });
    expect(link()).toHaveAttribute('href', myCoursesPath);
    cleanup();
    writeLastLesson('ana', 'clase-1');
    open();
    expect(link()).toHaveAttribute('href', '/clase/clase-1');
  });
});
