// Eliminar un curso, con la nube de verdad. Las pantallas lo reciben por parámetro, así sus pruebas usan la simulada
import { loadCloud } from '@/data/cloud/client';
import { createCourseDeletionApi } from './deletionApi';
import type { CourseDeletionApi } from './types';

export const courseDeletionApi: CourseDeletionApi = createCourseDeletionApi(loadCloud);
