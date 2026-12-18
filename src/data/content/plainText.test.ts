// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createCardSanitizer } from './cardHtml';
import { escapeHtml, formatLossOf, htmlToText, normalizeText, textToHtml } from './plainText';

describe('texto plano de tarjeta', () => {
  it('escapa lo que podría ser HTML', () => {
    expect(escapeHtml(`<b>"a" & 'b'</b>`)).toBe(
      '&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;',
    );
  });

  it('las líneas en blanco separan párrafos y un salto simple es un br', () => {
    expect(textToHtml('Uno\ndos\n\nTres')).toBe('<p>Uno<br>dos</p><p>Tres</p>');
    expect(textToHtml('  \n\n')).toBe('');
    expect(textToHtml('A\r\n\r\nB')).toBe('<p>A</p><p>B</p>');
  });

  it('los huecos cloze pasan sin cambios', () => {
    expect(textToHtml('El {{c1::DIU de cobre}} es el más {{c2::eficaz::calidad}}')).toBe(
      '<p>El {{c1::DIU de cobre}} es el más {{c2::eficaz::calidad}}</p>',
    );
  });

  it('volver a texto devuelve lo que se escribió', () => {
    expect(htmlToText('<p>Uno<br>dos</p><p>3 &lt; 4 &amp; &quot;x&quot;</p>')).toBe(
      'Uno\ndos\n\n3 < 4 & "x"',
    );
  });

  it('los fragmentos en inglés que se piden van en un span con lang en, y el resto queda igual', () => {
    expect(
      textToHtml('Which statement is correct?\n\nRespuesta correcta. Option A & B', [
        'Which statement is correct?',
        'Option A & B',
      ]),
    ).toBe(
      '<p><span lang="en">Which statement is correct?</span></p><p>Respuesta correcta. <span lang="en">Option A &amp; B</span></p>',
    );
    // Sin fragmentos, o con fragmentos que no están en el texto, sale lo de siempre
    for (const english of [[], ['no está'], ['', '  ', 'a']]) {
      expect(textToHtml('Uno\ndos\n\nTres', english)).toBe('<p>Uno<br>dos</p><p>Tres</p>');
    }
  });

  it('un fragmento con saltos de línea o de varios párrafos se marca en cada párrafo, y lo escapado sigue escapado', () => {
    expect(textToHtml('Línea uno\nLine two <b>\n\nOtro', ['Line two <b>'])).toBe(
      '<p>Línea uno<br><span lang="en">Line two &lt;b&gt;</span></p><p>Otro</p>',
    );
    // Un fragmento de dos párrafos se busca por párrafos
    expect(
      textToHtml('First paragraph\n\nSecond paragraph', ['First paragraph\n\nSecond paragraph']),
    ).toBe(
      '<p><span lang="en">First paragraph</span></p><p><span lang="en">Second paragraph</span></p>',
    );
    // El texto de un fragmento se marca cada vez que aparece, y el más largo gana si uno contiene al otro
    expect(
      textToHtml('Heart attack. Heart attack, acute.', ['Heart attack', 'Heart attack, acute']),
    ).toBe(
      '<p><span lang="en">Heart attack</span>. <span lang="en">Heart attack, acute</span>.</p>',
    );
  });

  it('lo que el alumno cambió ya no es el fragmento y no se marca como inglés', () => {
    expect(
      textToHtml('Which statement is correct? Y lo que yo agregué', [
        'Which statement is correct?',
      ]),
    ).toBe('<p><span lang="en">Which statement is correct?</span> Y lo que yo agregué</p>');
    expect(textToHtml('Which statement is cor', ['Which statement is correct?'])).toBe(
      '<p>Which statement is cor</p>',
    );
  });

  it('propiedad. Con fragmentos, volver a texto devuelve lo mismo y el saneador conserva el idioma', () => {
    const sanitizer = createCardSanitizer(window);
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme', maxLength: 160 }),
        fc.array(fc.string({ unit: 'grapheme', minLength: 3, maxLength: 20 }), { maxLength: 4 }),
        (text, english) => {
          const html = textToHtml(text, english);
          // Las únicas etiquetas son las del texto plano y el span con lang en
          const tags = [...html.matchAll(/<\/?([a-z]+)/gi)].map((match) => match[1]);
          expect(tags.every((tag) => tag === 'p' || tag === 'br' || tag === 'span')).toBe(true);
          expect(htmlToText(html)).toBe(normalizeText(text));
          // El saneador de las tarjetas cambia a propósito el espacio duro por uno normal (cardHtml.ts)
          expect(htmlToText(sanitizer.sanitize(html, () => null))).toBe(
            normalizeText(text).replace(/\u00a0/g, ' '),
          );
        },
      ),
      // El espacio duro entre dos signos es el contraejemplo que encontró el CI
      { examples: [['¡\u00a0!', []]] },
    );
    // Las marcas pasan por el saneador de las tarjetas
    expect(sanitizer.sanitize(textToHtml('Option A and B', ['Option A']), () => null)).toBe(
      '<p><span lang="en">Option A</span> and B</p>',
    );
  });

  it('volver a texto quita el span del idioma y deja sus palabras', () => {
    expect(
      htmlToText(
        '<p><span lang="en">Which one?</span> Sí</p><p>Dos <span lang="en-US">yes</span></p>',
      ),
    ).toBe('Which one? Sí\n\nDos yes');
    // El saneador deja un span sin atributos cuando le quita el estilo, y tampoco debe mostrarse como etiqueta
    expect(htmlToText('<p><span>a</span></p>')).toBe('a');
  });

  it('propiedad. Escribir, guardar y volver a abrir deja el texto normalizado', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', maxLength: 200 }), (text) => {
        expect(htmlToText(textToHtml(text))).toBe(normalizeText(text));
      }),
    );
  });

  it('propiedad. Lo guardado pasa por el saneador con el mismo texto y sin etiquetas del alumno', () => {
    const sanitizer = createCardSanitizer(window);
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        const html = textToHtml(text);
        // Lo que escribió el alumno nunca se vuelve una etiqueta propia
        const tags = [...html.matchAll(/<\/?([a-z]+)/gi)].map((match) => match[1]);
        expect(tags.every((tag) => tag === 'p' || tag === 'br')).toBe(true);
        // El saneador puede escribir las comillas sin escapar, pero el texto es el mismo
        expect(htmlToText(sanitizer.sanitize(html, () => null))).toBe(normalizeText(text));
      }),
    );
  });
});

describe('una tarjeta importada como texto para editar', () => {
  it('no deja ninguna etiqueta a la vista y conserva las palabras', () => {
    expect(htmlToText('<b>Furosemida</b> es un <i>diurético</i> de <u>asa</u>')).toBe(
      'Furosemida es un diurético de asa',
    );
    expect(htmlToText('H<sub>2</sub>O y Na<sup>+</sup> <mark>clave</mark>')).toBe(
      'H2O y Na+ clave',
    );
    // Lo que el autor escribió como signos sigue siendo signos
    expect(htmlToText('<b>pH &lt; 7.35 &amp; HCO3 bajo</b>')).toBe('pH < 7.35 & HCO3 bajo');
  });

  it('cada div y cada br es un salto de línea, como se ve al estudiar', () => {
    expect(htmlToText('Uno<div>Dos</div><div>Tres</div>')).toBe('Uno\nDos\nTres');
    expect(htmlToText('<div>Uno</div>\n<div>Dos<br>Tres</div>')).toBe('Uno\nDos\nTres');
    // Un div con solo un br es el renglón en blanco de Anki
    expect(htmlToText('<div>Uno</div><div><br></div><div>Dos</div>')).toBe('Uno\n\nDos');
    // Un br al final de un renglón no agrega otro
    expect(htmlToText('<div>Uno<br></div><div>Dos</div>')).toBe('Uno\nDos');
    expect(htmlToText('<p>Uno</p><div><b>Dos</b></div>')).toBe('Uno\n\nDos');
  });

  it('las listas llevan viñeta, las tablas un renglón por fila y los títulos su línea', () => {
    expect(htmlToText('Causas<ul><li>Sepsis</li><li><b>Choque</b></li></ul>Fin')).toBe(
      'Causas\n• Sepsis\n• Choque\nFin',
    );
    expect(htmlToText('<ol>\n  <li>Uno</li>\n  <li>Dos</li>\n</ol>')).toBe('• Uno\n• Dos');
    expect(
      htmlToText(
        '<table><thead><tr><th>Signo</th><th>Valor</th></tr></thead><tbody><tr><td>FC</td><td>120</td></tr></tbody></table>',
      ),
    ).toBe('Signo | Valor\nFC | 120');
    expect(htmlToText('<h3>Tríada</h3><blockquote>Fiebre</blockquote>Dolor')).toBe(
      'Tríada\nFiebre\nDolor',
    );
  });

  it('una imagen no tiene texto, así que se va y no deja su etiqueta', () => {
    expect(htmlToText('<div>Radiografía</div><img src="media/a.png" alt="">')).toBe('Radiografía');
    expect(htmlToText('<img src="media/a.png" alt="tórax">')).toBe('');
  });

  it('los huecos cloze de una importada pasan tal cual', () => {
    expect(htmlToText('<div>El {{c1::<b>DIU</b>}} es {{c2::eficaz::calidad}}</div>')).toBe(
      'El {{c1::DIU}} es {{c2::eficaz::calidad}}',
    );
  });

  it('dice si la tarjeta trae formato o imagen que el texto simple no guarda', () => {
    expect(formatLossOf('<p>Uno<br>dos</p>')).toEqual({ format: false, image: false });
    expect(formatLossOf('<p><span lang="en">Heart</span></p>')).toEqual({
      format: false,
      image: false,
    });
    // Un div solo acomoda renglones, y eso el texto simple lo conserva
    expect(formatLossOf('<div>Uno</div><div>Dos</div>')).toEqual({ format: false, image: false });
    expect(formatLossOf('<b>Uno</b>')).toEqual({ format: true, image: false });
    expect(formatLossOf('<ul><li>Uno</li></ul>')).toEqual({ format: true, image: false });
    expect(formatLossOf('Uno<img src="media/a.png" alt="">')).toEqual({
      format: false,
      image: true,
    });
    expect(formatLossOf('<table><tr><td>a</td></tr></table><img src="m/a.png">')).toEqual({
      format: true,
      image: true,
    });
  });

  it('propiedad. Ninguna etiqueta de la lista del importador sobrevive al pasar a texto', () => {
    const sanitizer = createCardSanitizer(window);
    const tags = [
      'b',
      'i',
      'u',
      'sub',
      'sup',
      'mark',
      'div',
      'p',
      'span',
      'li',
      'td',
      'h3',
      'blockquote',
    ];
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom(...tags), fc.string({ maxLength: 20 })), {
          minLength: 1,
          maxLength: 6,
        }),
        (parts) => {
          const html = sanitizer.sanitize(
            parts.map(([tag, text]) => `<${tag}>${escapeHtml(text)}</${tag}>`).join('<br>'),
            () => null,
          );
          const text = htmlToText(html);
          // Volver a guardarlo como texto simple solo deja p y br
          const back = [...textToHtml(text).matchAll(/<\/?([a-z]+)/gi)].map((match) => match[1]);
          expect(back.every((tag) => tag === 'p' || tag === 'br')).toBe(true);
          // Y cada palabra escrita sigue ahí
          for (const [, word] of parts) {
            const clean = normalizeText(word.replace(/\s+/g, ' '))
              .replace(/\u00a0/g, ' ')
              .trim();
            if (clean !== '') expect(text.replace(/\s+/g, ' ')).toContain(clean);
          }
        },
      ),
    );
  });
});
