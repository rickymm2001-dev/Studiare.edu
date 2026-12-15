// Los objetos con los que la pantalla Personas habla con la base. La pantalla los recibe por parámetro, con estos de valor
// por omisión, así sus pruebas le inyectan datos sin tocar la nube
import { loadCloud } from '@/data/cloud/client';
import { createDirectoryApi } from './directoryApi';
import type { DirectoryApi } from './directoryTypes';
import { createInstructorFileApi } from './instructorFileApi';
import type { InstructorFileApi } from './instructorFileTypes';
import { createPeopleApi, type PeopleApi } from './peopleApi';

export const peopleApi: PeopleApi = createPeopleApi(loadCloud);
export const directoryApi: DirectoryApi = createDirectoryApi(loadCloud);
export const instructorFileApi: InstructorFileApi = createInstructorFileApi(loadCloud);
