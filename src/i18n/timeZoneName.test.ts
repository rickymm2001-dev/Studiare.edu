// Cómo se lee una zona horaria en Configuración
import { describe, expect, it } from 'vitest';
import { timeZoneName } from './timeZoneName';

describe('nombre de la zona horaria', () => {
  it.each([
    ['America/Merida', 'Mérida, hora del centro'],
    ['America/Mexico_City', 'Ciudad de México, hora del centro'],
    ['America/Cancun', 'Cancún, hora del sureste'],
    ['America/Hermosillo', 'Hermosillo, hora del Pacífico'],
    ['America/Tijuana', 'Tijuana, hora del noroeste'],
  ])('%s se lee como %s', (zone, name) => {
    expect(timeZoneName(zone)).toBe(name);
  });

  it('fuera de México dice la ciudad y el nombre en español que da el navegador', () => {
    expect(timeZoneName('Europe/Madrid')).toMatch(/^Madrid, hora /);
    expect(timeZoneName('America/New_York')).toMatch(/^New York, hora /);
    expect(timeZoneName('America/Argentina/Buenos_Aires')).toMatch(/^Buenos Aires, hora /);
  });

  it('sin ciudad solo dice el nombre, y nunca enseña la clave', () => {
    for (const zone of ['UTC', 'Etc/GMT+6']) {
      expect(timeZoneName(zone), zone).toMatch(/^(Hora|GMT)/);
      expect(timeZoneName(zone), zone).not.toContain('/');
    }
  });

  it('una zona que el navegador no conoce no rompe la pantalla', () => {
    expect(timeZoneName('America/Ciudad_Inventada')).toBe('Ciudad Inventada');
    expect(timeZoneName('cualquiera')).toBe('cualquiera');
  });
});
