// Los tramos de un texto que cumplen la búsqueda, para resaltarlos. Compara sin acentos ni mayúsculas, igual que el
// buscador, y devuelve el texto tal como estaba
import { foldText } from '@/engines/cardSearch';

export interface TextPart {
  text: string;
  match: boolean;
}

/** Las palabras y frases que se buscan. Los campos como mazo:anato y lo que se niega no se resaltan */
export function searchTerms(query: string): string[] {
  const terms: string[] = [];
  for (const match of query.matchAll(/(-?)(?:([\p{L}]+):)?(?:"([^"]*)"|(\S+))/gu)) {
    const [, minus, field, phrase, word] = match;
    if (minus === '-' || field !== undefined) continue;
    const term = foldText((phrase ?? word ?? '').replace(/"/g, '')).trim();
    if (term.length > 1) terms.push(term);
  }
  return terms;
}

export function highlightParts(text: string, terms: readonly string[]): TextPart[] {
  if (terms.length === 0 || text === '') return [{ text, match: false }];
  // Quitar acentos puede cambiar el largo, así que cada letra plegada recuerda de cuál salió
  const chars = Array.from(text);
  let folded = '';
  const origin: number[] = [];
  chars.forEach((char, index) => {
    const plain = foldText(char);
    folded += plain;
    origin.push(...new Array<number>(plain.length).fill(index));
  });
  const marked = new Array<boolean>(chars.length).fill(false);
  for (const term of terms) {
    let at = folded.indexOf(term);
    while (at !== -1) {
      // Una palabra de dos letras, como de, solo se resalta al empezar otra. Adentro de corresponde estorba más de lo que dice
      const inside = term.length < 3 && /[\p{L}\p{N}]/u.test(folded[at - 1] ?? '');
      for (let step = at; !inside && step < at + term.length; step += 1)
        marked[origin[step] ?? 0] = true;
      at = folded.indexOf(term, at + term.length);
    }
  }
  const parts: TextPart[] = [];
  chars.forEach((char, index) => {
    const match = marked[index] === true;
    const last = parts.at(-1);
    if (last?.match === match) last.text += char;
    else parts.push({ text: char, match });
  });
  return parts;
}
