// La búsqueda de la pantalla y su dirección. Lo que se teclea se ve al momento y la dirección se pone al día un instante
// después, sin dejar un paso en el historial por cada letra. Un enlace con otra búsqueda, o ir atrás, cambia la pantalla
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import type { SearchView } from '../../explore/searchView';
import { paramsWithSearch, searchFromParams, searchKey, type HubSearch } from './hubSearch';

const URL_DELAY_MS = 250;

export function useHubSearch() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const locationKey = location.key;
  const state: unknown = location.state;
  const [search, setSearch] = useState<HubSearch>(() => searchFromParams(params));
  const asked = searchKey(params);
  const [seen, setSeen] = useState({ locationKey, asked });
  // Una dirección nueva manda si pide otra búsqueda. La que escribe esta pantalla ya trae lo mismo que se ve
  if (seen.locationKey !== locationKey) {
    setSeen({ locationKey, asked });
    if (seen.asked !== asked) setSearch(searchFromParams(params));
  }

  const written = searchKey(paramsWithSearch(params, search));
  useEffect(() => {
    if (written === asked) return;
    const timer = setTimeout(() => {
      // Primero se anota, para que al llegar la dirección propia no se lea como una de afuera
      setSeen((current) => ({ ...current, asked: written }));
      setParams((current) => paramsWithSearch(current, search), { replace: true, state });
    }, URL_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [written, asked, search, setParams, state]);

  const change = useCallback((patch: Partial<SearchView>) => {
    setSearch((current) => ({ open: true, view: { ...current.view, ...patch } }));
  }, []);
  const open = useCallback((patch: Partial<SearchView> = {}) => {
    setSearch({ open: true, view: { ...searchFromParams(new URLSearchParams()).view, ...patch } });
  }, []);
  const close = useCallback(() => {
    setSearch(searchFromParams(new URLSearchParams()));
  }, []);
  return { ...search, change, openWith: open, close };
}
