import { describe, expect, it } from 'vitest';
import { WATERMARK_SAFE, watermarkPoints, watermarkText } from './watermark';

describe('watermarkPoints', () => {
  it('da cuatro puntos por omisión y tres si se piden tres, siempre dentro del marco', () => {
    for (let tick = 0; tick < 50; tick += 1) {
      for (const count of [3, 4]) {
        const points = watermarkPoints('A1B2C3D4', tick, count);
        expect(points).toHaveLength(count);
        for (const point of points) {
          // Área segura. Margen de 12 % a la izquierda y arriba, y nada en la franja de controles de abajo
          expect(point.x).toBeGreaterThanOrEqual(WATERMARK_SAFE.left);
          expect(point.x).toBeLessThan(WATERMARK_SAFE.right - 30);
          expect(point.y).toBeGreaterThanOrEqual(WATERMARK_SAFE.top);
          expect(point.y).toBeLessThanOrEqual(WATERMARK_SAFE.bottom);
          // Nunca arranca en la mitad derecha baja, donde están los controles y la pantalla completa
          expect(point.x > 56 && point.y > 60).toBe(false);
        }
      }
    }
    expect(watermarkPoints('semilla', 0)).toHaveLength(4);
    expect(watermarkPoints('semilla', 0, 1)).toHaveLength(3);
    expect(watermarkPoints('semilla', 0, 99)).toHaveLength(4);
  });

  it('es determinista por semilla y paso, y cambia con cualquiera de los dos', () => {
    expect(watermarkPoints('a', 3)).toEqual(watermarkPoints('a', 3));
    expect(watermarkPoints('a', 3)).not.toEqual(watermarkPoints('b', 3));
    expect(watermarkPoints('a', 3)).not.toEqual(watermarkPoints('a', 4));
  });

  it('cada punto cambia de lugar en cada paso, y de bastante', () => {
    for (const count of [3, 4]) {
      for (let tick = 0; tick < 40; tick += 1) {
        const before = watermarkPoints('A1B2C3D4', tick, count);
        const after = watermarkPoints('A1B2C3D4', tick + 1, count);
        before.forEach((point, index) => {
          const moved = after[index];
          expect(moved?.id).toBe(point.id);
          const distance = Math.hypot((moved?.x ?? 0) - point.x, (moved?.y ?? 0) - point.y);
          expect(distance).toBeGreaterThan(3);
          expect(`${String(moved?.x)},${String(moved?.y)}`).not.toBe(
            `${String(point.x)},${String(point.y)}`,
          );
        });
      }
    }
  });

  it('reparte los puntos, no los junta en un rincón', () => {
    for (let tick = 0; tick < 30; tick += 1) {
      const points = watermarkPoints('semilla', tick, 4);
      const quadrants = new Set(
        points.map((p) => `${p.x < 36 ? 'L' : 'R'}${p.y < 42 ? 'T' : 'B'}`),
      );
      expect(quadrants.size).toBe(4);
    }
  });

  it('un paso negativo o con decimales no rompe nada', () => {
    expect(watermarkPoints('a', -5)).toEqual(watermarkPoints('a', 0));
    expect(watermarkPoints('a', 2.9)).toEqual(watermarkPoints('a', 2));
  });
});

describe('watermarkText', () => {
  it('lleva solo el correo, sin el código', () => {
    expect(watermarkText(' alumno@ejemplo.mx ', 'A1B2C3D4')).toBe('alumno@ejemplo.mx');
    expect(watermarkText('alumno@ejemplo.mx', '')).toBe('alumno@ejemplo.mx');
  });

  it('sin correo usa el código de respaldo, para que la marca nunca quede vacía', () => {
    expect(watermarkText('', 'A1B2C3D4')).toBe('A1B2C3D4');
    expect(watermarkText('   ', ' A1B2C3D4 ')).toBe('A1B2C3D4');
    expect(watermarkText('', '')).toBe('');
  });
});
