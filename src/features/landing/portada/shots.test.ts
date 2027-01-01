// El contrato de las capturas. Todas las que pide una sección existen, reservan su lugar y cambian con el modo
import { describe, expect, it } from 'vitest';
import { SHOTS, shotFor, shotSrcSet, type ShotImage, type ShotName } from './shots';

const entries = Object.entries(SHOTS) as [ShotName, ShotImage][];

describe('las capturas de la portada', () => {
  it('cada una trae su archivo, su medida y una descripción', () => {
    expect(entries.length).toBeGreaterThanOrEqual(23);
    for (const [name, shot] of entries) {
      expect(shot.small, name).toBeTruthy();
      expect(shot.large, name).toBeTruthy();
      expect(shot.width, name).toBeGreaterThan(0);
      expect(shot.height, name).toBeGreaterThan(0);
      expect(shot.alt.trim().length, name).toBeGreaterThan(10);
    }
  });

  it('en oscuro cambia solo la pantalla que también existe en oscuro', () => {
    expect(shotFor('clase-pc', true)).toBe(SHOTS['clase-pc-oscuro']);
    expect(shotFor('clase-pc', false)).toBe(SHOTS['clase-pc']);
    expect(shotFor('clase-tel', true)).toBe(SHOTS['clase-tel-oscuro']);
    expect(shotFor('clase-tableta', true)).toBe(SHOTS['clase-tableta-oscuro']);
    expect(shotFor('repaso-pc', true)).toBe(SHOTS['repaso-pc']);
  });

  it('dice el ancho real de cada archivo, y un recorte no lleva srcset', () => {
    const image = (width: number, height: number): ShotImage => ({
      small: 'chica.webp',
      large: 'grande.webp',
      width,
      height,
      alt: '',
    });
    expect(shotSrcSet(image(1440, 900))).toBe('chica.webp 960w, grande.webp 1920w');
    expect(shotSrcSet(image(1024, 768))).toBe('chica.webp 800w, grande.webp 1600w');
    expect(shotSrcSet(image(390, 844))).toBe('chica.webp 390w, grande.webp 780w');
    expect(shotSrcSet({ ...image(640, 360), large: 'chica.webp' })).toBeUndefined();
  });
});
