// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYBACK_RATE, PLAYBACK_RATES, readSavedRate, saveRate } from './playbackRate';

const KEY = 'studiare.clase.velocidad.v1';

afterEach(() => {
  localStorage.clear();
});

describe('velocidad recordada en el dispositivo', () => {
  it('sin nada guardado es la normal', () => {
    expect(readSavedRate()).toBe(DEFAULT_PLAYBACK_RATE);
  });

  it('guarda y lee cada velocidad de la lista', () => {
    for (const rate of PLAYBACK_RATES) {
      saveRate(rate);
      expect(readSavedRate()).toBe(rate);
    }
  });

  it('no guarda una velocidad que no es de la lista', () => {
    saveRate(1.5);
    saveRate(3);
    saveRate(Number.NaN);
    expect(readSavedRate()).toBe(1.5);
  });

  it('lo guardado roto o de otra forma se lee como normal', () => {
    for (const raw of ['{roto', '"1.5"', '16', 'null', '[1.5]']) {
      localStorage.setItem(KEY, raw);
      expect(readSavedRate()).toBe(DEFAULT_PLAYBACK_RATE);
    }
  });

  it('sin almacenamiento no falla', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => {
      saveRate(2);
    }).not.toThrow();
    expect(readSavedRate()).toBe(DEFAULT_PLAYBACK_RATE);
  });
});
