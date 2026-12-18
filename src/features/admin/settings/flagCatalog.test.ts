import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURE_FLAGS, FEATURE_FLAG_NAMES, type FlagDef } from '@/config/featureFlags';
import { HIDDEN_FLAGS, PANEL_FLAGS, flagRows } from './flagCatalog';

const MIGRATION = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20270121000005_admin_settings_panel.sql'),
  'utf8',
);

/** La lista que la base tiene en admin_panel_flags, leída del texto de la migración */
function serverFlags(): string[] {
  const start = MIGRATION.indexOf('function public.admin_panel_flags()');
  const open = MIGRATION.indexOf('select array[', start);
  const close = MIGRATION.indexOf(']::text[]', open);
  return [...MIGRATION.slice(open, close).matchAll(/'([A-Za-z]+)'/g)].map(
    (match) => match[1] ?? '',
  );
}

describe('las funciones del panel', () => {
  it('son las mismas que la base deja cambiar', () => {
    expect([...serverFlags()].sort()).toEqual([...PANEL_FLAGS].sort());
  });

  it('no se repiten', () => {
    expect(new Set(PANEL_FLAGS).size).toBe(PANEL_FLAGS.length);
  });

  it('cada bandera de la app está en el panel o escondida con su razón, nunca en las dos', () => {
    const hidden = Object.keys(HIDDEN_FLAGS);
    expect([...PANEL_FLAGS, ...hidden].sort()).toEqual([...FEATURE_FLAG_NAMES].sort());
  });

  it('no incluyen el segundo factor, la demostración ni nada que sea solo del ENARM', () => {
    expect(PANEL_FLAGS as string[]).not.toContain('requireMfa');
    expect(PANEL_FLAGS as string[]).not.toContain('demoTools');
    for (const flag of PANEL_FLAGS) {
      const def: FlagDef = FEATURE_FLAGS[flag];
      expect(def.audience, flag).not.toBe('enarm');
      // Una que la copia del servidor no puede prender no tendría caso en el panel
      expect(def.remoteEnable, flag).not.toBe(false);
    }
  });
});

describe('flagRows', () => {
  const production = { appEnv: 'production', audience: 'pregrado' } as const;
  const find = (rows: ReturnType<typeof flagRows>, flag: string) =>
    rows.flatMap((group) => group.rows).find((row) => row.flag === flag);

  it('sin nada guardado muestra el valor de la app en producción y lo dice', () => {
    const rows = flagRows(null, production);
    expect(find(rows, 'courseArea')).toMatchObject({ enabled: true, stored: false });
    expect(find(rows, 'blog')).toMatchObject({ enabled: false, stored: false });
  });

  it('lo guardado en el servidor manda sobre el valor de la app', () => {
    const rows = flagRows({ blog: true, courseArea: false }, production);
    expect(find(rows, 'blog')).toMatchObject({ enabled: true, stored: true });
    expect(find(rows, 'courseArea')).toMatchObject({ enabled: false, stored: true });
  });

  it('en pregrado salen todas, cada una con nombre y explicación', () => {
    const all = flagRows(null, production).flatMap((group) => group.rows);
    expect(all.map((row) => row.flag).sort()).toEqual([...PANEL_FLAGS].sort());
    for (const row of all) {
      expect(row.name.length, row.flag).toBeGreaterThan(3);
      expect(row.what.length, row.flag).toBeGreaterThan(20);
    }
  });

  it('las que tocan cobros o correos llevan su aviso', () => {
    const rows = flagRows(null, production);
    for (const flag of ['coursePlans', 'courseCart', 'courseMercadoPago', 'emailReminders']) {
      expect(find(rows, flag)?.warning, flag).toBeTruthy();
    }
    expect(find(rows, 'blog')?.warning).toBeNull();
  });

  it('en la construcción del ENARM no salen las que son solo de pregrado', () => {
    const all = flagRows(null, { appEnv: 'production', audience: 'enarm' }).flatMap(
      (group) => group.rows,
    );
    const names = all.map((row) => row.flag);
    expect(names).toContain('googleSignIn');
    expect(names).not.toContain('courseCart');
    expect(names).not.toContain('blog');
  });
});
