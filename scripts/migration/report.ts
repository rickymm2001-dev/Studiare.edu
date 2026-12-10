// Salidas de la corrida en seco. Dos destinos y reglas distintas
//   - Pantalla (salida estándar). Solo conteos y números de renglón. Nunca correos, nombres ni teléfonos.
//     safeLine lanza un error si una línea trae una arroba, así un descuido no filtra un correo a la consola
//     ni al chat
//   - Archivos en una carpeta fuera del repo. reporte-alumnos.json y reporte-alumnos.md llevan conteos, renglones
//     y motivos, sin correos. plan-carga.json lleva los correos y es lo único que los trae
// Los textos para Ricardo no usan el signo de dos puntos
import type { ServerComparison, LoadResult } from './load.ts';
import type { ImportPlan } from './plan.ts';

export function safeLine(line: string): string {
  if (line.includes('@')) {
    throw new Error('Una línea de salida traía una arroba y se bloqueó para no filtrar un correo');
  }
  return line;
}

export interface RunMeta {
  mode: 'seco' | 'seco-servidor' | 'carga';
  inputs: { name: string; sha256: string }[];
  /** Cuántos accesos al servidor se hicieron. En seco con archivos es cero */
  server?: ServerComparison;
  load?: LoadResult;
}

const REASON_TEXT: Record<string, string> = {
  renglon_mal_formado: 'Renglón mal formado',
  id_repetido: 'Identificador viejo repetido',
  correo_vacio: 'Correo vacío',
  correo_invalido: 'Correo inválido',
  correo_no_ascii: 'Correo con caracteres fuera de ASCII',
  correo_repetido: 'Correo repetido',
  sin_referencia_alumno: 'Sin identificador ni correo del alumno',
  alumno_inexistente: 'El alumno no está en la lista',
  alumno_rechazado: 'El alumno fue rechazado',
  alumno_en_conflicto: 'Identificador y correo apuntan a alumnos distintos',
  sin_referencia_curso: 'Sin identificador ni título del curso',
  curso_inexistente: 'El curso no existe en el mapeo',
  curso_ambiguo: 'El título coincide con varios cursos',
};

function reasonText(reason: string): string {
  return REASON_TEXT[reason] ?? reason;
}

function entries(record: Record<string, number>): [string, number][] {
  return Object.entries(record).sort(([a], [b]) => a.localeCompare(b));
}

/** Líneas para la pantalla. Solo números */
export function summaryLines(plan: ImportPlan, meta: RunMeta): string[] {
  const c = plan.counts;
  const lines: string[] = [];
  lines.push(
    meta.mode === 'carga' ? 'Modo carga real.' : `Modo ${meta.mode}. No se escribió nada.`,
  );
  lines.push(
    `Alumnos leídos ${c.students.read} = aceptados ${c.students.accepted} + rechazados ${c.students.rejected}`,
  );
  for (const [reason, n] of entries(c.students.rejectedByReason))
    lines.push(`  rechazados por ${reason} ${n}`);
  lines.push(
    `Inscripciones leídas ${c.enrolments.read} = con acceso ${c.enrolments.withAccess} + duplicadas ${c.enrolments.duplicates} + rechazadas ${c.enrolments.rejected} + pendientes ${c.enrolments.pending}`,
  );
  for (const [reason, n] of entries(c.enrolments.rejectedByReason))
    lines.push(`  rechazadas por ${reason} ${n}`);
  lines.push(
    `Cuentas a crear ${c.accounts.toCreate}, de ellas sin compras ${c.accounts.withoutPurchases}`,
  );
  lines.push(
    `Accesos a dar ${c.grants.total}, clases ${c.grants.byScope.lesson}, bloques ${c.grants.byScope.block}, materias ${c.grants.byScope.subject}`,
  );
  lines.push(`Vigencia del ${plan.startsAt.slice(0, 10)} al ${plan.endsAt.slice(0, 10)}`);
  if (plan.detail.pendingByCourse.length > 0) {
    lines.push(`Cursos pendientes con inscripciones ${plan.detail.pendingByCourse.length}`);
    for (const item of plan.detail.pendingByCourse)
      lines.push(`  curso ${item.cid} con ${item.enrolments} inscripciones`);
  }
  for (const note of plan.detail.notes)
    lines.push(
      `Nota curso ${note.cid} con ${note.enrolments} inscripciones, bloque compartido dado por clases`,
    );
  if (c.enrolments.withoutValidDate > 0)
    lines.push(
      `Inscripciones sin fecha reconocible ${c.enrolments.withoutValidDate} (no afecta los accesos)`,
    );
  lines.push(
    c.mismatches.length === 0
      ? 'Los conteos cuadran'
      : `LOS CONTEOS NO CUADRAN ${c.mismatches.length}`,
  );
  for (const mismatch of c.mismatches) lines.push(`  ${mismatch}`);
  lines.push(`Huella del plan ${plan.fingerprint}`);
  if (meta.server) {
    lines.push(
      `Servidor. Cuentas que ya existen ${meta.server.accountsExisting}, por crear ${meta.server.accountsToCreate}, llaves que faltan en el catálogo ${meta.server.missingKeys.length}`,
      `Servidor. Cuentas existentes sin correo confirmado ${meta.server.accountsUnconfirmed}, borradas ${meta.server.accountsDeleted}, que no recibirían accesos. Bloques con clases de otros cursos ${meta.server.blockProblems.length}`,
    );
  }
  if (meta.load) {
    const l = meta.load;
    lines.push(
      `Carga. Cuentas creadas ${l.accountsCreated}, ya existían ${l.accountsExisting}, accesos nuevos ${l.grantsGranted}, ya existían ${l.grantsExisting}, fallos ${l.failures.length}, sin accesos por cuenta sin confirmar o borrada ${l.skipped.length}`,
    );
    for (const item of l.skipped)
      lines.push(
        `  cuenta ${item.account} sin accesos, motivo ${item.reason}, accesos no dados ${item.grants}`,
      );
    for (const mismatch of l.mismatches) lines.push(`  NO CUADRA ${mismatch}`);
    for (const failure of l.failures)
      lines.push(
        `  fallo en la cuenta ${failure.account} paso ${failure.step} código ${failure.code}`,
      );
  }
  return lines.map(safeLine);
}

/** Renglones por motivo, para ubicar el problema en el archivo. Sin correos */
function rowsByReason(items: { line: number; reason: string }[]): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const item of items) map.set(item.reason, [...(map.get(item.reason) ?? []), item.line]);
  return map;
}

export function reportJson(plan: ImportPlan, meta: RunMeta): unknown {
  return {
    mode: meta.mode,
    inputs: meta.inputs,
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    fingerprint: plan.fingerprint,
    counts: plan.counts,
    rejectedStudents: plan.detail.rejectedStudents,
    rejectedEnrolments: plan.detail.rejectedEnrolments,
    duplicateEnrolments: plan.detail.duplicateEnrolments,
    pendingEnrolments: plan.detail.pendingEnrolments,
    pendingByCourse: plan.detail.pendingByCourse,
    notes: plan.detail.notes,
    accessByCourse: plan.detail.accessByCourse,
    server: meta.server ?? null,
    load: meta.load ?? null,
  };
}

/** Plan completo con correos. Es lo único que los lleva, y va solo a la carpeta de salida fuera del repo */
export function planFile(plan: ImportPlan): unknown {
  return {
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    fingerprint: plan.fingerprint,
    accounts: plan.accounts,
  };
}

function lineList(lines: number[], max = 40): string {
  const shown = lines.slice(0, max).join(', ');
  return lines.length > max ? `${shown} y ${lines.length - max} más` : shown;
}

export function reportMarkdown(plan: ImportPlan, meta: RunMeta, generatedAt: string): string {
  const c = plan.counts;
  const out: string[] = [];
  out.push('# Informe de la importación de alumnos');
  out.push('');
  out.push(`Generado ${generatedAt}. Modo ${meta.mode}. Este informe no lleva correos ni nombres.`);
  out.push('');
  out.push('## Archivos de entrada');
  for (const input of meta.inputs) out.push(`- ${input.name} con huella ${input.sha256}`);
  out.push('');
  out.push('## Conteos');
  out.push('');
  out.push('| Concepto | Cantidad |');
  out.push('|---|---|');
  out.push(`| Alumnos leídos | ${c.students.read} |`);
  out.push(`| Alumnos aceptados | ${c.students.accepted} |`);
  out.push(`| Alumnos rechazados | ${c.students.rejected} |`);
  out.push(`| Inscripciones leídas | ${c.enrolments.read} |`);
  out.push(`| Con acceso | ${c.enrolments.withAccess} |`);
  out.push(`| Duplicadas | ${c.enrolments.duplicates} |`);
  out.push(`| Rechazadas | ${c.enrolments.rejected} |`);
  out.push(`| Pendientes | ${c.enrolments.pending} |`);
  out.push(`| Cuentas a crear | ${c.accounts.toCreate} |`);
  out.push(`| Cuentas sin compras | ${c.accounts.withoutPurchases} |`);
  out.push(`| Accesos a clases | ${c.grants.byScope.lesson} |`);
  out.push(`| Accesos a bloques | ${c.grants.byScope.block} |`);
  out.push(`| Accesos a materias | ${c.grants.byScope.subject} |`);
  out.push(`| Accesos en total | ${c.grants.total} |`);
  out.push('');
  out.push(
    c.mismatches.length === 0
      ? 'Los conteos cuadran. Alumnos leídos igual a aceptados más rechazados. Inscripciones leídas igual a accesos más duplicadas más rechazadas más pendientes.'
      : `Los conteos no cuadran, hay ${c.mismatches.length} diferencias.`,
  );
  for (const mismatch of c.mismatches) out.push(`- ${mismatch}`);
  out.push('');
  out.push(
    `Vigencia de los accesos del ${plan.startsAt.slice(0, 10)} al ${plan.endsAt.slice(0, 10)}. Origen migración.`,
  );
  out.push('');
  out.push('Huella del plan, que la carga real exige para cargar lo mismo que se revisó');
  out.push('');
  out.push('```');
  out.push(plan.fingerprint);
  out.push('```');
  out.push('');
  out.push('## Alumnos rechazados');
  out.push('');
  const students = rowsByReason(plan.detail.rejectedStudents);
  if (students.size === 0) out.push('Ninguno.');
  for (const [reason, lines] of [...students].sort(([a], [b]) => a.localeCompare(b)))
    out.push(`- ${reasonText(reason)}, ${lines.length}, renglones ${lineList(lines)}`);
  out.push('');
  out.push('## Inscripciones rechazadas');
  out.push('');
  const rejected = rowsByReason(plan.detail.rejectedEnrolments);
  if (rejected.size === 0) out.push('Ninguna.');
  for (const [reason, lines] of [...rejected].sort(([a], [b]) => a.localeCompare(b)))
    out.push(`- ${reasonText(reason)}, ${lines.length}, renglones ${lineList(lines)}`);
  out.push('');
  out.push('## Inscripciones duplicadas');
  out.push('');
  out.push(
    plan.detail.duplicateEnrolments.length === 0
      ? 'Ninguna.'
      : `Renglones ${lineList(plan.detail.duplicateEnrolments.map((item) => item.line))}. Cuentan una sola vez.`,
  );
  out.push('');
  out.push('## Cursos pendientes que Paco decide');
  out.push('');
  if (plan.detail.pendingByCourse.length === 0) out.push('Ninguno.');
  else {
    out.push(
      'Las inscripciones a estos cursos no dan acceso todavía. Cuando M1 los ubique, se vuelve a correr el en seco.',
    );
    out.push('');
    out.push('| Curso | Título | Motivo | Inscripciones |');
    out.push('|---|---|---|---|');
    for (const item of plan.detail.pendingByCourse)
      out.push(
        `| ${item.cid} | ${item.title.replace(/\|/g, '/')} | ${item.reason.replace(/\|/g, '/')} | ${item.enrolments} |`,
      );
  }
  out.push('');
  out.push('## Bloques compartidos dados por clases');
  out.push('');
  if (plan.detail.notes.length === 0) out.push('Ninguno.');
  else {
    out.push(
      'Estos cursos son un bloque de clases dentro de un bloque que comparten con otros cursos. Se dieron las clases del curso y no el bloque.',
    );
    out.push('');
    out.push('| Curso | Título | Inscripciones |');
    out.push('|---|---|---|');
    for (const item of plan.detail.notes)
      out.push(`| ${item.cid} | ${item.title.replace(/\|/g, '/')} | ${item.enrolments} |`);
  }
  out.push('');
  out.push('## Inscripciones con acceso por curso');
  out.push('');
  out.push('| Curso | Título | Inscripciones |');
  out.push('|---|---|---|');
  for (const item of plan.detail.accessByCourse)
    out.push(`| ${item.cid} | ${item.title.replace(/\|/g, '/')} | ${item.enrolments} |`);
  out.push('');
  if (meta.server) {
    out.push('## Contra el servidor');
    out.push('');
    out.push(
      `Cuentas que ya existen ${meta.server.accountsExisting}. Cuentas por crear ${meta.server.accountsToCreate}. Llaves que faltan en el catálogo ${meta.server.missingKeys.length}.`,
    );
    out.push(
      `Cuentas que ya existen sin correo confirmado ${meta.server.accountsUnconfirmed}. Cuentas borradas ${meta.server.accountsDeleted}. La carga no les da accesos.`,
    );
    for (const key of meta.server.missingKeys) out.push(`- ${key}`);
    for (const problem of meta.server.blockProblems)
      out.push(
        `- Bloque ${problem.block} trae ${problem.foreignLessons} clases de otros cursos o sin llave. La carga se niega`,
      );
    out.push('');
  }
  if (meta.load) {
    out.push('## Carga');
    out.push('');
    const l = meta.load;
    out.push(
      `Cuentas creadas ${l.accountsCreated}. Cuentas que ya existían ${l.accountsExisting}. Accesos nuevos ${l.grantsGranted}. Accesos que ya existían ${l.grantsExisting}. Fallos ${l.failures.length}. Sin accesos por cuenta sin confirmar o borrada ${l.skipped.length}.`,
    );
    for (const item of l.skipped)
      out.push(
        `- Cuenta ${item.account} del plan sin accesos, motivo ${item.reason}, accesos no dados ${item.grants}`,
      );
    for (const mismatch of l.mismatches) out.push(`- No cuadra. ${mismatch}`);
    for (const failure of l.failures)
      out.push(
        `- Cuenta ${failure.account} del plan, paso ${failure.step}, código ${failure.code}`,
      );
    out.push('');
  }
  return `${out.join('\n')}\n`;
}
