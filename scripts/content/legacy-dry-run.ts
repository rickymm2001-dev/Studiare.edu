// Corrida en seco de la tubería de contenido de M1 (8.2 del plan de pregrado). No sube nada a Bunny ni a
// ninguna base, solo lee los JSON del panel viejo y escribe archivos en una carpeta fuera del repo.
//
// Uso
//   npm run legacy:seco -- mapeo [--plan docs/PLAN_PREGRADO.md] [--admin <json>] [--salida <carpeta>]
//       Genera mapeo-cursos.json a partir de la tabla 8.1 del plan. Ahí decide Paco los dudosos
//   npm run legacy:seco -- seco [--admin <json>] [--catalogo <json>] [--instructores <json>]
//       [--categorias <json>] [--mapeo <json>] [--salida <carpeta>] [--sin-esperados]
//       Aísla las entradas con su huella, convierte y escribe catalogo-m1.json, videos-subida.json e
//       informe-corrida-seca.md. Si los totales de lectura no cuadran, escribe solo el informe y sale con 1
//
// Los datos del panel viejo no entran al repo. La carpeta de salida no puede estar dentro del repo
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import {
  CatalogOutputSchema,
  LegacyCategoriesSchema,
  LegacyInstructorsSchema,
  type CatalogOutput,
  type MappingFile,
} from './legacy-schema.ts';
import { buildMapping, sha256, validateMapping } from './legacy-mapping.ts';
import { convertCatalog, parseAdmin, parseCatalog } from './legacy-convert.ts';
import {
  EXPECTED,
  buildReport,
  compareToExpected,
  computeStats,
  stopReasons,
  videoListForUpload,
} from './legacy-report.ts';
import { stripBom } from './legacy-util.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const LEGACY_DOCS = resolve(ROOT, '..', 'Studiare-legacy', 'docs');
const DEFAULT_OUT = resolve(ROOT, '..', 'Studiare-legacy', 'salida-m1');

export class DryRunError extends Error {
  override name = 'DryRunError';
}

export function assertOutsideRepo(target: string, repoRoot = ROOT): void {
  const rel = relative(resolve(repoRoot), resolve(target));
  if (rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[a-z]:/i.test(rel))) {
    throw new DryRunError(
      `La carpeta de salida ${target} está dentro del repo. Usa una fuera de él`,
    );
  }
}

export function readJson(path: string): unknown {
  return JSON.parse(stripBom(readFileSync(path, 'utf8')));
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

/** Paso 1. Copia cada entrada a la carpeta de salida y comprueba que la copia tenga la misma huella */
export function isolateInputs(
  files: { name: string; path: string }[],
  outDir: string,
): { name: string; sha256: string; copy: string }[] {
  const dir = join(outDir, 'entrada');
  mkdirSync(dir, { recursive: true });
  const result = files.map((file) => {
    const before = sha256(readFileSync(file.path));
    const copy = join(dir, basename(file.path));
    copyFileSync(file.path, copy);
    if (sha256(readFileSync(copy)) !== before) {
      throw new DryRunError(`La copia de ${file.name} no tiene la misma huella`);
    }
    return { name: file.name, sha256: before, copy };
  });
  writeFileSync(
    join(dir, 'huellas.json'),
    `${JSON.stringify(Object.fromEntries(result.map((r) => [r.name, r.sha256])), null, 2)}\n`,
  );
  return result;
}

export interface DryRunOptions {
  admin: string;
  catalogo: string;
  instructores?: string;
  categorias?: string;
  mapeo: string;
  salida: string;
  expected?: typeof EXPECTED | null;
  date?: string;
  repoRoot?: string;
}

export interface DryRunOutcome {
  stopped: string[];
  reportPath: string;
  catalogPath: string | null;
}

export function runDryRun(options: DryRunOptions): DryRunOutcome {
  assertOutsideRepo(options.salida, options.repoRoot);
  mkdirSync(options.salida, { recursive: true });
  const files = [
    { name: 'admin-cursos.json', path: options.admin },
    { name: 'catalogo.json', path: options.catalogo },
    ...(options.instructores ? [{ name: 'instructores.json', path: options.instructores }] : []),
    ...(options.categorias ? [{ name: 'categorias.json', path: options.categorias }] : []),
  ];
  const isolated = isolateInputs(files, options.salida);
  const copyOf = (name: string): string | undefined => isolated.find((i) => i.name === name)?.copy;

  const requiredCopy = (name: string): string => {
    const copy = copyOf(name);
    if (!copy) throw new DryRunError(`Falta ${name}`);
    return copy;
  };
  const admin = parseAdmin(readJson(requiredCopy('admin-cursos.json')));
  const { catalog } = parseCatalog(readJson(requiredCopy('catalogo.json')));
  const instructorsPath = copyOf('instructores.json');
  const instructors = instructorsPath
    ? LegacyInstructorsSchema.parse(readJson(instructorsPath))
    : [];
  const categoriesPath = copyOf('categorias.json');
  const categorySlugs = categoriesPath
    ? LegacyCategoriesSchema.parse(readJson(categoriesPath)).map((c) => c.slug)
    : undefined;
  const mapping: MappingFile = validateMapping(readJson(options.mapeo), admin.courses);

  const result = convertCatalog({
    courses: admin.courses,
    catalog,
    instructors,
    mapping,
    categorySlugs,
  });
  const stats = computeStats(admin.courses, result, mapping, { courses: admin.rejected.length });
  const expected = options.expected === undefined ? EXPECTED : (options.expected ?? {});
  const comparisons = compareToExpected(stats, expected);
  const stopped = [
    ...stopReasons(comparisons),
    ...(admin.rejected.length > 0
      ? [`${admin.rejected.length} cursos rechazados por su forma`]
      : []),
  ];

  const reportPath = join(options.salida, 'informe-corrida-seca.md');
  writeFileSync(
    reportPath,
    buildReport({
      date: options.date ?? new Date().toISOString().slice(0, 10),
      inputs: isolated.map(({ name, sha256: hash }) => ({ name, sha256: hash })),
      result,
      stats,
      comparisons,
      mapping,
      stopped,
      rejectedCourses: admin.rejected,
    }),
  );
  if (stopped.length > 0) return { stopped, reportPath, catalogPath: null };

  const output: CatalogOutput = CatalogOutputSchema.parse({
    schemaVersion: 1,
    note: 'Formato provisional de M1. Los tipos definitivos son los de F1 en src/data/schemas/catalog.ts',
    instructors: result.instructors,
    tables: result.placed,
    held: result.held,
  });
  const catalogPath = join(options.salida, 'catalogo-m1.json');
  writeFileSync(catalogPath, `${JSON.stringify(output, null, 2)}\n`);
  writeFileSync(
    join(options.salida, 'videos-subida.json'),
    `${JSON.stringify(videoListForUpload(result.videos), null, 2)}\n`,
  );
  return { stopped, reportPath, catalogPath };
}

export function main(args: string[]): number {
  const [command, ...rest] = args;
  const out = resolve(option(rest, '--salida') ?? DEFAULT_OUT);
  const admin = resolve(option(rest, '--admin') ?? join(LEGACY_DOCS, 'admin-cursos.json'));
  try {
    assertOutsideRepo(out);
    if (command === 'mapeo') {
      const plan = resolve(option(rest, '--plan') ?? join(ROOT, 'docs', 'PLAN_PREGRADO.md'));
      const parsed = parseAdmin(readJson(admin));
      const mapping = buildMapping(readFileSync(plan, 'utf8'), parsed.courses);
      mkdirSync(out, { recursive: true });
      const target = join(out, 'mapeo-cursos.json');
      if (existsSync(target) && !rest.includes('--reemplazar')) {
        throw new DryRunError(
          `${target} ya existe y puede traer decisiones de Paco. Usa --reemplazar`,
        );
      }
      writeFileSync(target, `${JSON.stringify(mapping, null, 2)}\n`);
      console.log(`Mapeo escrito en ${target}`);
      return 0;
    }
    if (command === 'seco') {
      const instructores = resolve(
        option(rest, '--instructores') ?? join(LEGACY_DOCS, 'instructores.json'),
      );
      const categorias = resolve(
        option(rest, '--categorias') ?? join(LEGACY_DOCS, 'categorias.json'),
      );
      const outcome = runDryRun({
        admin,
        catalogo: resolve(option(rest, '--catalogo') ?? join(LEGACY_DOCS, 'catalogo.json')),
        instructores: existsSync(instructores) ? instructores : undefined,
        categorias: existsSync(categorias) ? categorias : undefined,
        mapeo: resolve(option(rest, '--mapeo') ?? join(out, 'mapeo-cursos.json')),
        salida: out,
        expected: rest.includes('--sin-esperados') ? null : EXPECTED,
      });
      console.log(`Informe en ${outcome.reportPath}`);
      if (outcome.stopped.length > 0) {
        console.error(`Detenido. ${outcome.stopped.join('. ')}`);
        return 1;
      }
      console.log(`Catálogo en ${outcome.catalogPath}`);
      return 0;
    }
    console.error('Uso. legacy:seco -- mapeo | seco [opciones]. Mira el encabezado del script');
    return 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  process.exitCode = main(process.argv.slice(2));
}
