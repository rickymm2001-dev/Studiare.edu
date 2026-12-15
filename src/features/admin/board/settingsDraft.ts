// El borrador de Configuración. Lo guardado, lo que se está cambiando y cuántas cosas faltan por guardar
import type { EmailDelivery } from '@/data/cloud/engagementContracts';
import { royaltyChanged, type RoyaltyRow } from './royaltyDraft';

export interface Values {
  open: boolean;
  delivery: EmailDelivery;
  /** null es que no se pudo leer. Lo demás se puede cambiar igual */
  royalty: RoyaltyRow[] | null;
}

export const samePaused = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((kind) => b.includes(kind));

/** Cuántas cosas cambiaron, contando cada tipo de correo por su lado */
export function countChanges(saved: Values, draft: Values): number {
  const paused = new Set([...saved.delivery.paused, ...draft.delivery.paused]);
  const kinds = [...paused].filter(
    (kind) => saved.delivery.paused.includes(kind) !== draft.delivery.paused.includes(kind),
  );
  return (
    Number(saved.open !== draft.open) +
    Number(saved.delivery.enabled !== draft.delivery.enabled) +
    Number(royaltyChanged(saved.royalty ?? [], draft.royalty ?? [])) +
    kinds.length
  );
}
