// La API del seguimiento por WhatsApp y Meet con el cliente de la nube de siempre. Las pantallas la reciben por props
// para que las pruebas la cambien
import { createCourseSupportApi, type CourseSupportApi } from '@/data/catalog/courseSupport';
import { cloudOrLoad } from '@/features/store/loaders';

export const defaultCourseSupportApi: CourseSupportApi = createCourseSupportApi(cloudOrLoad);
