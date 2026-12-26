// El tope del título de una clase en el panel es el mismo que revisa la base al crearla y al guardarla. Se lee de la
// última migración que define cada función, para que un cambio en la base no deje al panel con otro número
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LESSON_TITLE_MAX } from './lessonLimits';

const folder = new URL('../../../supabase/migrations/', import.meta.url);

/** El cuerpo de la última definición de una función, buscando en las migraciones en el orden en que se aplican */
function latestDefinition(fn: string): string {
  const head = `create or replace function public.${fn}(`;
  const files = readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  let body: string | null = null;
  for (const name of files) {
    const sql = readFileSync(new URL(name, folder), 'utf8');
    const start = sql.lastIndexOf(head);
    if (start < 0) continue;
    const end = sql.indexOf('$$;', start);
    body = sql.slice(start, end < 0 ? undefined : end);
  }
  if (body === null) throw new Error(`Ninguna migración define ${fn}`);
  return body;
}

/** El tope que le pone instr_text al título dentro de la función */
function titleMax(fn: string): number {
  const match = /instr_text\(p_title,\s*1,\s*(\d+),\s*'invalid_title'\)/.exec(latestDefinition(fn));
  if (!match?.[1]) throw new Error(`${fn} no revisa el título con instr_text`);
  return Number(match[1]);
}

describe('tope del título de una clase', () => {
  it.each(['instr_create_lesson', 'instr_update_lesson'])('es el mismo que revisa %s', (fn) => {
    expect(titleMax(fn)).toBe(LESSON_TITLE_MAX);
  });
});
