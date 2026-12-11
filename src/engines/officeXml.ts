/**
 * Texto de los documentos de Office (tarjetas desde tus archivos).
 *
 * Qué hace. Saca los párrafos de texto del XML de un documento de Word (word/document.xml) o de una diapositiva de
 * PowerPoint (ppt/slides/slideN.xml), en el orden en que aparecen.
 * Entradas. El XML como cadena.
 * Salidas. Una lista de párrafos con los espacios colapsados, sin párrafos vacíos.
 * Método. Un recorrido propio con indexOf, sin DOM ni expresiones con atributos perezosos, así corre igual en el
 * navegador, en un Worker y en Node. Nunca se expanden entidades externas, solo las conocidas del texto. Un párrafo
 * dentro de otro, como un cuadro de texto de Word, sale como párrafo aparte.
 * Umbrales. Ninguno. Los topes de tamaño viven en quien lee el archivo.
 */
import { decodeEntities } from './cardText';

interface XmlSpec {
  /** La etiqueta del párrafo */
  paragraph: string;
  /** La etiqueta que lleva el texto del párrafo */
  text: string;
  /** Etiquetas que valen un espacio, como un tabulador o un salto de renglón */
  spaces: readonly string[];
}

const WORD: XmlSpec = { paragraph: 'w:p', text: 'w:t', spaces: ['w:tab', 'w:br', 'w:cr'] };
const SLIDE: XmlSpec = { paragraph: 'a:p', text: 'a:t', spaces: ['a:br'] };

const TAG_NAME = /^[A-Za-z0-9:_.-]+/;

/** Colapsa los espacios y los saltos de renglón en un solo espacio */
export function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function paragraphsOf(xml: string, spec: XmlSpec): string[] {
  const out: string[] = [];
  // Una pila, por los párrafos dentro de otros. El texto siempre cae en el de arriba
  const open: string[] = [];
  let inText = false;
  let at = 0;
  const append = (piece: string) => {
    const last = open.length - 1;
    if (last >= 0) open[last] = `${open[last] ?? ''}${piece}`;
  };
  while (at < xml.length) {
    const lt = xml.indexOf('<', at);
    const end = lt === -1 ? xml.length : lt;
    if (end > at && inText) append(decodeEntities(xml.slice(at, end)));
    if (lt === -1) break;
    // Comentarios y CDATA pueden llevar > adentro. Se saltan completos
    if (xml.startsWith('<!--', lt)) {
      const close = xml.indexOf('-->', lt + 4);
      at = close === -1 ? xml.length : close + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const close = xml.indexOf(']]>', lt + 9);
      if (inText) append(xml.slice(lt + 9, close === -1 ? xml.length : close));
      at = close === -1 ? xml.length : close + 3;
      continue;
    }
    const gt = xml.indexOf('>', lt + 1);
    if (gt === -1) break;
    const inner = xml.slice(lt + 1, gt);
    at = gt + 1;
    if (inner.startsWith('?') || inner.startsWith('!')) continue;
    const closing = inner.startsWith('/');
    const body = closing ? inner.slice(1) : inner;
    const selfClosing = body.endsWith('/');
    const name = TAG_NAME.exec(body)?.[0] ?? '';
    if (name === spec.paragraph) {
      if (closing) {
        const done = collapseSpaces(open.pop() ?? '');
        if (done !== '') out.push(done);
      } else if (!selfClosing) {
        open.push('');
      }
    } else if (name === spec.text) {
      inText = !closing && !selfClosing;
    } else if (!closing && spec.spaces.includes(name)) {
      append(' ');
    }
  }
  // Un párrafo sin cerrar al final del archivo también cuenta
  for (const left of open) {
    const done = collapseSpaces(left);
    if (done !== '') out.push(done);
  }
  return out;
}

/** Los párrafos de word/document.xml, también los de las tablas, en orden */
export function wordParagraphs(xml: string): string[] {
  return paragraphsOf(xml, WORD);
}

/** Los párrafos de una diapositiva, en el orden del archivo */
export function slideParagraphs(xml: string): string[] {
  return paragraphsOf(xml, SLIDE);
}

/** El número de una diapositiva por su ruta en el paquete. null si no es una diapositiva */
export function slideNumber(path: string): number | null {
  const found = /^ppt\/slides\/slide(\d+)\.xml$/.exec(path);
  return found ? Number(found[1]) : null;
}
