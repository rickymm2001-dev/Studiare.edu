// El ahorro del carrito y a cuántas clases equivale. Los montos son de prueba, no de ningún producto
import { describe, expect, it } from 'vitest';
import type { StoreBlock, StoreLesson, StoreSubject } from '@/data/catalog/storeCatalog';
import { cartSavings, indexCatalog, lessonsWorth } from './savings';

const offer = (productId: string, priceMxn: number | null) =>
  priceMxn === null ? null : { productId, priceMxn, accessMonths: 6 };

const lesson = (id: string, priceMxn: number | null, isFreeSample = false): StoreLesson => ({
  id,
  blockId: 'b',
  title: `Clase ${id}`,
  description: '',
  durationSeconds: null,
  position: 0,
  isFreeSample,
  offer: offer(id, priceMxn),
});

const block = (id: string, priceMxn: number | null, lessons: StoreLesson[]): StoreBlock => ({
  id,
  subjectId: 's',
  slug: id,
  title: `Unidad ${id}`,
  description: '',
  position: 0,
  offer: offer(id, priceMxn),
  lessons,
});

const course = (priceMxn: number | null, blocks: StoreBlock[]): StoreSubject => ({
  id: 's',
  slug: 's',
  title: 'Curso',
  description: '',
  position: 0,
  offer: offer('s', priceMxn),
  blocks,
});

const index = (...subjects: StoreSubject[]) => indexCatalog({ subjects });

describe('lo que costaría por separado', () => {
  it('suma las clases de pago de la unidad y las de todas las unidades del curso', () => {
    const map = index(
      course(500, [
        block('u1', 250, [lesson('a', 150), lesson('b', 150), lesson('m', 80, true)]),
        block('u2', null, [lesson('c', 99.5), lesson('d', 100.5)]),
      ]),
    );
    expect(map.get('u1')).toMatchObject({ priceMxn: 250, separateMxn: 300, paidLessons: 2 });
    expect(map.get('u1')?.insideOf).toEqual(['s']);
    expect(map.get('s')).toMatchObject({ priceMxn: 500, separateMxn: 500, paidLessons: 4 });
    expect(map.get('s')?.insideOf).toEqual([]);
    expect(map.get('a')).toMatchObject({ separateMxn: null, paidLessons: 1 });
    expect(map.get('a')?.insideOf).toEqual(['u1', 's']);
    expect(map.has('u2')).toBe(false);
  });

  it('si las clases no se venden sueltas, el curso se compara con el precio de sus unidades', () => {
    const map = index(
      course(500, [
        block('u1', 300, [lesson('a', null), lesson('b', 150)]),
        block('u2', 280, [lesson('c', null)]),
        block('u3', null, [lesson('m', null, true)]),
      ]),
    );
    expect(map.get('u1')?.separateMxn).toBeNull();
    expect(map.get('s')?.separateMxn).toBe(580);
  });

  it('si una parte no se vende de ninguna otra forma, no hay con qué comparar', () => {
    const map = index(
      course(500, [block('u1', 900, [lesson('a', 900)]), block('u2', null, [lesson('b', null)])]),
    );
    expect(map.get('s')?.separateMxn).toBeNull();
  });
});

describe('cartSavings', () => {
  const map = index(
    course(500, [
      block('u1', 250, [lesson('a', 150), lesson('b', 150)]),
      block('u2', 280, [lesson('c', 200), lesson('d', 200)]),
    ]),
  );

  it('junta lo que se ahorra por el paquete y lo que baja el cupón', () => {
    expect(cartSavings([{ productId: 's', listMxn: 500 }], map, 50)).toEqual({
      totalMxn: 250,
      bundleMxn: 200,
      couponMxn: 50,
      // Las 4 clases del curso valen 700 sueltas, 175 cada una
      lessons: { count: 1, exact: false, lessonMxn: 175 },
    });
  });

  it('no cuenta dos veces una unidad cuyo curso también va en el carrito', () => {
    const both = [
      { productId: 's', listMxn: 500 },
      { productId: 'u1', listMxn: 250 },
    ];
    expect(cartSavings(both, map, 0)?.totalMxn).toBe(200);
  });

  it('un paquete más caro que sus partes no resta, y sin ahorro no hay nada que decir', () => {
    expect(cartSavings([{ productId: 'u1', listMxn: 400 }], map, 0)).toBeNull();
    expect(cartSavings([{ productId: 'a', listMxn: 150 }], map, 0)).toBeNull();
    expect(cartSavings([{ productId: 'desconocido', listMxn: 150 }], map, 0)).toBeNull();
    expect(cartSavings([{ productId: 'u1', listMxn: 400 }], map, 30)?.totalMxn).toBe(30);
  });
});

describe('a cuántas clases equivale', () => {
  it('cuenta clases enteras hacia abajo y dice si es justo', () => {
    expect(lessonsWorth(300, 100)).toEqual({ count: 3, exact: true, lessonMxn: 100 });
    expect(lessonsWorth(399, 100)).toEqual({ count: 3, exact: false, lessonMxn: 100 });
    expect(lessonsWorth(99, 100)).toBeNull();
    expect(lessonsWorth(50, 0)).toBeNull();
  });

  it('un promedio con centavos no le quita una clase', () => {
    expect(lessonsWorth(200, 600.01 / 3)).toEqual({ count: 1, exact: true, lessonMxn: 200 });
  });

  it('una unidad usa el precio suelto de sus clases, y una clase el suyo', () => {
    const map = index(
      course(null, [
        block('u1', 600, [lesson('a', 300), lesson('b', 300), lesson('c', 300)]),
        block('u2', null, [lesson('d', 100)]),
      ]),
    );
    expect(cartSavings([{ productId: 'u1', listMxn: 600 }], map, 0)?.lessons).toEqual({
      count: 1,
      exact: true,
      lessonMxn: 300,
    });
    expect(cartSavings([{ productId: 'd', listMxn: 100 }], map, 10)?.lessons).toBeNull();
  });

  it('si las clases no se venden sueltas, reparte el precio de la unidad entre ellas', () => {
    const map = index(course(null, [block('u1', 400, [lesson('a', null), lesson('b', null)])]));
    expect(cartSavings([{ productId: 'u1', listMxn: 400 }], map, 200)?.lessons).toEqual({
      count: 1,
      exact: true,
      lessonMxn: 200,
    });
  });

  it('sin saber qué trae, dice el ahorro y no inventa una equivalencia', () => {
    expect(cartSavings([{ productId: 'x', listMxn: 400 }], new Map(), 100)).toMatchObject({
      totalMxn: 100,
      lessons: null,
    });
  });
});
