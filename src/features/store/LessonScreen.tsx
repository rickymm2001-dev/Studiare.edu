// Página de clase (C2, y Clase como centro). Carga los datos de la clase y se los da al espacio de la clase
// (src/features/lesson), que con acceso, o si es clase de muestra, monta el reproductor, el temario, los apuntes, las
// tarjetas, el cuestionario, los materiales, el vencimiento y la clase anterior y siguiente. Sin acceso nunca monta
// el reproductor y ofrece comprar la clase, su bloque o su materia. Los datos salen de Mis cursos si el alumno ya la
// tiene, y si no de la vitrina. Aquí también se monta el reloj de la clase y se lee el minuto de la dirección,
// ?t= y ?parte=, para saltar a él
import { useCallback, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useSession } from '@/app/session';
import { writeLastLesson } from '@/features/home/student/lastLesson';
import type { SetLessonSeen } from '@/features/lesson/LessonSeenButton';
import { LessonWorkspace } from '@/features/lesson/LessonWorkspace';
import type { LessonSupportOptions } from '@/features/lesson/useLessonSupport';
import { LessonClockProvider } from '@/features/video/useLessonClock';
import { parseLessonMoment } from '@/engines/lessonMoments';
import type { UseToolsAccessOptions } from '@/features/shared/useToolsAccess';
import { contentLaneText } from '@/i18n/lanes/content';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { type LessonMaterialsProps } from './LessonMaterials';
import type { LoadLessonQuizzes } from '@/features/quiz/loaders';
import { resolveLesson } from './lessonView';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  defaultLoadCourseLessons,
  type LoadAccess,
  type LoadCatalog,
  type LoadCourseLessons,
} from './loaders';
import { BackToStore, LoadFailed } from './parts';
import { useLoaded } from './useLoaded';

const store = contentLaneText.store;
const text = contentLaneText.lesson;

export interface LessonScreenProps extends Pick<
  LessonMaterialsProps,
  'loadMaterials' | 'downloadFile' | 'save'
> {
  lessonId?: string;
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  loadCourseLessons?: LoadCourseLessons;
  loadQuizzes?: LoadLessonQuizzes;
  now?: () => Date;
  /** Cambia solo en pruebas, cómo se sabe si el alumno tiene las herramientas */
  toolsOptions?: UseToolsAccessOptions;
  /** Cambia solo en pruebas, el seguimiento del curso para mandar las dudas por WhatsApp */
  supportOptions?: LessonSupportOptions;
  /** Cambia solo en pruebas, cómo se guarda la marca de clase vista */
  setLessonSeen?: SetLessonSeen;
}

export function LessonScreen({
  lessonId,
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadCourseLessons = defaultLoadCourseLessons,
  now = () => new Date(),
  loadQuizzes,
  toolsOptions,
  supportOptions,
  setLessonSeen,
  ...materials
}: LessonScreenProps) {
  const params = useParams();
  const [search] = useSearchParams();
  const searchKey = search.toString();
  // Un valor roto en la dirección se ignora. Solo cambia cuando cambia el texto de la dirección
  // eslint-disable-next-line react-hooks/exhaustive-deps -- searchKey es el texto de search
  const moment = useMemo(() => parseLessonMoment(search), [searchKey]);
  const id = lessonId ?? params.lessonId ?? '';
  const load = useCallback(async () => {
    const [courses, catalog, access] = await Promise.all([
      loadCourseLessons().catch(() => ({ ok: false as const, reason: 'failed' as const })),
      loadCatalog().catch(() => ({ ok: false as const, reason: 'failed' as const })),
      loadAccess().catch(() => ({ ok: false as const, reason: 'failed' as const })),
    ]);
    return resolveLesson(id, { courses, catalog, access }, now());
    // now cambia en cada render por omisión y no debe repetir la carga
    // eslint-disable-next-line react-hooks/exhaustive-deps -- now no entra a las dependencias a propósito
  }, [id, loadCatalog, loadAccess, loadCourseLessons]);
  const { state, retry } = useLoaded(load);
  const session = useSession();
  const userId = session.status === 'ready' ? session.user.id : '';
  // Solo cuando la clase se abre con acceso. Continuar del Inicio vuelve a ella
  const openedWithAccess =
    state.status === 'ready' && state.value.kind === 'ready' && state.value.page.canWatch;
  useEffect(() => {
    if (openedWithAccess && id !== '' && userId !== '') writeLastLesson(userId, id);
  }, [openedWithAccess, id, userId]);

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  if (state.status === 'error' || state.value.kind === 'error') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      </>
    );
  }
  if (state.value.kind === 'not_found') {
    return (
      <>
        <ScreenHeader title={text.notFoundTitle} />
        <EmptyState
          title={text.notFoundTitle}
          description={text.notFoundBody}
          action={<BackToStore />}
        />
      </>
    );
  }
  return (
    <LessonClockProvider key={id}>
      <LessonWorkspace
        page={state.value.page}
        materials={materials}
        moment={moment}
        {...(loadQuizzes ? { loadQuizzes } : {})}
        {...(toolsOptions ? { toolsOptions } : {})}
        {...(supportOptions ? { supportOptions } : {})}
        {...(setLessonSeen ? { setLessonSeen } : {})}
      />
    </LessonClockProvider>
  );
}
