// Enviar todo a aprobación, sin detenerse en el primer rechazo. Los pasos llegan en el orden en que se pueden enviar
// (las clases de una unidad, la unidad, y al final el curso). Si una clase no se puede enviar se saltan solo su unidad
// y el curso, que dependen de ella, y se sigue con lo demás. Si una unidad no se puede enviar se salta el curso. Al
// final sale una sola cuenta, con cuántos se enviaron, cuáles no y por qué, y cuáles se saltaron por eso.

export interface DraftStep {
  kind: 'lesson' | 'block' | 'subject';
  id: string;
  /** Cómo se nombra en un aviso, por ejemplo «la clase Corazón» */
  what: string;
  /** La unidad de una clase. Si la clase falla, esa unidad no se envía */
  unitId?: string;
}

export interface SubmitOutcome {
  /** Cuántos pasos quedaron enviados */
  sent: number;
  /** Los que la base rechazó, con su motivo ya en texto */
  failed: { what: string; why: string }[];
  /** Los que ni se intentaron, porque dependían de uno rechazado */
  skipped: string[];
}

/**
 * Envía cada paso con send, que devuelve null si salió bien o el motivo del rechazo. No lanza. Un rechazo no detiene
 * lo que no depende de él
 */
export async function submitDrafts(
  steps: readonly DraftStep[],
  send: (step: DraftStep) => Promise<string | null>,
): Promise<SubmitOutcome> {
  const outcome: SubmitOutcome = { sent: 0, failed: [], skipped: [] };
  const blockedUnits = new Set<string>();
  let courseBlocked = false;
  for (const step of steps) {
    const blocked =
      (step.kind === 'block' && blockedUnits.has(step.id)) ||
      (step.kind === 'subject' && courseBlocked);
    if (blocked) {
      outcome.skipped.push(step.what);
      continue;
    }
    const why = await send(step);
    if (why === null) {
      outcome.sent += 1;
      continue;
    }
    outcome.failed.push({ what: step.what, why });
    if (step.kind === 'lesson' && step.unitId !== undefined) blockedUnits.add(step.unitId);
    // El curso depende de la clase y de la unidad que no se pudieron enviar
    if (step.kind !== 'subject') courseBlocked = true;
  }
  return outcome;
}
