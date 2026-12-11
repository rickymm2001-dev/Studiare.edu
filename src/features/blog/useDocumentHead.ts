// Pone en el <head> lo que describe la pantalla abierta, el título, la descripción, el enlace canónico y Open Graph, y
// al salir deja todo como estaba. Trabaja con el DOM y no con elementos de React porque debe reemplazar las etiquetas
// fijas de index.html (descripción, og:title...) y volver a ellas después, y porque cada valor entra como texto del DOM,
// nunca como HTML. Los datos estructurados JSON-LD no pasan por aquí, los pinta la pantalla de la entrada como un
// elemento de React, porque en la app nadie crea etiquetas script a mano (architecture.test.ts)
import { useEffect } from 'react';

export interface HeadSpec {
  /** Si falta no se toca el título, que ya pone la pantalla con ScreenHeader */
  title?: string;
  description: string;
  canonical: string;
  /** og:type, website o article */
  ogType: 'website' | 'article';
}

type Restore = () => void;

function setMeta(attribute: 'name' | 'property', key: string, content: string): Restore {
  const selector = `meta[${attribute}="${key}"]`;
  const existing = document.head.querySelector<HTMLMetaElement>(selector);
  if (existing) {
    const before = existing.getAttribute('content');
    existing.setAttribute('content', content);
    return () => {
      if (before === null) existing.removeAttribute('content');
      else existing.setAttribute('content', before);
    };
  }
  const created = document.createElement('meta');
  created.setAttribute(attribute, key);
  created.setAttribute('content', content);
  document.head.appendChild(created);
  return () => {
    created.remove();
  };
}

function setCanonical(href: string): Restore {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (existing) {
    const before = existing.getAttribute('href');
    existing.setAttribute('href', href);
    return () => {
      if (before === null) existing.removeAttribute('href');
      else existing.setAttribute('href', before);
    };
  }
  const created = document.createElement('link');
  created.setAttribute('rel', 'canonical');
  created.setAttribute('href', href);
  document.head.appendChild(created);
  return () => {
    created.remove();
  };
}

/** Aplica las etiquetas y devuelve cómo deshacerlas. Se exporta para probarla sin React */
export function applyHead(spec: HeadSpec): Restore {
  const restores: Restore[] = [];
  if (spec.title !== undefined) {
    const before = document.title;
    document.title = spec.title;
    restores.push(() => {
      document.title = before;
    });
  }
  restores.push(setMeta('name', 'description', spec.description));
  restores.push(setCanonical(spec.canonical));
  restores.push(setMeta('property', 'og:type', spec.ogType));
  restores.push(setMeta('property', 'og:url', spec.canonical));
  restores.push(setMeta('property', 'og:description', spec.description));
  if (spec.title !== undefined) restores.push(setMeta('property', 'og:title', spec.title));
  return () => {
    for (const restore of restores.reverse()) restore();
  };
}

/** Aplica spec mientras la pantalla está abierta. null no hace nada (por ejemplo mientras carga) */
export function useDocumentHead(spec: HeadSpec | null): void {
  // La clave del efecto es el contenido, para no rehacer las etiquetas en cada render
  const key = spec === null ? '' : JSON.stringify(spec);
  useEffect(() => {
    if (key === '') return undefined;
    return applyHead(JSON.parse(key) as HeadSpec);
  }, [key]);
}
