// El nombre que se propone para cada clase, el orden natural de los archivos y qué no se puede subir, con nombres reales
// de un curso grabado en Teams
import { describe, expect, it } from 'vitest';
import {
  compareFileNames,
  fileKey,
  fileProblemOf,
  lessonTitleOf,
  sortByFileName,
  titleKey,
} from './bulkLessons';
import { LESSON_TITLE_MAX } from './lessonLimits';

/** Como los nombra Teams al bajar las grabaciones */
const TEAMS = {
  celular: '1. F. Celular_Distribución del agua corporal y equilibrio electrolítico.mp4',
  sna: '9. SNA.mp4',
  endo: '19. Endo_ Calcio y G.I_ Sistema nervioso y hormonas.mp4',
  integradora: 'Clase integradora 4 (gastro).mp4',
  bacterias: 'Clase 1_clasificación bacteriana.mp4',
};

describe('lessonTitleOf', () => {
  it.each([
    [TEAMS.celular, 'F. Celular Distribución del agua corporal y equilibrio electrolítico'],
    [TEAMS.sna, 'SNA'],
    [TEAMS.endo, 'Endo Calcio y G.I Sistema nervioso y hormonas'],
    [TEAMS.integradora, 'Clase integradora 4 (gastro)'],
    [TEAMS.bacterias, 'Clase 1 clasificación bacteriana'],
  ])('limpia %s', (name, title) => {
    expect(lessonTitleOf(name)).toBe(title);
  });

  it.each([
    ['12. Riñón.mp4', 'Riñón'],
    ['12 - Riñón.mov', 'Riñón'],
    ['12_Riñón.mp4', 'Riñón'],
    ['12) Riñón.mp4', 'Riñón'],
    ['12.- Riñón.mp4', 'Riñón'],
    ['03 – Riñón.MP4', 'Riñón'],
    ['  4 -  Tubo   colector  _ y asa .mp4', 'Tubo colector y asa'],
  ])('quita la numeración del principio de %s', (name, title) => {
    expect(lessonTitleOf(name)).toBe(title);
  });

  it('no se come un número que es parte del nombre', () => {
    expect(lessonTitleOf('1.5 Repaso de potenciales.mp4')).toBe('1.5 Repaso de potenciales');
    expect(lessonTitleOf('3 tipos de músculo.mp4')).toBe('3 tipos de músculo');
    expect(lessonTitleOf('12. 5 claves del ECG.mp4')).toBe('5 claves del ECG');
  });

  it('si quitar la numeración no deja nada, se queda con ella', () => {
    expect(lessonTitleOf('12.mp4')).toBe('12');
    expect(lessonTitleOf('7_.mp4')).toBe('7');
  });

  it('junta los acentos que vienen partidos, como los nombres de una Mac', () => {
    const decomposed = '2. Distribucio\u0301n del agua.mp4';
    expect(lessonTitleOf(decomposed)).toBe('Distribución del agua');
    expect(lessonTitleOf(decomposed)).toHaveLength('Distribución del agua'.length);
  });

  it('respeta el tope de la base, contando caracteres y no unidades de UTF-16', () => {
    expect(lessonTitleOf(`1. ${'a'.repeat(300)}.mp4`)).toHaveLength(LESSON_TITLE_MAX);
    const astral = Array.from(lessonTitleOf(`${'𝔸'.repeat(200)}.mp4`));
    expect(astral).toHaveLength(LESSON_TITLE_MAX);
  });
});

describe('orden natural', () => {
  it('primero los que empiezan con número, por su número, y luego los demás por nombre', () => {
    const names = [
      TEAMS.integradora,
      TEAMS.endo,
      '10. Renal.mp4',
      TEAMS.bacterias,
      TEAMS.sna,
      '2. Músculo.mp4',
      TEAMS.celular,
      'clase 10_repaso.mp4',
    ];
    const files = names.map((name) => ({ name }));
    expect(sortByFileName(files, (file) => file.name).map((file) => file.name)).toEqual([
      TEAMS.celular,
      '2. Músculo.mp4',
      TEAMS.sna,
      '10. Renal.mp4',
      TEAMS.endo,
      TEAMS.bacterias,
      'clase 10_repaso.mp4',
      TEAMS.integradora,
    ]);
    // No cambia la lista que recibe
    expect(files[0]?.name).toBe(TEAMS.integradora);
  });

  it('con el mismo número desempata por el resto del nombre', () => {
    expect(compareFileNames('3. B.mp4', '3. A.mp4')).toBeGreaterThan(0);
    expect(compareFileNames('03. A.mp4', '3. B.mp4')).toBeLessThan(0);
  });
});

describe('qué no se puede subir', () => {
  const limits = { maxBytes: 1024 ** 3, extensions: ['mp4', 'mov'] };

  it('revisa el tipo y el tamaño contra los límites del servidor', () => {
    expect(fileProblemOf({ name: '9. SNA.mp4', size: 400 * 1024 ** 2 }, limits)).toBeNull();
    expect(fileProblemOf({ name: '9. SNA.MOV', size: 10 }, limits)).toBeNull();
    expect(fileProblemOf({ name: 'apuntes.pdf', size: 10 }, limits)).toBe('type');
    expect(fileProblemOf({ name: '9. SNA.mp4', size: 2 * 1024 ** 3 }, limits)).toBe('too_large');
  });

  it('si los límites no se pudieron leer, decide el servidor', () => {
    expect(fileProblemOf({ name: 'apuntes.pdf', size: 10 }, null)).toBeNull();
  });

  it('un archivo se reconoce por su nombre, su tamaño y su fecha', () => {
    const file = { name: '9. SNA.mp4', size: 10, lastModified: 5 };
    expect(fileKey(file)).toBe(fileKey({ ...file }));
    expect(fileKey(file)).not.toBe(fileKey({ ...file, lastModified: 6 }));
  });
});

describe('una clase que ya existe', () => {
  it('se reconoce aunque cambien las mayúsculas, los espacios o los acentos partidos', () => {
    expect(titleKey('  Sistema  nervioso autónomo ')).toBe(titleKey('sistema nervioso AUTÓNOMO'));
    expect(titleKey('Distribucio\u0301n del agua')).toBe(titleKey('Distribución del agua'));
    expect(titleKey('SNA')).not.toBe(titleKey('SNC'));
  });
});
