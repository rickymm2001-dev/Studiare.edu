// El nombre que se propone para cada clase, el orden natural de los archivos y qué no se puede subir, con nombres reales
// de un curso grabado en Teams
import { describe, expect, it } from 'vitest';
import {
  compareFileNames,
  fileKey,
  fileProblemOf,
  lessonTitleOf,
  looksLikeCopy,
  repeatedNumbers,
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
    [TEAMS.celular, 'F. Celular. Distribución del agua corporal y equilibrio electrolítico'],
    [TEAMS.sna, 'SNA'],
    [TEAMS.endo, 'Endo. Calcio y G.I. Sistema nervioso y hormonas'],
    [TEAMS.integradora, 'Clase integradora 4 (gastro)'],
    [TEAMS.bacterias, 'Clase 1. Clasificación bacteriana'],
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
    ['  4 -  Tubo   colector   y asa .mp4', 'Tubo colector y asa'],
  ])('quita la numeración del principio de %s', (name, title) => {
    expect(lessonTitleOf(name)).toBe(title);
  });

  it('el guion bajo que separa el tema de la clase queda como punto, y entre palabras como espacio', () => {
    expect(lessonTitleOf('Membrana_plasmática.mp4')).toBe('Membrana plasmática');
    expect(lessonTitleOf('2. Renal_Nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
    expect(lessonTitleOf('2. Renal._Nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
    expect(lessonTitleOf('2. Renal _ Nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
    expect(lessonTitleOf('_Intro del curso.mp4')).toBe('Intro del curso');
  });

  it('un mismo patrón queda igual en toda la tanda, sin importar si el resto trae espacios o minúscula', () => {
    // Se decide con el nombre completo. Sin su numeración, el segundo ya no trae espacios
    expect(lessonTitleOf('3. Renal_Nefrona y asa de Henle.mp4')).toBe(
      'Renal. Nefrona y asa de Henle',
    );
    expect(lessonTitleOf('7. Renal_Glomérulo.mp4')).toBe('Renal. Glomérulo');
    // La parte que sigue empieza con mayúscula, como la que ya venía así
    expect(lessonTitleOf('Tema 2_enzimas.mp4')).toBe('Tema 2. Enzimas');
    expect(lessonTitleOf('Tema 3_Coenzimas y vitaminas.mp4')).toBe('Tema 3. Coenzimas y vitaminas');
    expect(lessonTitleOf('2. Renal _ nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
    // Una palabra con mayúsculas por dentro se queda como venía
    expect(lessonTitleOf('Tema 4_pH sanguíneo.mp4')).toBe('Tema 4. pH sanguíneo');
    // Sin espacios en ninguna parte, el guion bajo sigue valiendo un espacio
    expect(lessonTitleOf('7_Fisiología_renal.mp4')).toBe('Fisiología renal');
    expect(lessonTitleOf('Fisiología_renal-20260112_101503-Grabación de la reunión.mp4')).toBe(
      'Fisiología renal del 12 de enero de 2026',
    );
  });

  it('un tramo con dos o más guiones bajos los usa entre palabras, aunque el nombre traiga espacios o numeración', () => {
    expect(lessonTitleOf('1. Introduccion_a_la_fisiologia.mp4')).toBe(
      'Introduccion a la fisiologia',
    );
    expect(lessonTitleOf('12. Clase_de_fisiologia.mp4')).toBe('Clase de fisiologia');
    expect(lessonTitleOf('Repaso_parcial_1 (final).mp4')).toBe('Repaso parcial 1 (final)');
    // El que va antes de la fecha de Teams cuenta en el tramo. El de adentro de la fecha no
    expect(
      lessonTitleOf('5 - Fisiologia_cardiaca_20260112_101503-Grabación de la reunión.mp4'),
    ).toBe('Fisiologia cardiaca del 12 de enero de 2026');
    // Con uno solo sigue separando partes, y la numeración no cuenta en el tramo
    expect(lessonTitleOf('7. F.Celular_Neurotransmisores.mp4')).toBe(
      'F.Celular. Neurotransmisores',
    );
    expect(lessonTitleOf('12_Renal_Nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
    expect(lessonTitleOf('Renal__Nefrona y asa.mp4')).toBe('Renal. Nefrona y asa');
  });

  it('el guion bajo pegado al principio de una palabra no separa nada, como en el nombre de un canal de Teams', () => {
    expect(lessonTitleOf('Reunión en _General_-20260112_101503-Grabación de la reunión.mp4')).toBe(
      'Reunión en General del 12 de enero de 2026',
    );
    expect(lessonTitleOf('Repaso del canal _Fisiología_.mp4')).toBe('Repaso del canal Fisiología');
  });

  it.each([
    [
      'Fisiología-20260112_101503-Grabación de la reunión.mp4',
      'Fisiología del 12 de enero de 2026',
    ],
    ['Fisiología-20260302_080000-Grabación de reunión.mp4', 'Fisiología del 2 de marzo de 2026'],
    ['Physiology-20261105_180000-Meeting Recording.mp4', 'Physiology del 5 de noviembre de 2026'],
    ['20260112_101503-Grabación de la reunión.mp4', 'Clase del 12 de enero de 2026'],
    ['3. Nefrona-20260112_101503.mp4', 'Nefrona del 12 de enero de 2026'],
  ])(
    'una grabación de Teams como %s se lee con su fecha y sin lo que agrega Teams',
    (name, title) => {
      expect(lessonTitleOf(name)).toBe(title);
    },
  );

  it('una grabación de Teams copiada por Windows se lee igual que la original', () => {
    expect(lessonTitleOf('Fisiología-20260116_080312-Grabación de la reunión (1).mp4')).toBe(
      'Fisiología del 16 de enero de 2026',
    );
    expect(lessonTitleOf('Fisiología-20260121_080312-Grabación de la reunión - copia.mp4')).toBe(
      'Fisiología del 21 de enero de 2026',
    );
    expect(lessonTitleOf('Physiology-20261105_180000-Meeting Recording - Copy (2).mp4')).toBe(
      'Physiology del 5 de noviembre de 2026',
    );
    // Sigue marcándose como copia para revisarla
    expect(looksLikeCopy('Fisiología-20260116_080312-Grabación de la reunión (1).mp4')).toBe(true);
  });

  it('una fecha que no es fecha se queda como venía', () => {
    expect(lessonTitleOf('Curso-20261312_101503.mp4')).toBe('Curso-20261312 101503');
  });

  it('no se come un número que es parte del nombre', () => {
    expect(lessonTitleOf('1.5 Repaso de potenciales.mp4')).toBe('1.5 Repaso de potenciales');
    expect(lessonTitleOf('3 tipos de músculo.mp4')).toBe('3 tipos de músculo');
    expect(lessonTitleOf('12. 5 claves del ECG.mp4')).toBe('5 claves del ECG');
  });

  it('un número que empieza con cero es numeración aunque solo lo separe un espacio', () => {
    expect(lessonTitleOf('01 Galactosa y fructosa.mp4')).toBe('Galactosa y fructosa');
    expect(lessonTitleOf('005 Glucólisis.mp4')).toBe('Glucólisis');
    expect(lessonTitleOf('01 02 Repaso.mp4')).toBe('01 02 Repaso');
    expect(lessonTitleOf('10 pares craneales.mp4')).toBe('10 pares craneales');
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

  it('quita una extensión de video repetida, como las que deja Windows con las extensiones ocultas', () => {
    expect(lessonTitleOf('clase 16.mp4.mp4')).toBe('clase 16');
    expect(lessonTitleOf('16. Renal.MOV.mp4')).toBe('Renal');
    // Un punto que es parte del nombre se queda
    expect(lessonTitleOf('Clase 1.5.mp4')).toBe('Clase 1.5');
  });

  it('un nombre muy largo se corta sin partir una palabra', () => {
    // El tope cae a media palabra, en «Distribución»
    const source = `${'Distribución del agua corporal '.repeat(8)}fin`;
    const title = lessonTitleOf(`19. ${source}.mp4`);
    expect(Array.from(title).length).toBeLessThanOrEqual(LESSON_TITLE_MAX);
    expect(Array.from(title).length).toBeGreaterThan(LESSON_TITLE_MAX * 0.6);
    expect(source.startsWith(title)).toBe(true);
    expect(source[title.length]).toBe(' ');
  });

  it('respeta el tope de la base, contando caracteres y no unidades de UTF-16', () => {
    expect(lessonTitleOf(`1. ${'a'.repeat(300)}.mp4`)).toHaveLength(LESSON_TITLE_MAX);
    const astral = Array.from(lessonTitleOf(`${'𝔸'.repeat(200)}.mp4`));
    expect(astral).toHaveLength(LESSON_TITLE_MAX);
  });
});

describe('señales de que un archivo no va', () => {
  it('reconoce una copia de otro archivo', () => {
    expect(looksLikeCopy('Osmolaridad (1).mp4')).toBe(true);
    expect(looksLikeCopy('Osmolaridad (2).MP4')).toBe(true);
    expect(looksLikeCopy('Osmolaridad - copia.mp4')).toBe(true);
    expect(looksLikeCopy('Osmolaridad - Copia (2).mp4')).toBe(true);
    expect(looksLikeCopy('Copia de Osmolaridad.mp4')).toBe(true);
    expect(looksLikeCopy('Osmolaridad copy.mov')).toBe(true);
    expect(looksLikeCopy('Osmolaridad.mp4')).toBe(false);
    expect(looksLikeCopy(TEAMS.integradora)).toBe(false);
    expect(looksLikeCopy('Copias de seguridad del ADN.mp4')).toBe(false);
  });

  it('junta los números con que empiezan dos o más archivos', () => {
    expect([
      ...repeatedNumbers([
        '1. F. Celular.mp4',
        '1. Farmacocinética.mp4',
        '2. Membrana.mp4',
        '10. Riñón.mp4',
        '10_Nefrona.mp4',
        'Sin número.mp4',
      ]),
    ]).toEqual([1, 10]);
    expect(repeatedNumbers(Object.values(TEAMS)).size).toBe(0);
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

  it('un archivo vacío, como una descarga que falló, no se sube aunque no se sepan los límites', () => {
    expect(fileProblemOf({ name: '7. Clase vacía.mp4', size: 0 }, limits)).toBe('empty');
    expect(fileProblemOf({ name: '7. Clase vacía.mp4', size: 0 }, null)).toBe('empty');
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
