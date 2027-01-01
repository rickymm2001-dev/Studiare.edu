// @vitest-environment jsdom
// El mapa de los paneles. Ningún id se repite, cada apartado de antes tiene a dónde ir, y el buscador solo trae lo que está
// prendido
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeStoredFlags } from '@/config/featureFlags';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { ADMIN_PLACES, INSTRUCTOR_PLACES, panelEntries } from './panelMap';
import { redirectOf, sectionPath } from './panelSections';

const { paths, adminPanels, adminDrawers, instructorPanels } = panelsNav;
const PANELS = [
  [
    paths.admin,
    ADMIN_PLACES,
    [...Object.values(adminPanels), ...Object.values(adminDrawers)] as string[],
  ],
  [paths.instructor, INSTRUCTOR_PLACES, Object.values(instructorPanels) as string[]],
] as const;

describe.each(PANELS)('%s', (base, places, addresses) => {
  it('los apartados y las pestañas de cada uno no repiten id', () => {
    const ids = places.map((place) => place.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { tabs = [] } of places) {
      expect(new Set(tabs.map((tab) => tab.id)).size).toBe(tabs.length);
    }
  });

  it('cada dirección que existe es un apartado o lleva a la pestaña donde quedó lo suyo', () => {
    for (const id of addresses) {
      const pathname = sectionPath(base, id);
      if (places.some((place) => place.id === id)) continue;
      const to = redirectOf(base, { pathname }, places, places);
      expect(to, id).not.toBeNull();
      expect(to?.pathname, id).not.toBe(base);
    }
  });
});

describe('panelEntries', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('dice de qué panel es cada lugar, y lo apagado no sale', () => {
    writeStoredFlags({ courseCart: true, blog: false });
    const entries = panelEntries(paths.admin);
    expect(entries).toContainEqual(
      expect.objectContaining({
        path: '/admin/cursos?tab=cupones',
        label: 'Administración, Cupones',
      }),
    );
    expect(entries.map((entry) => entry.path)).toContain(paths.adminCommissions);
    expect(entries.map((entry) => entry.path)).not.toContain('/admin/blog');
    expect(new Set(entries.map((entry) => entry.path)).size).toBe(entries.length);
    // La primera pestaña se encuentra con su apartado
    expect(entries.find((entry) => entry.path === paths.adminSales)?.also).toContain(
      'devoluciones',
    );
  });
});
