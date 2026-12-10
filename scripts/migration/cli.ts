// Importación de alumnos y compras de studiare.mx (M2, 8.3 del plan de pregrado). Corre fuera del repo.
//
// Uso (ver docs/MIGRACION-ALUMNOS.md)
//   npm run migration:students -- columnas  --salida <carpeta>
//       Escribe mapeo-columnas.json, que se edita el día del export real
//   npm run migration:students -- indice    --catalogo <catalogo-m1.json> --mapeo <mapeo-cursos.json> --salida <carpeta>
//       Arma indice-cursos.json (curso viejo a lo que da) con los archivos que dejó M1
//   npm run migration:students -- sintetico --indice <indice-cursos.json> --salida <carpeta> [--formato csv|json] [--semilla n]
//       Genera alumnos e inscripciones inventados
//   npm run migration:students:dry -- --alumnos <archivo> --inscripciones <archivo> --indice <indice-cursos.json>
//       --salida <carpeta> [--columnas <mapeo-columnas.json>] [--inicio <fecha ISO con zona>] [--fixture solo en seco]
//       En seco. No escribe en ningún servidor. Dice cuántas cuentas y accesos crearía
//   npm run migration:students -- seco-servidor ...mismos argumentos
//       En seco contra el servidor. Solo lee. Pide SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY
//   npm run migration:students -- cargar ...mismos argumentos --carga-real --huella-plan <huella> [--acepto-pendientes <n>]
//       Carga real. Exige además STUDIARE_CARGA_ALUMNOS=SI. Solo con el sí expreso de Ricardo
//
// Privacidad. La salida estándar solo lleva conteos y números de renglón. Los errores que no son propios se
// resumen con su tipo, porque el mensaje de un lector de JSON o de la red puede citar un dato
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { buildCourseIndex, parseCourseIndex, sha256 } from './course-index.ts';
import {
  compareWithServer,
  createServiceClient,
  loadPlan,
  type ImportClient,
  type LoadResult,
  type ServerComparison,
} from './load.ts';
import { DEFAULT_STARTS_AT, buildPlan, type ImportPlan } from './plan.ts';
import { extractEnrolments, extractStudents, readTable, stripBom } from './reader.ts';
import {
  planFile,
  reportJson,
  reportMarkdown,
  safeLine,
  summaryLines,
  type RunMeta,
} from './report.ts';
import {
  ColumnMapSchema,
  DEFAULT_COLUMN_MAP,
  ImportError,
  type ColumnMap,
  type CourseIndex,
} from './schema.ts';
import { generateSynthetic } from './synthetic.ts';
import { validateStudents } from './validate.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');

/** Ruta real, con los enlaces resueltos. Si no existe todavía, la del ancestro que sí existe más lo que falta */
function realPath(target: string): string {
  let current = resolve(target);
  const tail: string[] = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return resolve(target);
    tail.unshift(current.slice(parent.length).replace(/^[\\/]+/, ''));
    current = parent;
  }
  return join(realpathSync(current), ...tail);
}

/** Los datos de alumnos nunca viven en un repo de git, ni este ni otro, ni por un enlace que apunte a uno */
export function assertOutsideRepo(target: string, repoRoot = ROOT): void {
  const real = realPath(target);
  const rel = relative(realPath(repoRoot), real);
  const inside =
    rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[a-z]:/i.test(rel));
  let dir = real;
  let inGit = false;
  for (;;) {
    if (existsSync(join(dir, '.git'))) {
      inGit = true;
      break;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  if (inside || inGit) {
    throw new ImportError(
      'Una ruta de datos está dentro de un repositorio de git. Usa una carpeta fuera de cualquiera',
    );
  }
}

/** La fecha de inicio exige zona horaria explícita y se guarda en UTC, para que el plan no dependa de la máquina */
export function parseStart(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new ImportError(
      '--inicio exige fecha y hora con zona horaria, por ejemplo 2027-01-11T00:00:00-06:00',
    );
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ImportError('--inicio no es una fecha válida');
  return date.toISOString();
}

export interface Io {
  out(line: string): void;
}

export interface Deps {
  createClient?: (url: string, key: string) => Promise<ImportClient>;
  now?: () => Date;
}

type Env = Readonly<Record<string, string | undefined>>;

function parseArgs(argv: readonly string[]): { command: string; flags: Map<string, string> } {
  const [command = '', ...rest] = argv;
  const flags = new Map<string, string>();
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i] ?? '';
    if (!arg.startsWith('--')) throw new ImportError('Argumento inesperado');
    const next = rest[i + 1];
    if (next === undefined || next.startsWith('--')) flags.set(arg.slice(2), 'true');
    else {
      flags.set(arg.slice(2), next);
      i += 1;
    }
  }
  return { command, flags };
}

function need(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined || value === 'true') throw new ImportError(`Falta --${name}`);
  return value;
}

function readJsonFile(path: string): { json: unknown; sha: string } {
  const buffer = readFileSync(path);
  try {
    return { json: JSON.parse(stripBom(buffer.toString('utf8'))), sha: sha256(buffer) };
  } catch {
    throw new ImportError('Un archivo JSON de configuración no es válido');
  }
}

function writeJson(dir: string, name: string, data: unknown): void {
  writeFileSync(join(dir, name), `${JSON.stringify(data, null, 2)}\n`);
}

interface Prepared {
  plan: ImportPlan;
  inputs: RunMeta['inputs'];
}

function prepare(flags: Map<string, string>, command: string): Prepared {
  const allowFixture = flags.get('fixture') === 'true';
  if (allowFixture && command !== 'seco') {
    throw new ImportError('--fixture solo vale en el comando seco');
  }
  const studentsPath = need(flags, 'alumnos');
  const enrolmentsPath = need(flags, 'inscripciones');
  const indexPath = need(flags, 'indice');
  const out = need(flags, 'salida');
  assertOutsideRepo(out);
  if (!allowFixture) for (const path of [studentsPath, enrolmentsPath]) assertOutsideRepo(path);

  let map: ColumnMap = DEFAULT_COLUMN_MAP;
  const inputs: RunMeta['inputs'] = [];
  const columnsPath = flags.get('columnas');
  if (columnsPath) {
    const { json, sha } = readJsonFile(columnsPath);
    const parsed = ColumnMapSchema.safeParse(json);
    if (!parsed.success) throw new ImportError('El mapeo de columnas no cumple su forma');
    map = parsed.data;
    inputs.push({ name: 'mapeo-columnas.json', sha256: sha });
  }
  const indexFile = readJsonFile(indexPath);
  const index: CourseIndex = parseCourseIndex(indexFile.json);
  inputs.push({ name: 'indice-cursos.json', sha256: indexFile.sha });

  const studentsBuffer = readFileSync(studentsPath);
  const enrolmentsBuffer = readFileSync(enrolmentsPath);
  inputs.unshift(
    { name: 'alumnos', sha256: sha256(studentsBuffer) },
    { name: 'inscripciones', sha256: sha256(enrolmentsBuffer) },
  );
  const studentsTable = readTable(studentsBuffer.toString('utf8'), studentsPath, map.delimiter);
  const enrolmentsTable = readTable(
    enrolmentsBuffer.toString('utf8'),
    enrolmentsPath,
    map.delimiter,
  );
  const students = validateStudents(extractStudents(studentsTable, map));
  const enrolments = extractEnrolments(enrolmentsTable, map);
  const startsFlag = flags.get('inicio');
  const starts = startsFlag === undefined ? undefined : parseStart(startsFlag);
  const plan = buildPlan({
    students,
    enrolments,
    index,
    dateOrder: map.dateOrder,
    startsAt: starts ?? DEFAULT_STARTS_AT,
  });
  return { plan, inputs };
}

function writeReports(
  outDir: string,
  plan: ImportPlan,
  meta: RunMeta,
  now: Date,
  prefix: string,
): void {
  mkdirSync(outDir, { recursive: true });
  writeJson(outDir, `${prefix}.json`, reportJson(plan, meta));
  writeFileSync(
    join(outDir, `${prefix}.md`),
    reportMarkdown(plan, meta, now.toISOString().slice(0, 10)),
  );
  writeJson(outDir, 'plan-carga.json', planFile(plan));
}

async function clientFromEnv(env: Env, deps: Deps): Promise<ImportClient> {
  const url = (env.SUPABASE_URL ?? '').trim();
  const key = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (url === '' || key === '') {
    throw new ImportError('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno');
  }
  return (deps.createClient ?? createServiceClient)(url, key);
}

/** El detalle de un error que puede traer datos del archivo va a la carpeta de salida, nunca a pantalla */
function writeErrorDetail(error: ImportError, flags: Map<string, string> | undefined): void {
  const out = flags?.get('salida');
  if (error.detail === undefined || out === undefined || out === 'true') return;
  try {
    assertOutsideRepo(out);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'detalle-error.txt'), `${error.detail}\n`);
  } catch {
    // Sin carpeta válida el detalle simplemente no se guarda
  }
}

export async function main(
  argv: readonly string[],
  env: Env,
  io: Io,
  deps: Deps = {},
): Promise<number> {
  const say = (lines: readonly string[]): void => {
    for (const line of lines) io.out(safeLine(line));
  };
  let outFlags: Map<string, string> | undefined;
  try {
    const parsed = parseArgs(argv);
    const { command, flags } = parsed;
    outFlags = flags;
    const now = (deps.now ?? (() => new Date()))();

    if (command === 'columnas') {
      const out = need(flags, 'salida');
      assertOutsideRepo(out);
      mkdirSync(out, { recursive: true });
      writeJson(out, 'mapeo-columnas.json', DEFAULT_COLUMN_MAP);
      say(['Se escribió mapeo-columnas.json. Ajusta los nombres de columna al export real']);
      return 0;
    }

    if (command === 'indice') {
      const out = need(flags, 'salida');
      assertOutsideRepo(out);
      const catalog = readJsonFile(need(flags, 'catalogo'));
      const mapping = readJsonFile(need(flags, 'mapeo'));
      const index = buildCourseIndex(catalog.json, mapping.json, {
        catalogSha256: catalog.sha,
        mappingSha256: mapping.sha,
      });
      mkdirSync(out, { recursive: true });
      writeJson(out, 'indice-cursos.json', index);
      const mapped = index.courses.filter((c) => c.status === 'mapped');
      const grants = (scope: string): number =>
        mapped.reduce((n, c) => n + c.grants.filter((g) => g.scope === scope).length, 0);
      say([
        `Cursos ${index.courses.length}, ubicados ${mapped.length}, pendientes ${index.courses.length - mapped.length}`,
        `Cursos que dan bloque ${mapped.filter((c) => c.grants.some((g) => g.scope === 'block')).length}, que dan clases ${mapped.filter((c) => c.grants.some((g) => g.scope === 'lesson')).length}`,
        `Bloques compartidos dados por clases ${mapped.filter((c) => c.note !== null).length}`,
        `Llaves de clase ${grants('lesson')}, de bloque ${grants('block')}`,
      ]);
      return 0;
    }

    if (command === 'sintetico') {
      const out = need(flags, 'salida');
      assertOutsideRepo(out);
      const index = parseCourseIndex(readJsonFile(need(flags, 'indice')).json);
      const format = flags.get('formato') === 'json' ? 'json' : 'csv';
      const seedText = flags.get('semilla');
      const result = generateSynthetic(index, {
        format,
        ...(seedText !== undefined ? { seed: Number(seedText) } : {}),
      });
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, result.studentsFile), result.studentsText);
      writeFileSync(join(out, result.enrolmentsFile), result.enrolmentsText);
      say([
        `Se escribieron ${result.studentsFile} con ${result.expected.studentRows} alumnos y ${result.enrolmentsFile} con ${result.expected.enrolmentRows} inscripciones. Todo inventado`,
      ]);
      return 0;
    }

    if (command === 'seco' || command === 'seco-servidor' || command === 'cargar') {
      const { plan, inputs } = prepare(flags, command);
      const out = need(flags, 'salida');
      const meta: RunMeta = { mode: command === 'cargar' ? 'carga' : command, inputs };

      if (command === 'seco') {
        writeReports(out, plan, meta, now, 'reporte-alumnos');
        say(summaryLines(plan, meta));
        say([`Reporte en la carpeta de salida (reporte-alumnos.md y reporte-alumnos.json)`]);
        return plan.counts.mismatches.length === 0 ? 0 : 1;
      }

      if (command === 'seco-servidor') {
        const client = await clientFromEnv(env, deps);
        const server: ServerComparison = await compareWithServer(plan, client);
        const withServer: RunMeta = { ...meta, server };
        writeReports(out, plan, withServer, now, 'reporte-alumnos-servidor');
        say(summaryLines(plan, withServer));
        return plan.counts.mismatches.length === 0 &&
          server.missingKeys.length === 0 &&
          server.blockProblems.length === 0
          ? 0
          : 1;
      }

      // Carga real. Todas las compuertas se revisan antes de tocar el servidor
      if (flags.get('carga-real') !== 'true') {
        throw new ImportError('La carga real exige la bandera --carga-real');
      }
      if (plan.counts.mismatches.length > 0) {
        throw new ImportError('Los conteos del plan no cuadran, no se carga');
      }
      if (flags.get('huella-plan') !== plan.fingerprint) {
        throw new ImportError(
          'La huella del plan no coincide con --huella-plan. Corre el en seco con estos mismos archivos y usa su huella',
        );
      }
      if (env.STUDIARE_CARGA_ALUMNOS !== 'SI') {
        throw new ImportError(
          'La carga real exige STUDIARE_CARGA_ALUMNOS=SI, que se pone con el sí expreso de Ricardo',
        );
      }
      const pending = plan.counts.enrolments.pending;
      if (pending > 0 && flags.get('acepto-pendientes') !== String(pending)) {
        throw new ImportError(
          `Hay ${pending} inscripciones pendientes que no darán acceso. Para cargar aun así, pasa --acepto-pendientes ${pending}`,
        );
      }
      const client = await clientFromEnv(env, deps);
      const load: LoadResult = await loadPlan(plan, client);
      const withLoad: RunMeta = { ...meta, load };
      writeReports(out, plan, withLoad, now, 'reporte-carga');
      say(summaryLines(plan, withLoad));
      return load.failures.length === 0 && load.mismatches.length === 0 ? 0 : 1;
    }

    throw new ImportError(
      'Comando desconocido. Usa columnas, indice, sintetico, seco, seco-servidor o cargar',
    );
  } catch (error) {
    if (error instanceof ImportError) {
      writeErrorDetail(error, outFlags);
      try {
        say([`Error. ${error.message}`]);
      } catch {
        io.out('Error. La corrida se detuvo');
      }
    } else {
      // Nunca se imprime el mensaje de un error ajeno. Puede citar un valor del archivo
      io.out(`Error inesperado de tipo ${error instanceof Error ? error.name : 'desconocido'}`);
    }
    return 1;
  }
}

if (process.argv[1]?.endsWith('cli.ts')) {
  const [, , ...args] = process.argv;
  process.exitCode = await main(args, process.env, {
    out: (line) => {
      console.log(line);
    },
  });
}
