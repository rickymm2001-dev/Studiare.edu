// @vitest-environment jsdom
// Las carpetas salen de la materia de cada apunte. No se guardan, así que lo que importa es que junten bien
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Outline } from '@/data/schemas/outlines';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { OutlineFolders } from './OutlineFolders';
import { LOOSE_FOLDER, outlineFolders, outlineRows } from './sheetModel';

const text = outlinesViewText.folders;
const outline = (id: string, subject: string | null, extra: Partial<Outline> = {}): Outline =>
  ({
    id,
    title: `Apunte ${id}`,
    createdAt: `2026-12-0${id}T12:00:00.000Z`,
    nodes: [],
    subject: subject === null ? null : { kind: 'free', name: subject },
    ...extra,
  }) as unknown as Outline;

const SAMPLE = [
  outline('1', 'Historia'),
  outline('2', null),
  outline('3', 'Álgebra'),
  outline('4', 'algebra '),
];

afterEach(cleanup);

describe('las carpetas de los apuntes', () => {
  it('junta por materia sin importar acentos ni mayúsculas y deja los sueltos al final', () => {
    const folders = outlineFolders(outlineRows(SAMPLE));
    expect(folders.map((folder) => folder.key)).toEqual(['algebra', 'historia', LOOSE_FOLDER]);
    expect(folders[0]?.rows.map((row) => row.outline.id)).toEqual(['4', '3']);
  });

  it('sin materia usa el curso de la clase de donde salió el apunte', () => {
    const lesson = { courseTitle: 'Dibujo' } as unknown as NonNullable<Outline['lesson']>;
    const folders = outlineFolders(outlineRows([outline('1', null, { lesson })]));
    expect(folders.map((folder) => folder.name)).toEqual(['Dibujo']);
  });

  it('cada carpeta es un enlace con su cuenta, y al abrirla enseña sus apuntes', async () => {
    const user = userEvent.setup();
    const onToday = vi.fn();
    render(
      <MemoryRouter>
        <OutlineFolders
          folders={outlineFolders(outlineRows(SAMPLE))}
          total={SAMPLE.length}
          selected="historia"
          onToday={onToday}
        />
      </MemoryRouter>,
    );
    const nav = within(screen.getByRole('navigation', { name: text.label }));
    expect(nav.getByRole('link', { name: `${text.all} 4` })).toHaveAttribute('href', '/apuntes');
    const history = nav.getByRole('link', { name: 'Historia 1' });
    expect(history).toHaveAttribute('href', '/apuntes?carpeta=historia');
    expect(history).toHaveAttribute('aria-current', 'true');
    const loose = lessonStudyLaneText.outlines.looseTitle;
    expect(nav.getByRole('link', { name: `${loose} 1` })).toBeInTheDocument();

    expect(nav.queryByRole('link', { name: t.outlines.open('Apunte 1') })).toBeNull();
    const toggle = nav.getByRole('button', { name: text.show('Historia') });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(nav.getByRole('link', { name: t.outlines.open('Apunte 1') })).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: text.today }));
    expect(onToday).toHaveBeenCalledOnce();
  });

  it('solo para leer no ofrece el apunte de hoy', () => {
    render(
      <MemoryRouter>
        <OutlineFolders folders={[]} total={0} selected={null} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: text.today })).toBeNull();
  });
});
