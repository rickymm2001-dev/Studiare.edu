// @vitest-environment jsdom
// La hoja de un apunte. Siempre del mismo alto y con lo primero que escribió el alumno
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { Outline } from '@/data/schemas/outlines';
import type { OutlineNode } from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { OutlineSheet } from './OutlineSheet';
import { outlineRows, previewLines, resumeLine, touchedLabel } from './sheetModel';

const node = (id: string, text: string, ...children: OutlineNode[]): OutlineNode => ({
  id,
  text,
  children,
});
const sheet = (nodes: OutlineNode[]) => {
  const [row] = outlineRows([
    {
      id: 'uno',
      title: 'Capitales',
      createdAt: '2020-03-09T12:00:00.000Z',
      nodes,
      subject: { kind: 'free', name: 'Geografía' },
    } as unknown as Outline,
  ]);
  if (!row) throw new Error('Falta la fila');
  render(
    <MemoryRouter>
      <OutlineSheet row={row} />
    </MemoryRouter>,
  );
  return screen.getByRole('link', { name: t.outlines.open('Capitales') });
};

afterEach(cleanup);

describe('la hoja de un apunte', () => {
  it('dice su materia, sus dos primeras líneas, cuánto lleva y cuándo se tocó, en 136 px', () => {
    const link = sheet([
      node('a', 'Capital de Francia >> París'),
      node('b', 'Hola :: Hello'),
      node('c', 'Tercera línea'),
    ]);
    expect(link).toHaveAttribute('href', '/apuntes?apunte=uno');
    expect(link).toHaveClass('h-34');
    expect(link).toHaveTextContent('Geografía');
    expect(screen.getByText('Capital de Francia').tagName).toBe('STRONG');
    expect(link).toHaveTextContent('Hello');
    expect(link).not.toHaveTextContent('Tercera línea');
    expect(link).toHaveTextContent(t.outlines.summary(3, 3));
    expect(link).toHaveTextContent('2020');
  });

  it('sin texto lo dice, y no enseña las secciones en blanco de la plantilla', () => {
    const link = sheet([node('a', 'Ideas clave', node('b', ''))]);
    expect(link).toHaveTextContent(outlinesViewText.noText);
    expect(link).not.toHaveTextContent('Ideas clave');
  });

  it('un hueco no enseña su respuesta', () => {
    const [line] = previewLines([node('a', 'La capital es {{París}}')], 2);
    expect(line?.rest).toBe('La capital es […]');
  });

  it('se sigue en la primera línea en blanco, o en la última si no hay', () => {
    expect(resumeLine([])).toBeNull();
    expect(resumeLine([node('a', 'Uno', node('b', '')), node('c', 'Dos')])).toBe('b');
    expect(resumeLine([node('a', 'Uno'), node('b', 'Dos', node('c', 'Tres'))])).toBe('c');
  });

  it('la fecha dice hoy, ayer o el día', () => {
    const now = new Date(2026, 11, 31, 9);
    const label = (date: Date) => touchedLabel(date.toISOString(), outlinesViewText, now);
    expect(label(new Date(2026, 11, 31, 1))).toBe(outlinesViewText.today);
    expect(label(new Date(2026, 11, 30, 23))).toBe(outlinesViewText.yesterday);
    expect(label(new Date(2026, 0, 9))).toMatch(/^9 ene/);
    expect(label(new Date(2025, 0, 9))).toMatch(/2025/);
  });
});
