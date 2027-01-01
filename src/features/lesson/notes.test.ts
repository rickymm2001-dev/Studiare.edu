// @vitest-environment jsdom
// Las piezas chicas de los apuntes por minuto. Cuánto se corre la lista, cómo se resume una nota y con qué vista abren
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstNotesView, NOTES_VIEW_KEY, rememberNotesView } from './notesView';
import { notePreview } from './notePreview';
import { scrollDelta } from './noteScroll';

describe('scrollDelta', () => {
  const band = { top: 100, bottom: 500 };

  it('no mueve nada si la nota ya cabe entre las orillas', () => {
    expect(scrollDelta({ top: 120, bottom: 200 }, band)).toBe(0);
  });

  it('sube o baja lo justo, con su margen', () => {
    expect(scrollDelta({ top: 60, bottom: 140 }, band)).toBe(-48);
    expect(scrollDelta({ top: 460, bottom: 540 }, band)).toBe(48);
  });

  it('una nota más alta que el hueco se ve desde su principio', () => {
    expect(scrollDelta({ top: 300, bottom: 900 }, band)).toBe(192);
  });
});

describe('notePreview', () => {
  it('quita las marcas y corta lo largo', () => {
    expect(notePreview('Capital de Francia >> París')).not.toContain('>>');
    expect(notePreview('palabra '.repeat(20)).length).toBeLessThanOrEqual(48);
  });
});

describe('firstNotesView', () => {
  const line = (text: string) => [{ id: 'a', text, children: [] }];

  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('vacío o con minutos abre por minuto, y con texto de antes sin minutos en esquema', () => {
    expect(firstNotesView({ nodes: [], moments: undefined })).toBe('timeline');
    expect(firstNotesView({ nodes: line(''), moments: undefined })).toBe('timeline');
    expect(firstNotesView({ nodes: line('Hola'), moments: {} })).toBe('outline');
    expect(firstNotesView({ nodes: line('Hola'), moments: { a: { part: 1, seconds: 3 } } })).toBe(
      'timeline',
    );
  });

  it('lo que eligió el alumno manda, y algo ilegible no cuenta', () => {
    rememberNotesView('timeline');
    expect(firstNotesView({ nodes: line('Hola'), moments: {} })).toBe('timeline');
    localStorage.setItem(NOTES_VIEW_KEY, 'otra');
    expect(firstNotesView({ nodes: line('Hola'), moments: {} })).toBe('outline');
  });

  it('sin permiso para guardar en el navegador no truena', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('cerrado');
    });
    expect(() => {
      rememberNotesView('outline');
    }).not.toThrow();
    expect(firstNotesView({ nodes: [], moments: undefined })).toBe('timeline');
  });
});
