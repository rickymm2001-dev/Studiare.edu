import { describe, expect, it } from 'vitest';
import { peopleLaneText } from '@/i18n/lanes/people';
import { laneRoutes } from './index';
import { peopleRoutes } from './people';

describe('ruta de Personas', () => {
  it('cuelga de /admin/personas y carga la ruta con su guarda de rol', async () => {
    expect(peopleLaneText.path).toBe('/admin/personas');
    const route = peopleRoutes.find((candidate) => candidate.path === peopleLaneText.path);
    expect(route).toBeDefined();
    const loaded = await (route?.lazy as () => Promise<{ Component: { name: string } }>)();
    expect(loaded.Component.name).toBe('PeopleRoute');
    expect(laneRoutes).toContain(route);
  }, 30_000);
});
