// La búsqueda de la lista de apuntes. Recorre los títulos y las líneas sin importar acentos ni mayúsculas, y mide el uso
// (B15, 1.5). Una búsqueda cuenta cuando el alumno deja de teclear, y solo dice cuántos apuntes dio en rangos, nunca lo
// que buscó
import { useDeferredValue, useEffect, useMemo } from 'react';
import { resultBandOf, track } from '@/data/analytics/catalog';
import type { Outline } from '@/data/schemas/outlines';
import { searchOutlines, searchTerms, type OutlineHit } from '@/engines/outlineSearch';

/** Cuánto espera sin teclear antes de medir una búsqueda, para no medir cada letra */
const SEARCH_MEASURE_IDLE_MS = 1500;

export function useOutlineSearch(outlines: readonly Outline[], query: string) {
  const deferred = useDeferredValue(query);
  const searching = searchTerms(deferred).length > 0;
  const hits = useMemo(() => {
    const found = new Map<string, OutlineHit>();
    for (const hit of searchOutlines(outlines, deferred)) found.set(hit.outlineId, hit);
    return found;
  }, [outlines, deferred]);
  const total = hits.size;
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => {
      track('outline_search_used', { results: resultBandOf(total) });
    }, SEARCH_MEASURE_IDLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [searching, deferred, total]);
  return { searching, hits };
}
