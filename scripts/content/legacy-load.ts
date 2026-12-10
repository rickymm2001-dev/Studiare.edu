// Carga real de M1 (8.2, paso 10). NO se conecta a nada. Lee el catalogo-m1.json de la corrida en seco y escribe
// un archivo .sql con la carga de UNA materia, fuera del repo, que luego corre el dueño con su token.
//
// Uso
//   npm run content:legacy:load -- <catalogo-m1.json> <subject:llave> <salida.sql> [--ensayo] [--extras <json>]
//
//   --ensayo  Recorta a un bloque, dos clases, un cuestionario y una pregunta de cada tipo, y termina en rollback
//   --extras  JSON fuera del repo que ubica clases pendientes (held) en un bloque, con título opcional
//             { "subject:x": { "lesson:c1": { "block": "block:x/y", "title": "Otro título" } } }
//
// El orden es ensayo, revisar el resultado y carga. Ver docs/CARGA_CONTENIDO.md
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertOutsideRepo } from './legacy-dry-run.ts';
import {
  LoadError,
  buildPayload,
  parseCatalog,
  parseExtras,
  renderSql,
  summarize,
} from './legacy-load-core.ts';
import { stripBom } from './legacy-util.ts';

function readJson(path: string): unknown {
  return JSON.parse(stripBom(readFileSync(path, 'utf8')));
}

export function main(args: string[]): number {
  try {
    const rehearsal = args.includes('--ensayo');
    const extrasAt = args.indexOf('--extras');
    const extrasPath = extrasAt >= 0 ? args[extrasAt + 1] : undefined;
    if (extrasAt >= 0 && (extrasPath === undefined || extrasPath.startsWith('--'))) {
      throw new LoadError(['Falta la ruta después de --extras']);
    }
    const positional = args.filter((arg, index) => {
      if (arg === '--ensayo' || arg === '--extras') return false;
      return !(extrasAt >= 0 && index === extrasAt + 1);
    });
    const [catalogPath, subjectKey, outPath] = positional;
    if (!catalogPath || !subjectKey || !outPath || positional.length !== 3) {
      console.error(
        'Uso. content:legacy:load -- <catalogo-m1.json> <subject:llave> <salida.sql> [--ensayo] [--extras <json>]',
      );
      return 2;
    }
    if (!/^subject:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(subjectKey)) {
      throw new LoadError([`La llave de materia ${subjectKey} no tiene la forma subject:slug`]);
    }
    const target = resolve(outPath);
    assertOutsideRepo(target);
    const catalog = parseCatalog(readJson(resolve(catalogPath)));
    const extras = extrasPath ? parseExtras(readJson(resolve(extrasPath))) : {};
    const { payload, report } = buildPayload(catalog, subjectKey, extras, { rehearsal });
    const { sql, tag } = renderSql(payload, { rehearsal });
    writeFileSync(target, sql, { encoding: 'utf8' });
    console.log(
      summarize(payload, report, { rehearsal, bytes: Buffer.byteLength(sql, 'utf8'), tag }),
    );
    console.log(`SQL en ${target}`);
    return 0;
  } catch (error) {
    if (error instanceof LoadError) {
      console.error('No se escribió el archivo.');
      for (const problem of error.problems) console.error(`- ${problem}`);
    } else {
      console.error(error instanceof Error ? error.message : String(error));
    }
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  process.exitCode = main(process.argv.slice(2));
}
