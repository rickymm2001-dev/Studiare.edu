// Las cuentas de la portada sobre el catálogo. Qué materias salen, cuánto trae cada una, el menor precio y los meses de acceso
import { describe, expect, it } from 'vitest';
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import { TWO_SUBJECTS } from '../catalog/testCatalog';
import { CATALOG } from '../store/testFixtures';
import { bandSubjects, lowestPrice, sharedAccessMonths, subjectPrices } from './landingData';

const [subject] = CATALOG.subjects;
if (!subject) throw new Error('fixture sin materias');

describe('las materias de la portada', () => {
  it('una materia sin unidades publicadas no sale, y un próximo ya publicado no se repite', () => {
    const empty: StoreSubject = { ...subject, id: 'sin-unidades', slug: 'vacia', blocks: [] };
    const band = bandSubjects({ subjects: [subject, empty] }, [
      { slug: 'repetido', title: ' materia de PRUEBA ' },
      { slug: 'nuevo', title: 'Curso nuevo' },
      { slug: 'nuevo-dos', title: 'Curso nuevo' },
    ]);
    expect(band.map((item) => [item.title, item.soon, item.slug])).toEqual([
      ['Materia de prueba', false, 'materia-de-prueba'],
      ['Curso nuevo', true, 'nuevo'],
    ]);
  });

  it('cuenta las clases y las unidades del catálogo, y un curso próximo va en cero', () => {
    const [published, soon] = bandSubjects(CATALOG, [{ slug: 'nuevo', title: 'Curso nuevo' }]);
    expect(published?.units).toBe(subject.blocks.length);
    expect(published?.lessons).toBe(subject.blocks.flatMap((block) => block.lessons).length);
    expect(soon).toMatchObject({ lessons: 0, units: 0 });
  });
});

describe('los precios de una materia', () => {
  it('el menor precio de una lista de ofertas avisa si no todas cuestan igual', () => {
    const offer = (priceMxn: number) => ({ productId: 'p', priceMxn, accessMonths: 12 });
    expect(lowestPrice([offer(1003), offer(1003), null])).toEqual({ priceMxn: 1003, from: false });
    expect(lowestPrice([offer(1500), offer(1003)])).toEqual({ priceMxn: 1003, from: true });
    expect(lowestPrice([null, null])).toBeNull();
  });

  it('distingue la materia que solo vende unidades de la que no vende nada', () => {
    const blocks = subject.blocks.map((block) => ({
      ...block,
      lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
    }));
    const onlyBlocks: StoreSubject = { ...subject, offer: null, blocks };
    expect(subjectPrices(onlyBlocks)).toMatchObject({ lesson: null, full: null, any: true });
    const nothing = { ...onlyBlocks, blocks: blocks.map((block) => ({ ...block, offer: null })) };
    expect(subjectPrices(nothing).any).toBe(false);
  });
});

describe('los meses de acceso', () => {
  it('se dicen solo si todas las ofertas dan los mismos', () => {
    expect(sharedAccessMonths(TWO_SUBJECTS)).toBe(12);
    const mixed: StoreCatalog = {
      subjects: [
        subject,
        { ...subject, id: 'otra', offer: { productId: 'p', priceMxn: 1003, accessMonths: 6 } },
      ],
    };
    expect(sharedAccessMonths(mixed)).toBeNull();
  });

  it('sin catálogo o sin ofertas no hay meses que decir', () => {
    expect(sharedAccessMonths(null)).toBeNull();
    expect(sharedAccessMonths({ subjects: [] })).toBeNull();
  });
});
