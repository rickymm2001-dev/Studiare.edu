import { describe, expect, it } from 'vitest';
import { settingsPageText } from '@/i18n/settingsPage';
import { exportNote } from './exportNote';

const text = settingsPageText.exportNotes;

describe('exportNote', () => {
  it('dice si el archivo trae lo de la nube, si salió sin conexión o si la cuenta no está conectada', () => {
    expect(exportNote({ status: 'complete', missing: [] })).toBe(text.complete);
    expect(exportNote({ status: 'offline', missing: [] })).toBe(text.offline);
    expect(exportNote({ status: 'not_connected', missing: [] })).toBe(text.not_connected);
    expect(text.offline).toMatch(/sin conexión/);
    expect(text.offline).toMatch(/Solo trae lo de este dispositivo/);
  });

  it('nombra en español lo que no se pudo leer', () => {
    const note = exportNote({
      status: 'partial',
      missing: ['courseCloud.orders', 'courseCloud.quizAttempts', 'algo-nuevo'],
    });
    expect(note).toContain('tus compras, tus intentos de cuestionario y algo-nuevo');
  });

  it('ninguna nota lleva dos puntos', () => {
    const notes = [
      text.complete,
      text.offline,
      text.not_connected,
      text.partial('tus compras'),
      ...Object.values(text.parts),
    ];
    for (const note of notes) expect(note).not.toContain(':');
  });
});
