// El texto del aviso al cambiar de pantalla cuando avisan varios a la vez
import { describe, expect, it } from 'vitest';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { leaveTextOf } from './useUnsavedChanges';

const text = panelsLaneText.instructor;
const running = (remaining: number) => text.bulkUpload.leaveRunning(remaining);
const leave = (texts: Parameters<typeof leaveTextOf>[0]) =>
  leaveTextOf(texts, text.unsaved, text.unsavedSeveral);

describe('leaveTextOf', () => {
  it('sin textos propios dice el aviso de cambios sin guardar', () => {
    expect(leave([undefined])).toBe(text.unsaved);
    expect(leave([undefined, undefined])).toBe(text.unsaved);
  });

  it('un texto propio vale solo si es lo único que va a medias', () => {
    const own = running(2);
    expect(leave([own])).toBe(own);
  });

  it('con dos subidas a la vez no se queda con lo que falta de una sola', () => {
    const said = leave([running(2), running(5)]);
    expect(said).toEqual(text.unsavedSeveral(false, 2));
    expect(said.body).toContain('2 subidas');
    expect(said.body).not.toBe(running(2).body);
  });

  it('con una subida y algo escrito sin guardar dice las dos cosas', () => {
    for (const texts of [
      [undefined, running(0)],
      [running(0), undefined],
    ]) {
      const said = leave(texts);
      expect(said).toEqual(text.unsavedSeveral(true, 1));
      expect(said.body).toContain(text.unsaved.body.replace(/\.$/, ''));
      expect(said.body).toMatch(/se corta el video/i);
    }
  });

  it('sus textos no usan dos puntos', () => {
    for (const typed of [true, false])
      for (const uploads of [1, 3]) {
        const said = text.unsavedSeveral(typed, uploads);
        expect(Object.values(said).join(' ')).not.toContain(':');
      }
  });
});
