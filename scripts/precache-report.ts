// Mide lo que el service worker precarga en la primera visita y lo reparte por grupo. Sirve para repetir la
// medición de docs/PRECARGA.md y para comparar un build con otro.
// Uso:
//   node scripts/precache-report.ts dist                       lee dist/sw.js y los archivos de la carpeta
//   node scripts/precache-report.ts https://studiare.com.mx    baja /sw.js y mide cada archivo por la red
//   Con --simulate aplica la política de scripts/precache-policy.ts al grafo y estima el «después» sin compilar
//   Con --json ruta guarda el detalle por archivo
// Por la red hace peticiones de lectura, con pausa, de 8 en 8 como mucho. No manda ningún dato personal.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { get } from 'node:https';
import { join, resolve } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { precacheExclusions, type ChunkNode } from './precache-policy.ts';

/** Las rutas que lista el manifiesto de precarga que Workbox escribe en sw.js */
export function precacheEntriesOf(swSource: string): string[] {
  const list = /precacheAndRoute\(\[(.*?)\],\{/s.exec(swSource)?.[1] ?? '';
  return [...list.matchAll(/\{url:"([^"]+)"/g)].map((match) => match[1] as string);
}

export const GROUPS = [
  'JS inicial',
  'Pantallas del alumno de pregrado',
  'Pantallas de administración',
  'Pantallas del instructor',
  'Pantallas del promotor',
  'Pantallas del médico revisor',
  'ENARM en pausa',
  'Fuentes',
  'Imágenes de portada',
  'Iconos y logotipos',
  'Otros',
] as const;
export type Group = (typeof GROUPS)[number];

// Nombres de los archivos de cada pantalla, sin huella. Un trozo compartido se reparte según quién lo alcanza
const ROOT_NAMES: Record<
  Exclude<Group, 'JS inicial' | 'Pantallas del alumno de pregrado'>,
  string[]
> = {
  'Pantallas de administración': [
    'AdminArea',
    'AdminSettingsScreen',
    'AdminUsersScreen',
    'AiCostsScreen',
    'DemoDataScreen',
    'BillingAdminScreen',
    'bankAdminScreens',
    'CourseAdminArea',
    'CourseAccessAdminScreen',
    'CourseOrdersAdminScreen',
    'CourseRefundsAdminScreen',
    'CourseProductsAdminScreen',
    'CourseInstructorsAdminScreen',
    'AttributionAdminCard',
    'CommissionsAdminScreen',
    'CourseAlertsAdminScreen',
    'ReviewsAdminScreen',
    'CouponsAdminScreen',
    'InstructorProfilesAdminScreen',
    'BlogAdminScreen',
    'WaitlistAdminScreen',
    'PeopleScreen',
  ],
  'Pantallas del instructor': [
    'InstructorArea',
    'SubjectsScreen',
    'SubjectEditorScreen',
    'LessonEditorScreen',
    'StudentsScreen',
    'SalesScreen',
    'BookingScreen',
    'ProfileScreen',
  ],
  'Pantallas del promotor': ['InviteScreen'],
  'Pantallas del médico revisor': [
    'QuestionBankScreen',
    'QuestionEditorScreen',
    'AgreementScreen',
    'AiDraftsScreen',
    'ReportsScreen',
    'BankImportScreen',
    'AiAuditScreen',
    'PhysicianArea',
  ],
  'ENARM en pausa': [
    'QuestionScreen',
    'FeedbackScreen',
    'SessionSummaryScreen',
    'SimulatorSetupScreen',
    'TutorScreen',
    'PartyScreen',
    'ExamResultsScreen',
    'CalibrationAdminScreen',
  ],
  Fuentes: [],
  'Imágenes de portada': [],
  'Iconos y logotipos': [],
  Otros: [],
};

const hashless = (file: string) =>
  (file.split('/').pop() ?? file).replace(/-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/, '');

/** Archivos que comparten nombre con otro y se distinguen por lo que contienen, ver overridesOf */
type Overrides = Map<string, Group>;

function rootGroup(file: string, overrides: Overrides): Group | undefined {
  const forced = overrides.get(file);
  if (forced) return forced;
  const base = hashless(file);
  for (const [group, names] of Object.entries(ROOT_NAMES))
    if (names.includes(base)) return group as Group;
  return undefined;
}

export interface Measured {
  file: string;
  raw: number;
  compressed: number;
}

interface Graph {
  nodes: Map<string, ChunkNode>;
  initial: Set<string>;
}

/** Arma el grafo de importaciones leyendo el JavaScript de cada archivo. Los nombres salen del texto compilado */
export function graphOf(sources: Map<string, string>, indexHtml: string): Graph {
  const nodes = new Map<string, ChunkNode>();
  for (const [file, code] of sources) {
    const name = file.split('/').pop() as string;
    const dynamic = new Set(
      [...code.matchAll(/import\(\s*["`]\.\/([^"`]+\.js)["`]\s*\)/g)].map((m) => `assets/${m[1]}`),
    );
    const imports = new Set(
      [...code.matchAll(/(?:from|import)\s*["`]\.\/([^"`]+\.js)["`]/g)].map(
        (m) => `assets/${m[1]}`,
      ),
    );
    nodes.set(`assets/${name}`, {
      fileName: `assets/${name}`,
      imports: [...imports],
      dynamicImports: [...dynamic],
    });
  }
  const initial = new Set(
    [...indexHtml.matchAll(/(?:src|href)="[^"]*?(assets\/[^"]+\.js)"/g)].map((m) => m[1] as string),
  );
  return { nodes, initial };
}

/** Reparte cada archivo en un grupo. Los trozos compartidos van al grupo del alumno si los alcanza el alumno */
export function groupFiles(
  files: readonly string[],
  graph: Graph,
  overrides: Overrides,
): Map<string, Group> {
  const closure = (start: string[], withDynamic: boolean) => {
    const seen = new Set<string>();
    const stack = [...start];
    while (stack.length > 0) {
      const name = stack.pop() as string;
      const node = graph.nodes.get(name);
      if (!node || seen.has(name)) continue;
      seen.add(name);
      stack.push(...node.imports, ...(withDynamic ? node.dynamicImports : []));
    }
    return seen;
  };
  const initial = closure([...graph.initial], false);
  const reaching = new Map<string, Set<Group>>();
  for (const [name] of graph.nodes) {
    const group = rootGroup(name, overrides) ?? 'Pantallas del alumno de pregrado';
    const isDynamicTarget = [...graph.nodes.values()].some((n) => n.dynamicImports.includes(name));
    if (!isDynamicTarget && !rootGroup(name, overrides)) continue;
    for (const reached of closure([name], false)) {
      const set = reaching.get(reached) ?? new Set<Group>();
      set.add(group);
      reaching.set(reached, set);
    }
  }
  const result = new Map<string, Group>();
  for (const file of files) {
    if (file.endsWith('.woff2')) result.set(file, 'Fuentes');
    else if (/\.(png|svg|ico)$/.test(file)) result.set(file, 'Iconos y logotipos');
    else if (/\.(webp|jpe?g|avif)$/.test(file)) result.set(file, 'Imágenes de portada');
    else if (!file.endsWith('.js') && !file.endsWith('.css')) result.set(file, 'Otros');
    else if (initial.has(file)) result.set(file, 'JS inicial');
    else if (file.endsWith('.css')) result.set(file, 'Pantallas del alumno de pregrado');
    else {
      const groups = reaching.get(file) ?? new Set<Group>();
      const own = rootGroup(file, overrides);
      result.set(
        file,
        groups.has('Pantallas del alumno de pregrado') || groups.size === 0
          ? 'Pantallas del alumno de pregrado'
          : (own ?? ([...groups].sort()[0] as Group)),
      );
    }
  }
  return result;
}

/**
 * Dos nombres se repiten en el build. ExamScreen existe para el ENARM y para el examen parcial de pregrado, y el del ENARM
 * es el que importa examSession. bank-*.js tiene cuatro archivos y el del banco de demostración es el que trae buildDemoBank
 */
export function overridesOf(graph: Graph, sources: Map<string, string>): Overrides {
  const overrides: Overrides = new Map();
  for (const [file, node] of graph.nodes) {
    if (
      hashless(file) === 'ExamScreen' &&
      node.imports.some((name) => hashless(name) === 'examSession')
    )
      overrides.set(file, 'ENARM en pausa');
  }
  for (const [file, code] of sources)
    if (
      hashless(file) === 'bank' &&
      /buildDemoBank|questionBatches/.test(code) &&
      code.length > 400_000
    )
      overrides.set(file, 'ENARM en pausa');
  return overrides;
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await work(items[index] as T);
        await new Promise((done) => setTimeout(done, 30));
      }
    }),
  );
  return out;
}

/** Bytes que viajan por la red con el tipo de compresión pedido. node:https no descomprime, así que cuenta lo recibido */
function transferred(url: string, encoding: string): Promise<number> {
  return new Promise((done, fail) => {
    get(url, { headers: { 'accept-encoding': encoding } }, (response) => {
      let bytes = 0;
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
      });
      response.on('end', () => {
        done(bytes);
      });
      response.on('error', fail);
    }).on('error', fail);
  });
}

async function measureUrl(origin: string, file: string): Promise<Measured> {
  const url = `${origin}/${file}`;
  return {
    file,
    raw: await transferred(url, 'identity'),
    compressed: await transferred(url, 'br, gzip'),
  };
}

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(2);

async function main() {
  const args = process.argv.slice(2);
  const target = args.find(
    (arg) => !arg.startsWith('--') && args[args.indexOf(arg) - 1] !== '--json',
  );
  const jsonPath = args.includes('--json') ? args[args.indexOf('--json') + 1] : undefined;
  const simulate = args.includes('--simulate');
  if (!target)
    throw new Error(
      'Uso: node scripts/precache-report.ts <carpeta o dirección> [--simulate] [--json ruta]',
    );

  const isUrl = /^https?:\/\//.test(target);
  const origin = target.replace(/\/+$/, '');
  const dir = resolve(target);
  const text = async (file: string) =>
    isUrl
      ? await (await fetch(`${origin}/${file === 'index.html' ? '' : file}`)).text()
      : readFileSync(join(dir, file), 'utf8');

  const entries = precacheEntriesOf(await text('sw.js'));
  const indexHtml = await text('index.html');
  const jsFiles = entries.filter((file) => file.endsWith('.js'));
  const sources = new Map<string, string>();
  await mapLimit(jsFiles, 8, async (file) => sources.set(file, await text(file)));
  const graph = graphOf(sources, indexHtml);
  const overrides = overridesOf(graph, sources);

  let listed = entries;
  if (simulate) {
    const isApart = (chunk: ChunkNode) => {
      const group = rootGroup(chunk.fileName, overrides);
      return group !== undefined && group !== 'Pantallas del alumno de pregrado';
    };
    const exclusions = precacheExclusions(
      [...graph.nodes.values()].map((node) => ({
        ...node,
        isEntry: hashless(node.fileName) === 'index',
      })),
      isApart,
    );
    listed = entries.filter(
      (file) =>
        !exclusions.files.has(file) &&
        !exclusions.css.has(file) &&
        !/-(?:cyrillic|cyrillic-ext|greek|greek-ext|vietnamese|latin-ext)-.*\.woff2$/.test(file),
    );
  }

  const measured: Measured[] = isUrl
    ? await mapLimit(listed, 8, (file) => measureUrl(origin, file))
    : listed.map((file) => {
        const bytes = existsSync(join(dir, file)) ? readFileSync(join(dir, file)) : Buffer.alloc(0);
        return { file, raw: bytes.length, compressed: brotliCompressSync(bytes).length };
      });

  const groups = groupFiles(listed, graph, overrides);
  const table = new Map<Group, { files: number; raw: number; compressed: number }>();
  for (const item of measured) {
    const group = groups.get(item.file) ?? 'Otros';
    const row = table.get(group) ?? { files: 0, raw: 0, compressed: 0 };
    row.files += 1;
    row.raw += item.raw;
    row.compressed += item.compressed;
    table.set(group, row);
  }
  console.log('Grupo | archivos | MB sin comprimir | MB comprimido');
  for (const group of GROUPS) {
    const row = table.get(group);
    if (row) console.log(`${group} | ${row.files} | ${mb(row.raw)} | ${mb(row.compressed)}`);
  }
  const total = measured.reduce(
    (sum, item) => ({
      files: sum.files + 1,
      raw: sum.raw + item.raw,
      compressed: sum.compressed + item.compressed,
    }),
    { files: 0, raw: 0, compressed: 0 },
  );
  console.log(`Total | ${total.files} | ${mb(total.raw)} | ${mb(total.compressed)}`);
  if (jsonPath)
    writeFileSync(
      jsonPath,
      JSON.stringify(
        measured.map((m) => ({ ...m, group: groups.get(m.file) })),
        null,
        1,
      ),
    );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  await main();
}
