// Catálogo de mazos precargados, cargado bajo demanda para no pesar en el JavaScript inicial.
import { useEffect, useState } from 'react';
import { isPregradoBuild } from '@/config/audience';
import type { DemoDeckFile } from '@/data/schemas/content';

let cache: Promise<DemoDeckFile[]> | null = null;

/** Los mazos precargados son los del ENARM. En pregrado no hay catálogo y sus archivos no se bajan */
export function loadCatalog(): Promise<DemoDeckFile[]> {
  if (isPregradoBuild()) return Promise.resolve([]);
  cache ??= import('@/demo/content/decks').then((module) => module.loadDemoDecks());
  return cache;
}

export function useDeckCatalog(): DemoDeckFile[] | undefined {
  const [catalog, setCatalog] = useState<DemoDeckFile[]>();
  useEffect(() => {
    let alive = true;
    void loadCatalog().then((decks) => {
      if (alive) setCatalog(decks);
    });
    return () => {
      alive = false;
    };
  }, []);
  return catalog;
}
