// Los cursos de Seguimiento del admin. La lista del panel trae todos, y si falla quedan los de la tienda
import { describe, expect, it, vi } from 'vitest';
import type { AdminSubject } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { loadAdminSupportSubjects } from './supportSubjects';

const names = panelsLaneText.courseAdmin.prices.statusNames;
const subject = (id: string, title: string, status: AdminSubject['status']): AdminSubject => ({
  id,
  title,
  status,
  instructorId: null,
  instructorAlias: null,
});
const store = () => vi.fn(() => Promise.resolve([{ id: 's1', title: 'Curso de la tienda' }]));

describe('loadAdminSupportSubjects', () => {
  it('trae todos los cursos del panel, y el que no está publicado lo dice', async () => {
    const loadStore = store();
    const api = {
      listSubjects: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: [
            subject('a', 'Anatomía de prueba', 'published'),
            subject('b', 'Bioquímica de prueba', 'draft'),
            subject('c', 'Citología de prueba', 'hidden'),
          ],
        }),
      ),
    };
    expect(await loadAdminSupportSubjects(loadStore, api)).toEqual([
      { id: 'a', title: 'Anatomía de prueba' },
      { id: 'b', title: `Bioquímica de prueba (${names.draft})` },
      { id: 'c', title: `Citología de prueba (${names.hidden})` },
    ]);
    expect(loadStore).not.toHaveBeenCalled();
  });

  it('si la lista del panel falla o se cae, quedan los cursos de la tienda', async () => {
    const failed = {
      listSubjects: vi.fn(() =>
        Promise.resolve({ ok: false as const, reason: 'network' as const }),
      ),
    };
    expect(await loadAdminSupportSubjects(store(), failed)).toEqual([
      { id: 's1', title: 'Curso de la tienda' },
    ]);
    const broken = { listSubjects: vi.fn(() => Promise.reject(new Error('sin red'))) };
    expect(await loadAdminSupportSubjects(store(), broken)).toEqual([
      { id: 's1', title: 'Curso de la tienda' },
    ]);
    // Y si la tienda tampoco responde, la pantalla ofrece reintentar
    expect(await loadAdminSupportSubjects(() => Promise.resolve(null), failed)).toBeNull();
  });
});
