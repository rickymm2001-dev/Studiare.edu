import { describe, expect, it } from 'vitest';
import { slideNumber, slideParagraphs, wordParagraphs } from './officeXml';

describe('párrafos de un documento de Word', () => {
  it('lee los párrafos en orden, con sus pedazos de texto, tabuladores y entidades', () => {
    const xml =
      '<?xml version="1.0"?><w:document><w:body>' +
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Glucólisis</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t xml:space="preserve">La enzima </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>hexocinasa</w:t></w:r>' +
      '<w:r><w:tab/><w:t>usa ATP &amp; Mg</w:t></w:r></w:p>' +
      '<w:p/><w:p><w:r><w:t>   </w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Celda uno</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '</w:body></w:document>';
    expect(wordParagraphs(xml)).toEqual([
      'Glucólisis',
      'La enzima hexocinasa usa ATP & Mg',
      'Celda uno',
    ]);
  });

  it('no confunde w:pPr con un párrafo ni lee texto fuera de w:t', () => {
    const xml =
      '<w:p><w:pPr><w:rPr/></w:pPr><w:r><w:instrText>PAGE</w:instrText><w:t>Texto</w:t></w:r></w:p>';
    expect(wordParagraphs(xml)).toEqual(['Texto']);
  });

  it('un cuadro de texto dentro de un párrafo sale aparte y un comentario no estorba', () => {
    const xml =
      '<w:p><w:r><w:t>Afuera</w:t></w:r><w:r><w:txbxContent><w:p><w:r><w:t>Adentro</w:t></w:r></w:p>' +
      '</w:txbxContent></w:r><!-- un > raro --></w:p>';
    expect(wordParagraphs(xml)).toEqual(['Adentro', 'Afuera']);
  });

  it('un XML cortado no truena y entrega lo que alcanzó', () => {
    expect(wordParagraphs('<w:p><w:r><w:t>Sin cerrar')).toEqual(['Sin cerrar']);
    expect(wordParagraphs('')).toEqual([]);
  });
});

describe('párrafos de una diapositiva', () => {
  it('lee a:p y a:t con sus saltos', () => {
    const xml =
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody>' +
      '<a:p><a:r><a:t>Ciclo de Krebs</a:t></a:r></a:p>' +
      '<a:p><a:r><a:t>Ocurre en la</a:t></a:r><a:br/><a:r><a:t>matriz mitocondrial</a:t></a:r></a:p>' +
      '</p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
    expect(slideParagraphs(xml)).toEqual(['Ciclo de Krebs', 'Ocurre en la matriz mitocondrial']);
  });

  it('reconoce el número de una diapositiva por su ruta', () => {
    expect(slideNumber('ppt/slides/slide12.xml')).toBe(12);
    expect(slideNumber('ppt/slides/_rels/slide1.xml.rels')).toBeNull();
    expect(slideNumber('ppt/notesSlides/notesSlide1.xml')).toBeNull();
  });
});
