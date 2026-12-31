// Pantalla del cuestionario (C3), la ruta /cuestionario/:quizId. Primero la pantalla de inicio, que se pinta con
// quiz_overview y no abre nada. Dice cuántas preguntas hay, si tiene tiempo, tu mejor y tu último resultado y tus
// intentos. El intento y el reloj empiezan al dar Empezar, que llama a quiz_for_attempt (revisa sesión, dispositivo y
// acceso, y con tiempo límite anota el inicio). Las preguntas llegan sin la correcta. Lo que se va contestando se guarda
// en este dispositivo por cuenta y cuestionario, y al volver se puede continuar o empezar de nuevo. Enviar o pedir otro
// intento regresa a la pantalla de inicio
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCallback, useState } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import type { OpenedQuiz, QuizFailure } from '@/data/catalog/quizzes';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import type { LoadCatalog } from '@/features/store/loaders';
import { LoadFailed } from '@/features/store/parts';
import { lessonPath, myCoursesPath, storePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import {
  defaultLoadQuizOverview,
  defaultOpenQuiz,
  defaultSubmitQuiz,
  type LoadQuizOverviewFn,
  type OpenQuizFn,
  type SubmitQuizFn,
} from './loaders';
import { useQuizLessonContext } from './lessonContext';
import { readQuizScore } from './localQuizScores';
import { quizGradesPath } from './paths';
import type { QuizDraft } from './quizAnswers';
import {
  clearQuizDraft,
  readQuizDraft,
  restoreQuizDraft,
  restoreQuizPlace,
  type QuizPlace,
} from './quizDraftStore';
import { resumeState } from './quizHistory';
import { QuizIntro } from './QuizIntro';
import { QuizPagedPlayer } from './QuizPagedPlayer';

const text = contentLaneText.quiz;

export interface QuizScreenProps {
  quizId?: string;
  loadOverview?: LoadQuizOverviewFn;
  openQuiz?: OpenQuizFn;
  submitQuiz?: SubmitQuizFn;
  /** La vitrina, de donde sale el contexto de la clase cuando no viene en el estado de la ruta */
  loadCatalog?: LoadCatalog;
  /** Cambian solo en pruebas */
  storage?: Storage | null;
  now?: () => number;
}

export function QuizScreen({ quizId, ...rest }: QuizScreenProps) {
  const params = useParams();
  const id = quizId ?? params.quizId ?? '';
  // La clave reinicia todo al cambiar de cuestionario
  return <QuizBody key={id} {...rest} quizId={id} />;
}

type Phase =
  | { kind: 'intro' }
  | { kind: 'playing'; quiz: OpenedQuiz; initialDraft: QuizDraft; initialPlace: QuizPlace }
  | { kind: 'fatal'; reason: Exclude<QuizFailure, 'failed'> };

function QuizBody({
  quizId: id,
  loadOverview = defaultLoadQuizOverview,
  openQuiz = defaultOpenQuiz,
  submitQuiz = defaultSubmitQuiz,
  loadCatalog,
  storage,
  now = Date.now,
}: Omit<QuizScreenProps, 'quizId'> & { quizId: string }) {
  const navigate = useNavigate();
  // La clase de donde se abrió viene en ?clase=. Sin ella se vuelve a Mis cursos, no al historial del navegador
  const [search] = useSearchParams();
  const lessonId = search.get('clase');
  const load = useCallback(() => loadOverview(id, lessonId), [loadOverview, id, lessonId]);
  const { state, retry } = useLoaded(load);
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' });
  const [opening, setOpening] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const back = () => {
    void navigate(lessonId ? lessonPath(lessonId) : myCoursesPath);
  };
  // El contexto de la clase viaja en el estado de la ruta, desde LessonQuizSlot o Mis calificaciones. Si no viene se
  // arma con la vitrina. Sin él no hay tarjetas de las fallas
  const location = useLocation();
  const lessonContext = useQuizLessonContext(location.state, lessonId, loadCatalog);
  const backLabel = lessonId ? text.backToLesson : text.backToCourses;
  // Vuelve a la pantalla de inicio y lee de nuevo el historial, que ya trae el intento recién enviado
  const toIntro = () => {
    setPhase({ kind: 'intro' });
    setOpenFailed(false);
    retry();
  };

  if (phase.kind === 'fatal') return failure(phase.reason, toIntro);
  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={text.sectionTitle} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  if (state.status === 'error') return failure('failed', retry, id);
  const reply = state.value;
  if (!reply.ok) return failure(reply.reason, retry, id);
  const overview = reply.overview;
  const accountId = overview.accountId;
  // Mis calificaciones solo existe con las funciones nuevas en la base. Sin ellas no se ofrece
  const courseId = overview.course?.id ?? lessonContext?.blockId ?? null;
  const gradesHref =
    overview.source === 'server' && courseId !== null ? quizGradesPath(courseId, lessonId) : null;

  if (phase.kind === 'playing') {
    const quiz = phase.quiz;
    if (quiz.questions.length === 0) {
      return (
        <>
          <ScreenHeader title={quiz.title} />
          <EmptyState
            title={text.emptyTitle}
            description={text.emptyBody}
            action={
              <Button variant="secondary" onClick={back}>
                {backLabel}
              </Button>
            }
          />
        </>
      );
    }
    // La clave junta el inicio y el cuestionario, así un intento nuevo empieza con todo en blanco. El título de la
    // pantalla lo pone el reproductor, que lleva ahí su reloj
    return (
      <QuizPagedPlayer
        key={`${quiz.id}:${quiz.attemptId ?? 'libre'}`}
        quiz={quiz}
        submit={submitQuiz}
        onRestart={toIntro}
        onBack={back}
        backLabel={backLabel}
        initialDraft={phase.initialDraft}
        initialPlace={phase.initialPlace}
        accountId={accountId}
        gradesHref={gradesHref}
        {...(storage !== undefined ? { storage } : {})}
        {...(lessonContext ? { lessonContext } : {})}
      />
    );
  }

  const stored = accountId !== null ? readQuizDraft(accountId, id, storage) : null;
  /** Abre el intento. Aquí, y no antes, arranca el reloj de un cuestionario con tiempo */
  const begin = (fresh: boolean) => {
    setOpening(true);
    setOpenFailed(false);
    if (fresh && accountId !== null) clearQuizDraft(accountId, id, storage);
    openQuiz(id).then(
      (opened) => {
        setOpening(false);
        if (!opened.ok) {
          if (opened.reason === 'failed') setOpenFailed(true);
          else setPhase({ kind: 'fatal', reason: opened.reason });
          return;
        }
        const saved = accountId !== null ? readQuizDraft(accountId, id, storage) : null;
        setPhase({
          kind: 'playing',
          quiz: opened.quiz,
          initialDraft: restoreQuizDraft(saved, opened.quiz),
          initialPlace: restoreQuizPlace(saved, opened.quiz),
        });
      },
      () => {
        setOpening(false);
        setOpenFailed(true);
      },
    );
  };
  return (
    <>
      <ScreenHeader
        title={overview.quiz?.title ?? text.sectionTitle}
        {...(overview.quiz ? { kicker: text.intro.kicker } : {})}
        {...(overview.course ? { description: overview.course.title } : {})}
      />
      <QuizIntro
        overview={overview}
        resume={resumeState(overview, stored, now())}
        localScore={readQuizScore(id)}
        opening={opening}
        openFailed={openFailed}
        onBegin={begin}
        onBack={back}
        backLabel={backLabel}
        gradesHref={gradesHref}
      />
    </>
  );
}

/** quizId solo va en el fallo de carga, para decir el último resultado que este dispositivo recuerda */
function failure(reason: QuizFailure, retry: () => void, quizId?: string) {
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
  // Sin conexión no se puede contestar, pero el último resultado guardado en este dispositivo se sigue viendo
  const local = quizId ? readQuizScore(quizId) : null;
  return (
    <>
      <ScreenHeader title={text.sectionTitle} />
      <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      {local ? (
        <p className="text-fg-muted">
          {local.score === null ? text.lastDone : text.lastScore(local.score)}
        </p>
      ) : null}
    </>
  );
}
