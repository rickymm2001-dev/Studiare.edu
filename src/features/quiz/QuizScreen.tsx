// Pantalla del cuestionario (C3), la ruta /cuestionario/:quizId. Abre el cuestionario con quiz_for_attempt, que
// revisa sesión, dispositivo y acceso, y deja contestarlo en QuizPlayer. Las preguntas llegan sin la correcta. Con
// tiempo límite, abrir deja anotado el inicio. Reintentar vuelve a abrir
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCallback } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { LoadFailed } from '@/features/store/parts';
import { lessonPath, myCoursesPath, storePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultOpenQuiz, defaultSubmitQuiz, type OpenQuizFn, type SubmitQuizFn } from './loaders';
import { QuizPlayer } from './QuizPlayer';
import { lessonContextFromState } from './lessonContext';

const text = contentLaneText.quiz;

export interface QuizScreenProps {
  quizId?: string;
  openQuiz?: OpenQuizFn;
  submitQuiz?: SubmitQuizFn;
}

export function QuizScreen({
  quizId,
  openQuiz = defaultOpenQuiz,
  submitQuiz = defaultSubmitQuiz,
}: QuizScreenProps) {
  const params = useParams();
  const navigate = useNavigate();
  const id = quizId ?? params.quizId ?? '';
  const load = useCallback(() => openQuiz(id), [openQuiz, id]);
  const { state, retry } = useLoaded(load);
  // La clase de donde se abrió viene en ?clase=. Sin ella se vuelve a Mis cursos, no al historial del navegador
  const [search] = useSearchParams();
  const lessonId = search.get('clase');
  const back = () => {
    void navigate(lessonId ? lessonPath(lessonId) : myCoursesPath);
  };
  // El contexto de la clase viaja en el estado de la ruta, desde LessonQuizSlot. Sin él no hay tarjetas
  const location = useLocation();
  const lessonContext = lessonContextFromState(location.state, lessonId);
  const backLabel = lessonId ? text.backToLesson : text.backToCourses;

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={text.sectionTitle} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  if (state.status === 'error') {
    return failure('failed', retry);
  }
  const reply = state.value;
  if (!reply.ok) return failure(reply.reason, retry);
  const quiz = reply.quiz;
  return (
    <>
      <ScreenHeader title={quiz.title} />
      {quiz.questions.length === 0 ? (
        <EmptyState
          title={text.emptyTitle}
          description={text.emptyBody}
          action={
            <Button variant="secondary" onClick={back}>
              {backLabel}
            </Button>
          }
        />
      ) : (
        // La clave junta el inicio y el cuestionario, así un intento nuevo empieza con todo en blanco
        <QuizPlayer
          key={`${quiz.id}:${quiz.attemptId ?? 'libre'}`}
          quiz={quiz}
          submit={submitQuiz}
          onRestart={retry}
          onBack={back}
          backLabel={backLabel}
          {...(lessonContext ? { lessonContext } : {})}
        />
      )}
    </>
  );
}

function failure(reason: 'no_access' | 'device' | 'unauthorized' | 'failed', retry: () => void) {
  if (reason === 'no_access') {
    return (
      <>
        <ScreenHeader title={text.sectionTitle} />
        <EmptyState
          title={text.noAccessTitle}
          description={text.noAccessBody}
          action={
            <Button asChild>
              <Link to={storePath}>{text.goToStore}</Link>
            </Button>
          }
        />
      </>
    );
  }
  if (reason === 'device') {
    return (
      <>
        <ScreenHeader title={text.sectionTitle} />
        <EmptyState
          title={text.deviceTitle}
          description={text.deviceBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.devices}>{text.devicesLink}</Link>
            </Button>
          }
        />
      </>
    );
  }
  if (reason === 'unauthorized') {
    return (
      <>
        <ScreenHeader title={text.sectionTitle} />
        <EmptyState
          title={text.unauthorizedTitle}
          description={text.unauthorizedBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.signIn}>{text.signIn}</Link>
            </Button>
          }
        />
      </>
    );
  }
  return (
    <>
      <ScreenHeader title={text.sectionTitle} />
      <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
    </>
  );
}
