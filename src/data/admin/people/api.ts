// El objeto con el que la pantalla Personas habla con la base. La pantalla lo recibe por parámetro, con este de valor por
// omisión, así sus pruebas le inyectan datos sin tocar la nube
import { loadCloud } from '@/data/cloud/client';
import { createPeopleApi, type PeopleApi } from './peopleApi';

export const peopleApi: PeopleApi = createPeopleApi(loadCloud);
