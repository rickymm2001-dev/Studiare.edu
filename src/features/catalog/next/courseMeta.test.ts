// El título y la descripción de un curso fuera de la app. La misma regla vale para la ficha en el navegador y para la
// vista previa que arma Cloudflare al compartir el enlace (functions/_lib/courseLinkPreview.ts)
import { describe, expect, it } from 'vitest';
import { t } from '@/i18n/core';
import { COURSES } from './CourseScreenTestKit';
import { courseMetaDescription, courseMetaTitle, META_DESCRIPTION_MAX } from './courseMeta';
import { courseHead } from './courseSeo';

describe('courseMetaTitle', () => {
  it('es el mismo título que pone la pestaña de la ficha', () => {
    for (const title of ['Anatomía II', 'Bioquímica', 'Fisiología Médica']) {
      expect(courseMetaTitle(title)).toBe(t.app.documentTitle(title));
    }
  });
});

describe('courseMetaDescription', () => {
  it('usa la descripción propia en una línea', () => {
    expect(
      courseMetaDescription({
        title: 'Bioquímica',
        description: '  Metabolismo\n\npaso a paso.  ',
        units: 3,
        lessons: 20,
      }),
    ).toBe('Metabolismo paso a paso.');
  });

  it('sin descripción propia arma una con las unidades y las clases, en singular o plural', () => {
    expect(
      courseMetaDescription({ title: 'Anatomía II', description: ' ', units: 2, lessons: 17 }),
    ).toBe(
      'Anatomía II en Studiare. 2 unidades y 17 clases en video, con cuestionarios, apuntes y repaso espaciado.',
    );
    expect(
      courseMetaDescription({ title: 'Histología', description: '', units: 1, lessons: 1 }),
    ).toBe(
      'Histología en Studiare. 1 unidad y 1 clase en video, con cuestionarios, apuntes y repaso espaciado.',
    );
  });

  it('nunca pasa del tope de un buscador', () => {
    const description = courseMetaDescription({
      title: 'X',
      description: 'palabra '.repeat(100),
      units: 0,
      lessons: 0,
    });
    expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
  });

  it('la ficha en el navegador usa exactamente la misma regla', () => {
    for (const subject of COURSES.subjects) {
      const lessons = subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0);
      expect(courseHead(subject, 'https://tudominio.mx').description).toBe(
        courseMetaDescription({
          title: subject.title,
          description: subject.description,
          units: subject.blocks.length,
          lessons,
        }),
      );
    }
  });
});
