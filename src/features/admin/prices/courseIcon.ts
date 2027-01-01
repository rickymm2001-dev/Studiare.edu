// El tono y el icono de un curso cuando solo se sabe su nombre, que es lo que lee Administración. Salen del nombre escrito
// como dirección, así que Anatomía se ve igual aquí que en la tienda
import { courseLook } from '@/features/instructor/courseList';

export const courseIcon = (title: string) =>
  courseLook(
    title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
  );
