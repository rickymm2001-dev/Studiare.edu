import type { StoreSubject } from '@/data/catalog/storeCatalog';

/** Cuántas clases publicadas tiene una materia, sumando todos sus bloques */
export const lessonCount = (subject: StoreSubject): number =>
  subject.blocks.reduce((total, block) => total + block.lessons.length, 0);
