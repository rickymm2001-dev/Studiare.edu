// Enviar todo a aprobación sigue con lo que no depende de lo rechazado
import { describe, expect, it, vi } from 'vitest';
import { submitDrafts, type DraftStep } from './submitDrafts';

const lesson = (id: string, unitId: string): DraftStep => ({
  kind: 'lesson',
  id,
  what: `la clase ${id}`,
  unitId,
});
const unit = (id: string): DraftStep => ({ kind: 'block', id, what: `la unidad ${id}` });
const course: DraftStep = { kind: 'subject', id: 'curso', what: 'el curso' };

/** Dos unidades en borrador con dos clases cada una, y el curso */
const STEPS = [
  lesson('a1', 'A'),
  lesson('a2', 'A'),
  unit('A'),
  lesson('b1', 'B'),
  lesson('b2', 'B'),
  unit('B'),
  course,
];

const sender = (rejected: Record<string, string>) =>
  vi.fn((step: DraftStep) => Promise.resolve(rejected[step.id] ?? null));

describe('submitDrafts', () => {
  it('sin rechazos envía todo en orden', async () => {
    const send = sender({});
    expect(await submitDrafts(STEPS, send)).toEqual({ sent: 7, failed: [], skipped: [] });
    expect(send.mock.calls.map(([step]) => step.id)).toEqual([
      'a1',
      'a2',
      'A',
      'b1',
      'b2',
      'B',
      'curso',
    ]);
  });

  it('una clase rechazada salta solo su unidad y el curso, y lo demás sí se envía', async () => {
    const send = sender({ a1: 'Le falta contenido.' });
    const outcome = await submitDrafts(STEPS, send);
    expect(outcome).toEqual({
      sent: 4,
      failed: [{ what: 'la clase a1', why: 'Le falta contenido.' }],
      skipped: ['la unidad A', 'el curso'],
    });
    // La otra clase de la misma unidad no depende de la rechazada, y la otra unidad va completa
    expect(send.mock.calls.map(([step]) => step.id)).toEqual(['a1', 'a2', 'b1', 'b2', 'B']);
  });

  it('una unidad rechazada salta solo el curso', async () => {
    const send = sender({ A: 'Primero envía una clase.' });
    const outcome = await submitDrafts(STEPS, send);
    expect(outcome.sent).toBe(5);
    expect(outcome.failed).toEqual([{ what: 'la unidad A', why: 'Primero envía una clase.' }]);
    expect(outcome.skipped).toEqual(['el curso']);
  });

  it('varios rechazos salen todos, cada uno con su motivo', async () => {
    const outcome = await submitDrafts(STEPS, sender({ a2: 'Uno.', b1: 'Dos.' }));
    expect(outcome.sent).toBe(2);
    expect(outcome.failed).toEqual([
      { what: 'la clase a2', why: 'Uno.' },
      { what: 'la clase b1', why: 'Dos.' },
    ]);
    expect(outcome.skipped).toEqual(['la unidad A', 'la unidad B', 'el curso']);
  });

  it('el curso rechazado no salta nada, porque ya es lo último', async () => {
    const outcome = await submitDrafts(STEPS, sender({ curso: 'No.' }));
    expect(outcome).toEqual({
      sent: 6,
      failed: [{ what: 'el curso', why: 'No.' }],
      skipped: [],
    });
  });

  it('una clase rechazada en una unidad que ya no está en borrador solo salta el curso', async () => {
    const outcome = await submitDrafts(
      [lesson('c1', 'C'), lesson('b1', 'B'), unit('B'), course],
      sender({ c1: 'No.' }),
    );
    expect(outcome.sent).toBe(2);
    expect(outcome.skipped).toEqual(['el curso']);
  });
});
