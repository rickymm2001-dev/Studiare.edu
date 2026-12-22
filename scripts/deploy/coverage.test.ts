// Que nada del repo quede fuera de un plan de deploy/ (docs/DESPLIEGUE.md). Una migración de pregrado o una
// Edge Function nueva que nadie agregó a un plan no se aplicaría en el servidor real, y esta prueba la delata.
// Solo lee archivos. No toca la red.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPlan } from './plan.ts';

const ROOT = join(import.meta.dirname, '../..');
const FUNCTIONS = join(ROOT, 'supabase/functions');

const plans = readdirSync(join(ROOT, 'deploy'))
  .filter((name) => name.endsWith('.json'))
  .sort()
  .map((name) => loadPlan(ROOT, `deploy/${name}`));

/** Las Edge Functions del repo. _shared y deno.d.ts no lo son, porque no tienen index.ts */
const functionSlugs = readdirSync(FUNCTIONS)
  .filter((name) => existsSync(join(FUNCTIONS, name, 'index.ts')))
  .sort();

/**
 * Migraciones que existen en el repo y que el CI corre, pero que NO van a ningún plan hasta que Ricardo dé su sí. Cuando
 * lo dé, se quita de esta lista y se suma al plan a2 (y a la lista de plans.test.ts). Hoy no hay ninguna
 */
const HELD_UNTIL_CONFIRMED: string[] = [];

/**
 * Las tres del ENARM que el dueño retiró el 21 de diciembre de 2026. Contestan 410 a propósito y su código se conserva,
 * pero ningún plan las vuelve a publicar, porque eso las encendería otra vez
 */
const RETIRED = ['cancel-subscription', 'create-checkout', 'create-portal-session'];

/**
 * El orden en que se aplican. Todas por su número, menos los permisos por omisión (20270203000005), que van justo después de
 * 20270206000001. supabase/tests/lib/db.sh y docs/DESPLIEGUE.md llevan el mismo orden
 */
const DEFAULT_PRIVILEGES = '20270203000005';
const orderKey = (name: string): string =>
  name.startsWith(DEFAULT_PRIVILEGES) ? '20270206000001~' : name;
const byOrder = (a: string, b: string): number => (orderKey(a) < orderKey(b) ? -1 : 1);

const pregradoMigrations = readdirSync(join(ROOT, 'supabase/migrations'))
  .filter((name) => name >= '202612' && name.endsWith('.sql'))
  .filter((name) => !HELD_UNTIL_CONFIRMED.includes(name))
  .sort(byOrder);

describe('cobertura de los planes de despliegue', { timeout: 30_000 }, () => {
  it('toda migración desde 202612 está en algún plan', () => {
    const planned = new Set(plans.flatMap((plan) => plan.migrations.map((step) => step.file)));
    const missing = pregradoMigrations.filter(
      (name) => !planned.has(`supabase/migrations/${name}`),
    );
    expect(missing, 'Faltan en deploy/. Súmalas al plan a2 o a un plan nuevo').toEqual([]);
  });

  it('el plan a2 lleva todas las migraciones desde 202612 y en el orden en que se aplican', () => {
    const plan = plans.find((entry) => entry.id === 'a2');
    expect(plan).toBeDefined();
    const files = (plan?.migrations ?? []).map((step) => step.file.split('/').pop());
    expect(files).toEqual(pregradoMigrations);
  });

  it('en cada plan las migraciones van en el orden en que se aplican, con lo manual al final', () => {
    for (const plan of plans) {
      const files = plan.migrations.flatMap((step) =>
        step.version ? [step.file.split('/').pop() ?? ''] : [],
      );
      expect(files, plan.id).toEqual([...files].sort(byOrder));
      const kinds = plan.migrations.map((step) => step.kind);
      const firstManual = kinds.indexOf('manual');
      if (firstManual !== -1) {
        expect(
          kinds.slice(firstManual).every((kind) => kind === 'manual'),
          plan.id,
        ).toBe(true);
      }
    }
  });

  it('la base de las pruebas SQL repite las migraciones del cierre en el mismo orden que a2', () => {
    const script = readFileSync(join(ROOT, 'supabase/tests/lib/db.sh'), 'utf8');
    const closing = pregradoMigrations.filter((name) => name >= '20270201');
    const block = script.slice(script.lastIndexOf('for name in'));
    const listed = [...block.matchAll(/^ {4}(\d{14}_\w+)/gm)].map(
      (match) => `${match[1] ?? ''}.sql`,
    );
    expect(listed).toEqual(closing);
  });

  it('toda Edge Function del repo está en algún plan, menos las retiradas, que no van en ninguno', () => {
    const planned = new Set(plans.flatMap((plan) => plan.functions.map((step) => step.slug)));
    expect(functionSlugs.filter((slug) => !planned.has(slug))).toEqual(RETIRED);
  });

  it('toda función declara su verify_jwt, en su index.ts y en el plan, y todos los planes coinciden', () => {
    const declared = new Map<string, boolean>();
    for (const plan of plans) {
      for (const step of plan.functions) {
        const seen = declared.get(step.slug);
        if (seen !== undefined) expect(step.verifyJwt, `${plan.id} ${step.slug}`).toBe(seen);
        declared.set(step.slug, step.verifyJwt);
      }
    }
    for (const slug of functionSlugs.filter((name) => !RETIRED.includes(name))) {
      const source = readFileSync(join(FUNCTIONS, slug, 'index.ts'), 'utf8');
      // El comentario de despliegue de la cabecera dice con qué se publica. Sin él no hay dónde leer si verifica
      expect(source, `${slug} no trae su línea supabase functions deploy`).toMatch(
        new RegExp(`supabase functions deploy ${slug}( --no-verify-jwt)? *$`, 'm'),
      );
      expect(typeof declared.get(slug), `${slug} sin verifyJwt en ningún plan`).toBe('boolean');
    }
  });
});
