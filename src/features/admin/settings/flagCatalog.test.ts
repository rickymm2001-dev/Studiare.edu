import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURE_FLAGS, FEATURE_FLAG_NAMES, type FlagDef } from '@/config/featureFlags';
import { HIDDEN_FLAGS, PANEL_FLAGS, SERVER_READ_FLAGS, flagRows } from './flagCatalog';

const MIGRATIONS = resolve(process.cwd(), 'supabase/migrations');
const DEFINITION = 'create or replace function public.admin_panel_flags()';

/** La última migración que define admin_panel_flags. Es la que queda en la base */
function lastDefinition(): string {
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .reverse();
  for (const name of files) {
    const sql = readFileSync(resolve(MIGRATIONS, name), 'utf8');
    const start = sql.indexOf(DEFINITION);
    if (start >= 0) return sql.slice(start);
  }
  throw new Error('Ninguna migración define admin_panel_flags');
}

/** La lista que la base tiene en admin_panel_flags, leída del texto de la migración */
function serverFlags(): string[] {
  const sql = lastDefinition();
  const open = sql.indexOf('select array[');
  const close = sql.indexOf(']::text[]', open);
  return [...sql.slice(open, close).matchAll(/'([A-Za-z]+)'/g)].map((match) => match[1] ?? '');
}

/**
 * Las banderas que alguna migración lee de platform_settings por su cuenta. Son dos formas, billing_flag('nombre') y
 * (value ->> 'nombre')::boolean dentro de una función que lee la clave feature_flags
 */
function flagsReadByMigrations(): string[] {
  const dir = resolve(process.cwd(), 'supabase/migrations');
  const found = new Set<string>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.sql')) continue;
    const sql = readFileSync(resolve(dir, file), 'utf8');
    for (const match of sql.matchAll(/billing_flag\('([A-Za-z]+)'\)/g)) found.add(match[1] ?? '');
    for (const match of sql.matchAll(/\(value ->> '([A-Za-z]+)'\)::boolean/g))
      found.add(match[1] ?? '');
  }
  return [...found];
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

  it('las que el servidor lee por su cuenta son las que leen las migraciones', () => {
    const read = flagsReadByMigrations().filter((flag) =>
      (PANEL_FLAGS as readonly string[]).includes(flag),
    );
    expect(read.sort()).toEqual([...SERVER_READ_FLAGS].sort());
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

  it('una que el servidor lee por su cuenta, sin guardar, lo dice aunque la app la muestre prendida', () => {
    const rows = flagRows(null, production);
    // La app la da por prendida en producción, y para el servidor sin valor guardado está apagada
    expect(find(rows, 'referralRewards')).toMatchObject({
      enabled: true,
      stored: false,
      serverUnsaved: true,
    });
    expect(find(rows, 'coursePlans')).toMatchObject({ enabled: false, serverUnsaved: true });
    // Las que solo lee la app siguen con su valor de fábrica
    expect(find(rows, 'courseArea')).toMatchObject({ stored: false, serverUnsaved: false });
    const saved = flagRows({ referralRewards: true, coursePlans: false }, production);
    expect(find(saved, 'referralRewards')).toMatchObject({ enabled: true, serverUnsaved: false });
    expect(find(saved, 'coursePlans')).toMatchObject({ enabled: false, serverUnsaved: false });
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
