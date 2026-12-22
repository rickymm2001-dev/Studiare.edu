import { describe, expect, it } from 'vitest';
import {
  comparableName,
  matchVideoFiles,
  parseCsv,
  parseVideoList,
  type VideoSlot,
} from './videoMatch';

const slot = (lessonId: string, lessonTitle: string, part = 1): VideoSlot => ({
  lessonId,
  part,
  lessonTitle,
});
const HEADER =
  'Canal de YouTube,Título en YouTube,Enlace,Curso,Estado del curso,Unidad,Clase,Parte,id_clase,id_recurso,segundos';
const listOf = (...rows: string[]) => parseVideoList(`\uFEFF${[HEADER, ...rows].join('\r\n')}`);

describe('los nombres', () => {
  it('se comparan sin extensión, acentos, signos ni copias', () => {
    expect(comparableName('Médula ósea｜ Repaso, 1.MP4')).toBe('medula osea repaso 1');
    expect(comparableName('Médula: ósea (2).mp4')).toBe('medula osea');
    // Un punto en el nombre no es una extensión
    expect(comparableName('Unidad 1.2 Tórax')).toBe('unidad 1 2 torax');
  });
});

describe('la lista', () => {
  it('respeta comillas, comas y saltos', () => {
    expect(parseCsv('a,"b, ""c""\nd",e\r\n1,2,3\n')).toEqual([
      ['a', 'b, "c"\nd', 'e'],
      ['1', '2', '3'],
    ]);
  });

  it('saca la clase, la parte, el título y el enlace, y sin sus columnas dice que no', () => {
    expect(listOf('Canal,"Tórax, 1",u1,C,published,U,Tórax,2,L1,R1,600')).toEqual([
      { lessonId: 'L1', part: 2, title: 'Tórax, 1', link: 'u1' },
    ]);
    expect(parseVideoList('a,b\n1,2')).toBeNull();
    expect(parseVideoList('')).toBeNull();
  });
});

describe('matchVideoFiles', () => {
  it('liga por el título de la lista, y un video compartido va a sus dos clases', () => {
    const list = listOf(
      'C,Tórax completo,u1,X,p,U,Tórax,1,L1,R1,600',
      'C,Tórax completo,u1,X,p,U,Muestra,1,L2,R2,600',
    );
    const found = matchVideoFiles(
      ['Torax completo.mp4'],
      [slot('L1', 'Tórax'), slot('L2', 'Muestra')],
      list ?? [],
    );
    expect([...found]).toEqual([
      ['L1/1', 0],
      ['L2/1', 0],
    ]);
  });

  it('no adivina entre dos videos con el mismo título ni entre dos archivos con el mismo nombre', () => {
    const list = listOf(
      'C,Repaso,u1,X,p,U,Uno,1,L1,R1,600',
      'C,Repaso,u2,X,p,U,Dos,1,L2,R2,600',
      'C,Cuello,u3,X,p,U,Cuello,1,L3,R3,600',
    );
    const slots = [slot('L1', 'Uno'), slot('L2', 'Dos'), slot('L3', 'Cuello')];
    expect(
      matchVideoFiles(['Repaso.mp4', 'Cuello.mp4', 'Cuello (1).mp4'], slots, list ?? []).size,
    ).toBe(0);
  });

  it('sin título en la lista usa el nombre de la clase, solo si es única', () => {
    const list = listOf(',,u1,X,p,U,Riñón,1,L1,R1,600');
    const slots = [
      slot('L1', 'Riñón'),
      slot('L2', 'Introducción'),
      slot('L3', 'Introducción'),
      slot('L4', 'Hígado', 1),
      slot('L4', 'Hígado', 2),
    ];
    const names = ['Riñón.mp4', 'Introducción.mp4', 'Hígado.mp4', 'Hígado parte 2.mov'];
    expect([...matchVideoFiles(names, slots, list ?? [])]).toEqual([
      ['L1/1', 0],
      // Hígado a secas no dice qué parte es
      ['L4/2', 3],
    ]);
  });

  it('con título en la lista no se conforma con el nombre de la clase', () => {
    const list = listOf('C,Título largo,u1,X,p,U,Riñón,1,L1,R1,600');
    expect(matchVideoFiles(['Riñón.mp4'], [slot('L1', 'Riñón')], list ?? []).size).toBe(0);
  });
});
