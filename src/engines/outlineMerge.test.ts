import { describe, expect, it } from 'vitest';
import type { Outline } from '@/data/schemas/outlines';
import { newId } from '@/data/ids';
import { hasWrittenText, mergeOutlineNodes, mergeParallelOutline } from './outlineMerge';
import type { OutlineNode } from './outlineLimits';

const line = (text: string, id = newId(), children: OutlineNode[] = []): OutlineNode => ({
  id,
  text,
  children,
});
const texts = (nodes: readonly OutlineNode[]) => nodes.map((node) => node.text);
const NOW = new Date('2026-12-20T12:00:00.000Z');
const CLASS_OUTLINE = newId();

describe('mergeOutlineNodes', () => {
  it('conserva lo de los dos lados', () => {
    const shared = line('Inicio');
    const merged = mergeOutlineNodes(
      [shared],
      [shared, line('De la nube')],
      [shared, line('De aquí')],
      newId,
    );
    expect(texts(merged.nodes)).toEqual(['Inicio', 'De la nube', 'De aquí']);
  });

  it('si los dos cambiaron la misma línea se quedan las dos', () => {
    const shared = line('Base');
    const merged = mergeOutlineNodes(
      [shared],
      [{ ...shared, text: 'Nube' }],
      [{ ...shared, text: 'Aquí' }],
      newId,
    );
    expect(texts(merged.nodes)).toEqual(['Nube', 'Aquí']);
    expect(merged.renamed.get(shared.id)).toBe(merged.nodes[1]?.id);
  });

  it('el cambio y el borrado de un solo lado se respetan', () => {
    const one = line('Uno');
    const two = line('Dos');
    const merged = mergeOutlineNodes([one, two], [one, two], [{ ...one, text: 'Uno bis' }], newId);
    expect(texts(merged.nodes)).toEqual(['Uno bis']);
  });

  it('sabe si hay algo escrito', () => {
    expect(hasWrittenText([line('', newId(), [line('  ')])])).toBe(false);
    expect(hasWrittenText([line('', newId(), [line('a')])])).toBe(true);
  });
});

describe('mergeParallelOutline', () => {
  const outline = (createdAt: string, nodes: OutlineNode[]): Outline => ({
    id: CLASS_OUTLINE,
    ownerId: newId(),
    title: 'Clase',
    deckId: newId(),
    nodes,
    lesson: {
      lessonId: '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f',
      blockId: '22222222-2222-4222-8222-222222222221',
      courseTitle: 'Bloque uno',
      lessonTitle: 'Clase',
    },
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
  });

  it('junta dos apuntes creados por separado y deja la fecha por delante de los dos', () => {
    const local = outline('2026-12-20T10:00:00.000Z', [line('Aquí')]);
    const remote = outline('2026-12-19T10:00:00.000Z', [line('Nube')]);
    const result = mergeParallelOutline(local, remote, newId, NOW);
    if (result.kind !== 'take') throw new Error('Debía juntarlos');
    expect(texts(result.value.nodes)).toEqual(['Nube', 'Aquí']);
    expect(result.value.createdAt).toBe(remote.createdAt);
    expect(result.value.updatedAt).toBe(NOW.toISOString());
  });

  it('un apunte vacío de aquí toma el de la nube tal cual', () => {
    const local = outline('2026-12-20T10:00:00.000Z', []);
    const remote = outline('2026-12-19T10:00:00.000Z', [line('Nube')]);
    expect(mergeParallelOutline(local, remote, newId, NOW)).toEqual({
      kind: 'take',
      value: remote,
    });
  });

  it('el mismo apunte sigue la regla de la fecha', () => {
    const one = outline('2026-12-19T10:00:00.000Z', [line('Nube')]);
    expect(mergeParallelOutline(one, one, newId, NOW)).toEqual({ kind: 'not_parallel' });
  });
});
