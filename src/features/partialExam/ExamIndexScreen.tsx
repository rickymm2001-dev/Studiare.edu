// /simulador. Los cursos (bloques) que el alumno tiene activos completos, con cuántas preguntas publicadas hay en cada
// uno. Con la bandera partialExam apagada lleva a Estudio y no pide nada a la nube
import { useCallback } from 'react';
import { Link, Navigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { storePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { StudyTabs } from '@/features/review/StudyTabs';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultLoadExamBlocks, type LoadExamBlocksFn } from './loaders';
import { ExamFailure } from './ExamFailure';
import { examBlockPath } from './paths';

const text = examLaneText.index;

export interface ExamIndexScreenProps {
  enabled?: () => boolean;
  loadBlocks?: LoadExamBlocksFn;
}

export function ExamIndexScreen({
  enabled = () => isFeatureEnabled('partialExam'),
  loadBlocks = defaultLoadExamBlocks,
}: ExamIndexScreenProps) {
  if (!enabled()) return <Navigate to={screenPath('review')} replace />;
  return <IndexBody loadBlocks={loadBlocks} />;
}

function IndexBody({ loadBlocks }: { loadBlocks: LoadExamBlocksFn }) {
  const load = useCallback(() => loadBlocks(), [loadBlocks]);
  const { state, retry } = useLoaded(load);
  if (state.status === 'loading') {
    return (
      <>
        <Header />
        <LoadingState label={text.loading} />
      </>
    );
  }
  if (state.status === 'error') return <ExamFailure reason="failed" onRetry={retry} />;
  const reply = state.value;
  if (!reply.ok) return <ExamFailure reason={reply.reason} onRetry={retry} />;
  return (
    <>
      <Header />
      {reply.items.length === 0 ? (
        <EmptyState
          title={text.emptyTitle}
          description={text.emptyBody}
          action={
            <Button asChild>
              <Link to={storePath}>{text.goToCourses}</Link>
            </Button>
          }
        />
      ) : (
        <section aria-label={text.listLabel}>
          <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
            {reply.items.map((item) => (
              <li key={item.blockId}>
                <Card className="flex h-full flex-wrap items-center gap-x-4 gap-y-3">
                  <div className="flex min-w-48 flex-1 flex-col">
                    <CardTitle>{item.title}</CardTitle>
                    <span className="text-sm text-fg-muted">{item.subjectTitle}</span>
                    <span className="text-sm text-fg-muted">
                      {item.available > 0 ? text.available(item.available) : text.noQuestions}
                    </span>
                  </div>
                  {item.available > 0 ? (
                    <Button asChild variant="tint">
                      <Link to={examBlockPath(item.blockId)}>{text.open}</Link>
                    </Button>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Header() {
  return (
    <>
      <ScreenHeader title={text.title} kicker={text.kicker} description={text.description} />
      <StudyTabs />
    </>
  );
}
